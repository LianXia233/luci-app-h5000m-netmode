//! The command-line dispatcher (the RPC surface the LuCI frontend calls).
//!
//! LuCI uses `fs.exec` against `/usr/sbin/h5000m-netmode` with these exact
//! commands; every command, argument shape, stdout contract and exit code is
//! preserved. All mutating commands serialise on the state-file writer lock;
//! `status` is lock-free and read-only.

use std::os::unix::process::CommandExt;
use std::process::Command;

use crate::config::{uci, AppConfig};
use crate::network::{self};
use crate::state;
use crate::system::clock::{now_cs, unix_ts};
use crate::system::log;
use crate::types::{Mode, Result};

pub fn usage() {
    eprintln!(
        "Usage: h5000m-netmode <command> [args]\n\n\
  status                     print the current state (read-only, no locking)\n\
  apply                      converge the live state on the configured plan\n\
  set <mode> [--wait]        switch the exit group; returns immediately unless\n\
                             --wait is given (mode: wan_first|modem_first|\n\
                             wan_only|modem_only)\n\
  align [--wait]             repair an IPv4/IPv6 split (one-click align)\n\
  switch-worker <mode> <n>   internal: the detached switch worker\n\
  align-worker               internal: the detached align worker\n\
  notify <section> [action]  internal: hotplug event (coalesced, debounced)\n\
  reconcile                  serialised re-evaluation (hotplug + watchdog)\n\
  watch                      procd watchdog loop\n\
  iface-role <section>       classify a network section (wan|modem|other)\n\
  health                     run the bounded health probes now\n\
  list-devices               physical netdevs for the mapping picker\n\
  get-device-map             current manual mapping\n\
  set-device-map <role> <dev>\n\
  eth-candidates             sections that could be the wired fallback\n\
  get-settings               print editable runtime settings key=value\n\
  set-settings key=value...  validate and persist runtime settings\n\
  eth-fallback get|set <sections>"
    );
}

fn netdev_exists(dev: &str) -> bool {
    crate::network::sysfs::netdev_exists(dev)
}

/// `list-devices`: physical uplink candidates, named like the shell's
/// `ip link show | sed -n 's/^[0-9]*: \([eu][ths][b0-9a-zA-Z.]*\):.*/\1/p' | sort -V`,
/// but excluding devices that cannot be a WAN/uplink: bridge/bond slaves and
/// stacked virtual devices (VLANs, macvlan, ...).  On H5000M `eth1` is a
/// `br-lan` port; offering it in the mapping picker lets the user bind the LAN
/// bridge member as a WAN and takes the device down.
fn list_devices() {
    for d in device_names_in(std::path::Path::new(&crate::network::sysfs::sys_net())) {
        println!("{d}");
    }
}

fn device_names_in(sys_net: &std::path::Path) -> Vec<String> {
    let mut devs: Vec<String> = Vec::new();
    let Ok(entries) = std::fs::read_dir(sys_net) else {
        return devs;
    };
    for e in entries.flatten() {
        let name = e.file_name().into_string().unwrap_or_default();
        if name.is_empty() {
            continue;
        }
        let first = name.as_bytes()[0];
        if !matches!(first, b'e' | b'u' | b't' | b'h' | b's') {
            continue;
        }
        if name.len() < 2 {
            continue;
        }
        let second = name.as_bytes()[1];
        if !matches!(second, b't' | b'h' | b's' | b'b') {
            continue;
        }
        if is_slave_or_stacked(&sys_net.join(&name)) {
            continue;
        }
        devs.push(name);
    }
    devs.sort_by(|a, b| version_cmp(a, b));
    devs
}

/// True for a bridge/bond slave (`master`, `brport`, `upper_*`) or a stacked
/// device riding on another netdev (`lower_*`).  These are links, not the
/// physical WAN/uplink ports the mapping picker should offer.
fn is_slave_or_stacked(dev_dir: &std::path::Path) -> bool {
    if dev_dir.join("master").exists() || dev_dir.join("brport").exists() {
        return true;
    }
    let Ok(entries) = std::fs::read_dir(dev_dir) else {
        return false;
    };
    entries.flatten().any(|e| {
        let n = e.file_name().into_string().unwrap_or_default();
        n.starts_with("lower_") || n.starts_with("upper_")
    })
}

/// BusyBox `sort -V` equivalent for device names.
fn version_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let a_parts: Vec<&str> = a.split(|c: char| !c.is_ascii_digit()).collect();
    let b_parts: Vec<&str> = b.split(|c: char| !c.is_ascii_digit()).collect();
    let mut an = a_parts.iter().filter_map(|p| p.parse::<u64>().ok());
    let mut bn = b_parts.iter().filter_map(|p| p.parse::<u64>().ok());
    loop {
        match (an.next(), bn.next()) {
            (Some(x), Some(y)) => {
                if x != y {
                    return x.cmp(&y);
                }
            }
            (Some(_), None) => return std::cmp::Ordering::Greater,
            (None, Some(_)) => return std::cmp::Ordering::Less,
            (None, None) => return a.cmp(b),
        }
    }
}

fn spawn_worker(args: &[&str]) -> Result<()> {
    let exe = std::env::current_exe()
        .unwrap_or_else(|_| std::path::PathBuf::from("/usr/sbin/h5000m-netmode"));
    let mut cmd = Command::new(exe);
    cmd.args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    // setsid(1): detach from the caller's session so the worker survives the
    // RPC connection (which rides the very exit being switched).
    unsafe {
        cmd.pre_exec(|| {
            if libc::setsid() < 0 {
                let e = std::io::Error::last_os_error();
                // Already a session leader: fine.
                if e.raw_os_error() != Some(libc::EPERM) {
                    return Err(e);
                }
            }
            Ok(())
        });
    }
    match cmd.spawn() {
        Ok(_) => Ok(()),
        Err(e) => Err(crate::types::Error::system(format!("spawn worker: {e}"))),
    }
}

/// `cmd_set <mode> [--wait]` (see the shell version for the rc contract:
/// 64 invalid, 3 queued-busy, 0 started).
pub async fn cmd_set(cfg: &AppConfig, target_mode: &str, wait_flag: &str) -> i32 {
    let Some(mode) = Mode::parse(target_mode) else {
        eprintln!("invalid exit policy");
        return 64;
    };
    let target = mode.primary_group();
    let gen: u32 = crate::types::num_or(&state::state_get("gen"), 0) + 1;
    let _ = state::state_write(&[
        ("gen", &gen.to_string()),
        ("requested_mode", target_mode),
        ("requested_ts", &unix_ts().to_string()),
        ("requested_by", "luci"),
    ]);

    if state::switch_in_progress() {
        if state::switch_worker_in_progress() || state::state_get("kind").is_empty() {
            log::log_info(
                "switch",
                &format!(
                    "switch request queued: {} is already running",
                    state::switch_state()
                ),
            );
            println!("state=busy");
            println!("gen={gen}");
            println!("target={}", target.as_str());
            println!("mode={target_mode}");
            return 3;
        }
        // An align/reconcile pass publishes a non-terminal state while it
        // holds the writer lock, but it never re-reads `requested_mode`. A
        // manual request (especially an only-mode override) must not be
        // silently dropped behind it: start/queue our own switch worker, which
        // waits for the lock without mistaking that align for a switch worker.
        log::log_info(
            "switch",
            &format!(
                "manual switch requested while {} is running; queueing a switch worker",
                state::state_get("kind")
            ),
        );
        println!("state=queued");
        println!("gen={gen}");
        println!("target={}", target.as_str());
        println!("mode={target_mode}");
        if wait_flag == "--wait" || std::env::var("H5000M_FOREGROUND").ok().as_deref() == Some("1")
        {
            return cmd_switch_worker(cfg, target_mode, gen).await;
        }
        let _ = spawn_worker(&["switch-worker", target_mode, &gen.to_string()]);
        return 0;
    }

    println!("state=started");
    println!("gen={gen}");
    println!("target={}", target.as_str());
    println!("mode={target_mode}");

    if wait_flag == "--wait" || std::env::var("H5000M_FOREGROUND").ok().as_deref() == Some("1") {
        return cmd_switch_worker(cfg, target_mode, gen).await;
    }
    let _ = spawn_worker(&["switch-worker", target_mode, &gen.to_string()]);
    0
}

/// How long a spawned switch worker keeps trying the writer lock when it is
/// held by a NON-switch writer (a reconcile or a hotplug pass): user requests
/// outrank automatic ones, so the worker out-waits `switch_lock_wait` (which
/// bounds the in-flight switch case) by this factor before it drops the
/// request with an explicit `lock_busy` failure.
const SWITCH_LOCK_RETRY_ROUNDS: u32 = 3;

/// `cmd_switch_worker <mode> <gen>`.
pub async fn cmd_switch_worker(cfg: &AppConfig, applied: &str, my_gen: u32) -> i32 {
    let Some(mode) = Mode::parse(applied) else {
        return 64;
    };
    // A switch in progress will pick this request up through the gen
    // protocol, so a deferral there is success-by-delegation. A reconcile
    // holding the lock is out-waited instead: the user asked for this switch,
    // and an automatic pass must not starve it.
    // An only-mode choice is an explicit manual override and may wait longer
    // for a long automatic alignment/reconcile to release the lock.
    let rounds = if mode.is_only() {
        SWITCH_LOCK_RETRY_ROUNDS * 2
    } else {
        SWITCH_LOCK_RETRY_ROUNDS
    };
    let mut acquired = false;
    for _ in 0..rounds {
        if state::acquire_lock_async(cfg.switch_lock_wait).await {
            acquired = true;
            break;
        }
        if state::switch_worker_in_progress() {
            log::log_info(
                "switch",
                &format!(
                    "switch worker deferred: a switch is already running and will pick up request gen={my_gen}"
                ),
            );
            return 2;
        }
    }
    if !acquired {
        log::log_info(
            "switch",
            "switch worker could not start: another writer holds the lock",
        );
        let _ = state::state_write(&[
            ("state", crate::types::SmState::FAILED),
            ("kind", "switch"),
            ("result", "failed"),
            ("reason", "lock_busy"),
            ("target", mode.primary_group().as_str()),
            ("target_mode", applied),
            ("pid", ""),
            ("gen", &my_gen.to_string()),
            ("started", &unix_ts().to_string()),
            ("elapsed", "0.00s"),
            ("phases", ""),
            (
                "message",
                "switch request dropped: another writer holds the lock",
            ),
        ]);
        return 2;
    }
    let mut rc = 0;
    let mut applied = applied.to_string();
    let mut gen = my_gen;
    // A newer request may have queued while this worker waited for the writer
    // lock; adopt the latest one before touching the FIB instead of performing
    // a stale intermediate switch first.
    let pending = state::state_get("requested_mode");
    let pending_gen: u32 = crate::types::num_or(&state::state_get("gen"), 0);
    let applied_mode = state::state_get("applied_mode");
    if pending_gen > gen
        && !pending.is_empty()
        && pending != applied_mode
        && Mode::parse(&pending).is_some()
    {
        gen = pending_gen;
        applied = pending;
    }
    for _ in 0..3 {
        let iter_cfg = AppConfig::load();
        let mut snap = network::read_live_state().await;
        match crate::switch::switch_run(
            &iter_cfg,
            Mode::parse(&applied).unwrap_or(Mode::WanFirst),
            "switch",
            None,
            Some(gen),
            &mut snap,
        )
        .await
        {
            Ok(crate::switch::SwitchOutcome::Committed) => rc = 0,
            Ok(crate::switch::SwitchOutcome::Superseded) => rc = 0,
            Err(_) => rc = 1,
        }
        let pending = state::state_get("requested_mode");
        let applied_mode = state::state_get("applied_mode");
        let pending_gen: u32 = crate::types::num_or(&state::state_get("gen"), 0);
        if pending_gen > gen && !pending.is_empty() && pending != applied_mode {
            log::log_info(
                "switch",
                &format!("a newer request ({pending}) arrived while switching; applying it now"),
            );
            gen = pending_gen;
            applied = pending;
            continue;
        }
        break;
    }
    // Re-arm the warm standby route and the audit field after the switch.
    // cfg predates the switch: the mode may have changed in uci while the
    // worker ran (a manual `set` updates policy, LuCI edits land between
    // ticks), and reconciling with the stale mode dragged the just-committed
    // FIB straight back to the old exit seconds after a successful manual
    // switch (worker-side twin of the watcher freeze fixed in r6).
    //
    // force=false: the switch itself already refreshed the health verdicts
    // (a forced round here used to probe all four families a second time
    // while the lock was still held - ~2x the wall time of every switch).
    let cfg = AppConfig::load();
    let snap = network::read_live_state().await;
    let _ = crate::reconcile::reconcile_body(&cfg, &snap, false).await;
    state::release_lock();
    rc
}

/// `cmd_align [--wait]`.
pub async fn cmd_align(cfg: &AppConfig, wait_flag: &str) -> i32 {
    let gen: u32 = crate::types::num_or(&state::state_get("gen"), 0) + 1;
    let _ = state::state_write(&[
        ("gen", &gen.to_string()),
        ("requested_ts", &unix_ts().to_string()),
        ("requested_by", "align"),
    ]);
    if state::switch_in_progress() {
        println!("state=busy");
        return 3;
    }
    println!("state=started");
    println!("gen={gen}");
    if wait_flag == "--wait" || std::env::var("H5000M_FOREGROUND").ok().as_deref() == Some("1") {
        return cmd_align_worker(cfg).await;
    }
    let _ = spawn_worker(&["align-worker"]);
    0
}

/// `cmd_align_worker`.
pub async fn cmd_align_worker(cfg: &AppConfig) -> i32 {
    if !state::acquire_lock_async(cfg.switch_lock_wait).await {
        log::log_info(
            "reconcile",
            "align worker skipped: another writer holds the lock",
        );
        return 2;
    }
    let snap = network::read_live_state().await;
    let rc = crate::reconcile::reconcile_body(cfg, &snap, true).await;
    state::release_lock();
    match rc {
        Ok(()) => 0,
        Err(_) => 1,
    }
}

/// How long (seconds) a hotplug notify worker keeps retrying the writer lock
/// after its debounce window before it drops the event to the watchdog: the
/// common holder is a switch (up to `switch_budget`) or a reconcile pass
/// (seconds). A dropped event is NOT lost - the periodic watchdog re-reads
/// the real state on its next tick - but waiting here closes the window in
/// the common case without spawning a second writer.
const NOTIFY_LOCK_RETRY_S: u32 = 15;

/// `hotplug_notify <section> [action]` with the coalescing debounce marker.
///
/// Event-merge design (the scheduling states are real, on-disk):
///   * DEBOUNCING: the marker directory exists; every further event of every
///     section only updates `hotplug_last`/`hotplug_events` and returns.
///   * RUNNING: the marker owner holds the writer lock and reconciles. New
///     events during the run still coalesce - the marker is only removed
///     AFTER the lock is acquired, so the window covers the whole wait.
///   * DROPPED (bounded): after `NOTIFY_LOCK_RETRY_S` seconds of lock
///     contention the event is dropped with one log line; the watchdog
///     converges the state on its next tick (the debounce is never the only
///     correctness mechanism).
///
/// The merged decision always re-reads netifd, addresses and the FIB: no
/// conclusion is drawn from the event records themselves.
pub async fn hotplug_notify(cfg: &AppConfig, section: &str, action: &str) {
    // Suffix-append instead of `with_extension`: the state file may carry no
    // extension at all (the test seam names it plain `state`), where
    // `with_extension` would produce `state.state.debounce` instead of
    // `state.debounce`.
    let mut marker = state::state_file();
    marker.as_mut_os_string().push(".debounce");
    let events: u32 = crate::types::num_or(&state::state_get("hotplug_events"), 0) + 1;
    let _ = state::state_write(&[
        ("hotplug_last", &format!("{section}:{action}")),
        ("hotplug_events", &events.to_string()),
        ("hotplug_last_ts", &unix_ts().to_string()),
        ("health_force", "1"),
    ]);
    // A marker whose owner died (SIGKILL, OOM, a reboot that kept /var/run on
    // a persistent overlay) or that outlived any plausible debounce window
    // would swallow every later event: the interface goes down, hotplug fires,
    // and nothing ever evaluates the exit again. Reap it before trusting it.
    let max_age = (cfg.hotplug_debounce as u64)
        .saturating_mul(4)
        .saturating_add(10);
    if clear_stale_marker(&marker, max_age) {
        log::log_warn("hotplug", "dropped a stale debounce marker");
    }
    if std::fs::create_dir(&marker).is_err() {
        // Coalesced into the run that is already scheduled.
        return;
    }
    let _ = std::fs::write(marker.join("pid"), std::process::id().to_string());
    let runs: u32 = crate::types::num_or(&state::state_get("hotplug_runs"), 0) + 1;
    let _ = state::state_write(&[("hotplug_runs", &runs.to_string())]);
    log::log_info(
        "hotplug",
        &format!(
            "{section}/{action} -> reconcile in {}s",
            cfg.hotplug_debounce
        ),
    );

    let debounce = cfg.hotplug_debounce;
    if debounce > 0 {
        tokio::time::sleep(std::time::Duration::from_secs(debounce as u64)).await;
    }

    // Bounded lock retry: the marker stays in place while we wait, so events
    // arriving during the contention window coalesce into THIS run instead
    // of starting their own. The async lock polls at 100 ms and bounds the
    // whole wait by NOTIFY_LOCK_RETRY_S.
    let got_lock = state::acquire_lock_async(NOTIFY_LOCK_RETRY_S).await;
    // Remove the marker only now: any event that raced between removal and
    // the reconcile below starts its own full cycle instead of being lost,
    // and the reconcile reads the LIVE state, which includes it.
    let _ = std::fs::remove_dir_all(&marker);
    if !got_lock {
        log::log_info(
            "hotplug",
            "event dropped after the lock retry budget; the watchdog will re-evaluate",
        );
        return;
    }

    // Targeted health refresh: re-probe only the group the event belongs to
    // (its cached verdicts predate the interface change); the other group's
    // verdicts are untouched by the event. `health_force` stays consumed by
    // this pass - the watcher's next tick does a normal throttled round.
    // Honours `health_check=0` exactly like the reconciler's own refresh.
    let role_group = match crate::network::iface_role(section) {
        "wan" => Some(crate::types::Group::Wan),
        "modem" => Some(crate::types::Group::Modem),
        _ => None,
    };
    let snap = network::read_live_state().await;
    if let Some(g) = role_group {
        if cfg.health_check {
            crate::health::refresh_health_group(&snap, cfg, true, g).await;
        }
        let _ = state::state_write(&[("health_force", "0")]);
    }
    let _ = crate::reconcile::reconcile_body(cfg, &snap, false).await;
    state::release_lock();
}

/// Remove a debounce marker whose owner is gone or that has overrun its
/// window; returns true when one was removed.
fn clear_stale_marker(marker: &std::path::Path, max_age_s: u64) -> bool {
    let Ok(md) = std::fs::metadata(marker) else {
        return false;
    };
    if !md.is_dir() {
        return false;
    }
    let pid: u32 = std::fs::read_to_string(marker.join("pid"))
        .ok()
        .and_then(|t| t.trim().parse().ok())
        .unwrap_or(0);
    let owner_dead = pid == 0 || !state::proc_alive(pid);
    let expired = md
        .modified()
        .ok()
        .and_then(|m| m.elapsed().ok())
        .map(|e| e.as_secs() > max_age_s)
        .unwrap_or(false);
    if owner_dead || expired {
        let _ = std::fs::remove_dir_all(marker);
        return true;
    }
    false
}

/// `run_watch`: procd-managed watchdog loop.
///
/// Every tick takes the writer lock first (bounded, one second): without it
/// the watchdog's reconcile could race a hotplug pass or a switch worker -
/// two writers doing route surgery at once, the exact hazard the lock exists
/// for. A busy lock means another writer is already converging the state, so
/// the tick is simply skipped and the next one re-checks.
pub async fn run_watch(cfg: &AppConfig) {
    log::log_info(
        "watch",
        &format!("watcher started, interval={}s", cfg.watch_interval),
    );
    // First pass immediately, then every interval.
    watch_tick_async(cfg).await;
    loop {
        tokio::time::sleep(std::time::Duration::from_secs(cfg.watch_interval as u64)).await;
        // Reload the config every tick: a manual `set` writes uci without
        // restarting this watcher, and a frozen startup snapshot makes the
        // reconcile loop silently drag the FIB back to the OLD mode seconds
        // after a successful manual switch (manual settings outrank
        // everything). Interval changes take effect on the next tick.
        let cfg = AppConfig::load();
        watch_tick_async(&cfg).await;
    }
}

/// One watchdog evaluation: lock (short bound), snapshot, reconcile, unlock.
pub async fn watch_tick_async(cfg: &AppConfig) {
    if !state::acquire_lock_async(1).await {
        // Another writer (a switch, an align, a hotplug pass) owns the state;
        // it converges the system itself, and the next tick re-checks.
        return;
    }
    let snap = network::read_live_state().await;
    let _ = crate::reconcile::reconcile_body(cfg, &snap, false).await;
    state::release_lock();
}

/// Synchronous test wrapper for one bounded watchdog tick.
pub fn watch_tick(cfg: &AppConfig) {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("tokio runtime");
    rt.block_on(watch_tick_async(cfg));
}

/// `get-device-map`.
async fn cmd_get_device_map() {
    let snap = network::read_live_state().await;
    println!("wan={}", snap.wan_device);
    println!("modem={}", snap.modem_device);
    println!("wan_source={}", snap.wan_device_source);
    println!("modem_source={}", snap.modem_device_source);
}

/// `eth-candidates`.
fn cmd_eth_candidates() {
    for sec in uci::interface_sections() {
        match sec.as_str() {
            "wan" | "wan6" | "loopback" | "lan" => continue,
            _ => {}
        }
        println!("{sec}");
    }
}

/// `eth-fallback get|set`.
async fn cmd_eth_fallback(args: &[String]) -> i32 {
    match args.first().map(|s| s.as_str()) {
        Some("get") => {
            println!("{}", uci::uci_get("h5000m_netmode.settings.eth_fallback"));
            0
        }
        Some("set") if args.len() >= 2 => {
            let sections = args[1..].join(" ");
            if uci::uci_set_commit(
                "h5000m_netmode",
                "h5000m_netmode.settings.eth_fallback",
                &sections,
            )
            .await
            .is_err()
            {
                return 1;
            }
            log::log_info("config", &format!("eth_fallback={sections}"));
            0
        }
        _ => {
            eprintln!("Usage: h5000m-netmode eth-fallback {{set <sections>|get}}");
            64
        }
    }
}

/// Editable runtime settings exposed by `get-settings` / `set-settings`.
/// Order is stable so the drawer's form and the CLI output stay aligned.
const EDITABLE_SETTINGS: &[(&str, u32, u32)] = &[
    ("watcher", 0, 1),
    ("watch_interval", 3, 3600),
    ("health_check", 0, 1),
    ("health_probe_interval", 0, 3600),
    ("strict_dual_stack", 0, 1),
    ("switch_wait_ipv4", 1, 300),
    ("switch_wait_ipv6", 1, 300),
    ("switch_budget", 5, 600),
    ("switch_settle", 0, 60),
    ("switch_settle_warm", 0, 60),
    ("switch_cooldown", 0, 3600),
    ("hotplug_debounce", 0, 60),
    ("probe_attempts", 1, 10),
    ("probe_ok", 1, 10),
    ("probe_fail_streak", 1, 100),
];

fn setting_bool(v: bool) -> &'static str {
    if v {
        "1"
    } else {
        "0"
    }
}

fn current_settings(cfg: &AppConfig) -> Vec<(&'static str, String)> {
    vec![
        ("watcher", setting_bool(cfg.watcher).into()),
        ("watch_interval", cfg.watch_interval.to_string()),
        ("health_check", setting_bool(cfg.health_check).into()),
        (
            "health_probe_interval",
            cfg.health_probe_interval.to_string(),
        ),
        (
            "strict_dual_stack",
            setting_bool(cfg.strict_dual_stack).into(),
        ),
        ("switch_wait_ipv4", cfg.switch_wait_ipv4.to_string()),
        ("switch_wait_ipv6", cfg.switch_wait_ipv6.to_string()),
        ("switch_budget", cfg.switch_budget.to_string()),
        ("switch_settle", cfg.switch_settle.to_string()),
        ("switch_settle_warm", cfg.switch_settle_warm.to_string()),
        ("switch_cooldown", cfg.switch_cooldown.to_string()),
        ("hotplug_debounce", cfg.hotplug_debounce.to_string()),
        ("probe_attempts", cfg.probe_attempts.to_string()),
        ("probe_ok", cfg.probe_ok.to_string()),
        ("probe_fail_streak", cfg.probe_fail_streak.to_string()),
    ]
}

fn normalize_setting_value(key: &str, raw: &str) -> std::result::Result<String, String> {
    let (_, lo, hi) = EDITABLE_SETTINGS
        .iter()
        .find(|(k, _, _)| *k == key)
        .ok_or_else(|| format!("unknown setting: {key}"))?;
    let v = raw.trim();
    let is_bool = matches!(key, "watcher" | "health_check" | "strict_dual_stack");
    if is_bool {
        return match v {
            "1" | "true" | "yes" | "on" => Ok("1".into()),
            "0" | "false" | "no" | "off" => Ok("0".into()),
            _ => Err(format!("{key} expects 0 or 1, got {raw}")),
        };
    }
    if v.is_empty() || !v.chars().all(|c| c.is_ascii_digit()) {
        return Err(format!("{key} expects an integer, got {raw}"));
    }
    let n: u32 = v
        .parse()
        .map_err(|_| format!("{key} is out of range: {raw}"))?;
    if n < *lo || n > *hi {
        return Err(format!("{key} must be in {lo}..{hi}, got {n}"));
    }
    Ok(n.to_string())
}

/// Parse and validate all supplied `key=value` updates against `cfg`.
/// Returns only changed pairs, in EDITABLE_SETTINGS order, so a no-op save
/// never writes UCI or reloads the watchdog.
fn parse_settings_updates(
    cfg: &AppConfig,
    args: &[String],
) -> std::result::Result<Vec<(&'static str, String)>, String> {
    let current = current_settings(cfg);
    let mut merged: Vec<String> = current.iter().map(|(_, v)| v.clone()).collect();
    let index_of = |key: &str| EDITABLE_SETTINGS.iter().position(|(k, _, _)| *k == key);
    for arg in args {
        let (key, raw) = arg
            .split_once('=')
            .ok_or_else(|| format!("invalid setting argument (expected key=value): {arg}"))?;
        let idx = index_of(key).ok_or_else(|| format!("unknown setting: {key}"))?;
        merged[idx] = normalize_setting_value(key, raw)?;
    }
    let attempts_idx = index_of("probe_attempts").unwrap();
    let ok_idx = index_of("probe_ok").unwrap();
    let attempts: u32 = merged[attempts_idx].parse().unwrap_or(0);
    let ok: u32 = merged[ok_idx].parse().unwrap_or(0);
    if ok > attempts {
        return Err(format!(
            "probe_ok ({ok}) must not exceed probe_attempts ({attempts})"
        ));
    }
    let mut changed = Vec::new();
    for (i, (key, old)) in current.iter().enumerate() {
        if merged[i] != *old {
            changed.push((*key, merged[i].clone()));
        }
    }
    Ok(changed)
}

/// `get-settings`: editable settings with resolved defaults/clamps.
fn cmd_get_settings(cfg: &AppConfig) {
    for (k, v) in current_settings(cfg) {
        println!("{k}={v}");
    }
}

/// `set-settings key=value...`: validate every argument first, persist all
/// changes in one UCI batch, then reload the procd watcher only if `watcher`
/// actually flipped. Runtime options are read fresh by reconcile/health, so
/// no route or interface is touched here.
async fn cmd_set_settings(cfg: &AppConfig, args: &[String]) -> i32 {
    let changes = match parse_settings_updates(cfg, args) {
        Ok(c) => c,
        Err(msg) => {
            eprintln!("{msg}");
            return 64;
        }
    };
    if changes.is_empty() {
        return 0;
    }
    if !state::acquire_lock_async(5).await {
        eprintln!("another exit policy update is already running");
        return 2;
    }
    let lines: Vec<String> = changes
        .iter()
        .map(|(k, v)| format!("set h5000m_netmode.settings.{k}={v}"))
        .collect();
    let rc = if crate::switch::transaction::apply_uci_lines(&lines, "h5000m_netmode")
        .await
        .is_err()
    {
        eprintln!("failed to persist runtime settings");
        1
    } else {
        0
    };
    state::release_lock();
    if rc != 0 {
        return rc;
    }
    let watcher_changed = changes.iter().any(|(k, _)| *k == "watcher");
    if watcher_changed {
        // watcher=0 must stop procd from respawning the watch loop, and
        // watcher=1 must start it; other settings are picked up live.
        let _ = crate::system::command::run_bounded(
            "/etc/init.d/h5000m-netmode",
            &["reload"],
            std::time::Duration::from_secs(8),
        )
        .await;
    }
    log::log_info(
        "config",
        &format!(
            "runtime settings updated: {}",
            changes
                .iter()
                .map(|(k, v)| format!("{k}={v}"))
                .collect::<Vec<_>>()
                .join(" ")
        ),
    );
    for (k, v) in changes {
        println!("{k}={v}");
    }
    0
}

/// `set-device-map <role> <dev>`.
async fn cmd_set_device_map(cfg: &AppConfig, role: &str, dev: &str) -> i32 {
    if !matches!(role, "wan" | "modem") || dev.is_empty() {
        eprintln!("Usage: h5000m-netmode set-device-map {{wan|modem}} <device>");
        return 64;
    }
    if !netdev_exists(dev) {
        log::log_warn(
            "config",
            &format!("warning: {dev} is not present in /sys/class/net"),
        );
    }
    // A device mapped to both exits makes every ownership verdict ambiguous.
    // The snapshot would silently arbitrate (wired wins); a *manual* conflict
    // is rejected outright instead - the user asked for an impossible layout.
    let snap = network::read_live_state().await;
    let (other_devs, other_name): (&[String], &str) = if role == "wan" {
        (&snap.modem_devs, "modem")
    } else {
        (&snap.wan_devs, "wan")
    };
    if other_devs.iter().any(|d| d == dev) {
        eprintln!(
            "device conflict: {dev} already carries the {other_name} exit; \
             pick a different device or clear the {other_name} mapping first"
        );
        log::log_warn(
            "config",
            &format!("rejected manual map {role}={dev}: conflicts with {other_name}"),
        );
        let _ = cfg;
        return 64;
    }
    let key = format!("h5000m_netmode.settings.{role}_device");
    if uci::uci_set_commit("h5000m_netmode", &key, dev)
        .await
        .is_err()
    {
        return 1;
    }
    log::log_info("config", &format!("manual device map {role}={dev}"));
    0
}

/// `set-enabled <0|1>`: flip the global on/off switch.
///
/// Disabling is not a passive stop: the plugin may have parked a standby
/// exit's `defaultroute` in UCI, and that value survives a reboot. Leaving it
/// behind means that once the active exit fails, netifd has no fallback
/// default route to install and the whole box (plus its LAN clients) goes
/// offline. So on the 1 -> 0 edge we restore every participating section's
/// `defaultroute=1` and nudge netifd for any section that already holds an
/// address but lost its route. The whole flip is serialised on the writer
/// lock. Enabling only persists the flag; normal policy/reconcile resumes on
/// the next watch tick, hotplug event or explicit `apply`.
async fn cmd_set_enabled(value: &str) -> i32 {
    let want = match value {
        "1" | "true" | "yes" | "on" => true,
        "0" | "false" | "no" | "off" => false,
        _ => {
            eprintln!("Usage: h5000m-netmode set-enabled {{0|1}}");
            return 64;
        }
    };
    if !state::acquire_lock_async(5).await {
        eprintln!("another exit policy update is already running");
        return 2;
    }

    let was = AppConfig::load().enabled;
    if uci::uci_set_commit(
        "h5000m_netmode",
        "h5000m_netmode.settings.enabled",
        if want { "1" } else { "0" },
    )
    .await
    .is_err()
    {
        state::release_lock();
        eprintln!("failed to persist enabled state");
        return 1;
    }

    let mut rc = 0;
    if was && !want {
        // One-shot un-park of every section this plugin may have touched.
        let snap = network::read_live_state().await;
        let mut reopened: Vec<(crate::types::Group, crate::types::Family, String)> = Vec::new();
        for g in crate::types::Group::ALL {
            for fam in crate::types::Family::ALL {
                let sec = snap.group_sec(g, fam);
                if sec.is_empty() || !uci::uci_has_key(&format!("network.{sec}")) {
                    continue;
                }
                let line =
                    crate::switch::transaction::network_option_setline(sec, "defaultroute", "1");
                if let Some(line) = line {
                    if crate::switch::transaction::apply_uci_lines(&[line], "network")
                        .await
                        .is_err()
                    {
                        rc = 1;
                    }
                    reopened.push((g, fam, sec.to_string()));
                }
            }
        }
        // Ask netifd to re-install routes for sections that already hold an
        // address but currently have no default route of that family.
        let mut reloaded = false;
        for (g, fam, sec) in &reopened {
            if network::group_family_has_address(&snap, *g, *fam)
                && snap.group_route(*g, *fam).is_none()
            {
                let _ = crate::system::command::ifup_section(sec).await;
                reloaded = true;
            }
        }
        if reloaded {
            tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        }
        let _ = state::state_write(&[("enabled_cleanup", "1")]);
        log::log_info(
            "config",
            "plugin disabled; restored all parked default routes to 1",
        );
    }

    state::release_lock();
    println!("enabled={}", if want { "1" } else { "0" });
    rc
}

/// `health`: one forced probe round; prints the cached verdicts.
async fn cmd_health(cfg: &AppConfig) -> i32 {
    let snap = network::read_live_state().await;
    crate::health::refresh_health(&snap, cfg, true).await;
    println!("wan={}", state::health_get("wan"));
    println!("modem={}", state::health_get("modem"));
    println!("wan6={}", state::health_get("wan6"));
    println!("modem6={}", state::health_get("modem6"));
    println!("wan_devices={}", snap.wan_devs.join(" "));
    println!("modem_devices={}", snap.modem_devs.join(" "));
    0
}

/// `apply_policy` + `state_init` + `reconcile_body` (the first-install path).
async fn cmd_apply(cfg: &AppConfig) -> i32 {
    let pre = network::read_live_state().await;
    if crate::switch::transaction::apply_policy(cfg.mode, &pre)
        .await
        .is_err()
    {
        log::log_warn("apply", "failed to persist exit policy");
        eprintln!("failed to persist exit policy");
        return 1;
    }
    let snap = network::read_live_state().await;
    let _ = crate::reconcile::reconcile_body(cfg, &snap, false).await;
    0
}

/// `reconcile`: serialised evaluation (hotplug + watchdog path).
async fn cmd_reconcile(cfg: &AppConfig) -> i32 {
    if !state::acquire_lock_async(cfg.reconcile_wait).await {
        eprintln!("another exit policy update is already running");
        return 2;
    }
    let snap = network::read_live_state().await;
    let rc = crate::reconcile::reconcile_body(cfg, &snap, false).await;
    state::release_lock();
    match rc {
        Ok(()) => 0,
        Err(_) => 1,
    }
}

/// The main dispatcher. Returns the process exit code.
///
/// Builds a single-thread Tokio runtime (no worker pool; probe fan-out and
/// command calls are all non-blocking epoll/timer driven) and drives the async
/// command tree. Kept as the synchronous public entry point so callers and the
/// test harness can invoke it without caring about the runtime.
pub fn dispatch(args: &[String]) -> i32 {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("tokio runtime");
    rt.block_on(dispatch_async(args))
}

async fn dispatch_async(args: &[String]) -> i32 {
    let cfg = AppConfig::load();
    let action = args.first().map(|s| s.as_str()).unwrap_or("");

    // Read-only commands stay available while disabled so the UI can still
    // show status and re-enable. `set-enabled` is the one mutating command
    // that must work while off (it is how the plugin is turned back on); it
    // handles its own locking and cleanup. Everything else that could move a
    // route or rewrite UCI policy is refused with a distinct exit code (65).
    let read_only = matches!(
        action,
        "now-cs"
            | "status"
            | "iface-role"
            | "list-devices"
            | "get-device-map"
            | "eth-candidates"
            | "set-enabled"
    );
    let eth_fallback_read =
        action == "eth-fallback" && args.get(1).map(|s| s.as_str()).unwrap_or("") != "set";
    if !cfg.enabled && !read_only && !eth_fallback_read {
        eprintln!("plugin disabled (h5000m_netmode.settings.enabled=0); enable it first");
        return 65;
    }

    // set-enabled <0|1>: the global on/off switch. Disabling also performs a
    // one-shot cleanup that restores every parked `defaultroute=0` to 1, so
    // turning the plugin off can never leave the box without a default route.
    if action == "set-enabled" {
        return cmd_set_enabled(args.get(1).map(|s| s.as_str()).unwrap_or("")).await;
    }

    match action {
        "now-cs" => {
            println!("{}", now_cs());
            0
        }
        "status" => {
            crate::system::log::disable();
            // The live snapshot (parallel section ubus queries) and the
            // wireless summary (wireless status + per-wlan assoclist) are
            // independent; run both concurrently.
            let (snap, wifi) =
                tokio::join!(network::read_live_state(), crate::status::wireless_state());
            print!(
                "{}",
                crate::status::render_status_with_wifi(&cfg, &snap, wifi)
            );
            0
        }
        "iface-role" => {
            let sec = args.get(1).map(|s| s.as_str()).unwrap_or("");
            if sec.is_empty()
                || !sec.chars().all(|c| {
                    c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '@' || c == '-'
                })
            {
                return 64;
            }
            println!("{}", network::iface_role(sec));
            0
        }
        "list-devices" => {
            list_devices();
            0
        }
        "get-device-map" => {
            cmd_get_device_map().await;
            0
        }
        "get-settings" => {
            cmd_get_settings(&cfg);
            0
        }
        "set-settings" => cmd_set_settings(&cfg, &args[1..]).await,
        "eth-candidates" => {
            cmd_eth_candidates();
            0
        }
        "eth-fallback" => {
            let sub: Vec<String> = args[1..].to_vec();
            if sub.is_empty() {
                eprintln!("Usage: h5000m-netmode eth-fallback {{set <sections>|get}}");
                return 64;
            }
            let rc = if sub[0] == "set" {
                if !state::acquire_lock_async(0).await {
                    eprintln!("another exit policy update is already running");
                    return 2;
                }
                let rc = cmd_eth_fallback(&sub).await;
                state::release_lock();
                rc
            } else {
                cmd_eth_fallback(&sub).await
            };
            rc
        }
        "set-device-map" => {
            if !state::acquire_lock_async(0).await {
                eprintln!("another exit policy update is already running");
                return 2;
            }
            let rc = cmd_set_device_map(
                &cfg,
                args.get(1).map(|s| s.as_str()).unwrap_or(""),
                args.get(2).map(|s| s.as_str()).unwrap_or(""),
            )
            .await;
            state::release_lock();
            rc
        }
        "health" => cmd_health(&cfg).await,
        "set" | "switch" => {
            if args.len() < 2 {
                usage();
                return 64;
            }
            cmd_set(
                &cfg,
                &args[1],
                args.get(2).map(|s| s.as_str()).unwrap_or(""),
            )
            .await
        }
        "align" => cmd_align(&cfg, args.get(1).map(|s| s.as_str()).unwrap_or("")).await,
        "switch-worker" => {
            if args.len() < 2 {
                return 64;
            }
            let gen: u32 = crate::types::num_or(args.get(2).map(|s| s.as_str()).unwrap_or("0"), 0);
            cmd_switch_worker(&cfg, &args[1], gen).await
        }
        "align-worker" => cmd_align_worker(&cfg).await,
        "notify" => {
            let sec = args.get(1).map(|s| s.as_str()).unwrap_or("unknown");
            if sec.is_empty()
                || !sec.chars().all(|c| {
                    c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '@' || c == '-'
                })
            {
                return 0;
            }
            match network::iface_role(sec) {
                "wan" | "modem" => {}
                _ => return 0,
            }
            hotplug_notify(
                &cfg,
                sec,
                args.get(2).map(|s| s.as_str()).unwrap_or("event"),
            )
            .await;
            0
        }
        "watch" => {
            run_watch(&cfg).await;
            0
        }
        "reconcile" => cmd_reconcile(&cfg).await,
        "apply" | "" => {
            // Every mutating action is serialised.
            if !state::acquire_lock_async(0).await {
                eprintln!("another exit policy update is already running");
                return 2;
            }
            let rc = cmd_apply(&cfg).await;
            state::release_lock();
            rc
        }
        _ => {
            usage();
            64
        }
    }
}

#[cfg(test)]
mod tests {
    use super::device_names_in;
    use crate::config::AppConfig;

    fn temp_sys_net(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "h5nm-listdev-{tag}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn list_devices_skips_bridge_slaves_and_stacked_links() {
        let root = temp_sys_net("filter");
        for d in ["eth0", "eth2", "eth3"] {
            std::fs::create_dir_all(root.join(d)).unwrap();
        }
        // Bridge/bond port: sysfs exposes master/brport (and upper_*).
        std::fs::create_dir_all(root.join("eth1/brport")).unwrap();
        std::fs::create_dir_all(root.join("eth1/master")).unwrap();
        std::fs::create_dir_all(root.join("eth1/upper_br-lan")).unwrap();
        // Stacked VLAN on eth0: lower_eth0 is enough to disqualify it.
        std::fs::create_dir_all(root.join("eth0.10/lower_eth0")).unwrap();
        // Unrelated names are still excluded by the shell-compatible filter.
        std::fs::create_dir_all(root.join("wlan0")).unwrap();
        std::fs::create_dir_all(root.join("br-lan")).unwrap();

        let devs = device_names_in(&root);
        assert_eq!(devs, vec!["eth0", "eth2", "eth3"]);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn parse_settings_updates_normalizes_and_rejects_invalid_values() {
        let cfg = AppConfig::default();
        let args = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let changed = super::parse_settings_updates(
            &cfg,
            &args(&["watch_interval=25", "strict_dual_stack=true"]),
        )
        .unwrap();
        assert_eq!(
            changed,
            vec![
                ("watch_interval", "25".to_string()),
                ("strict_dual_stack", "1".to_string())
            ]
        );
        assert!(
            super::parse_settings_updates(&cfg, &args(&["watch_interval=10"]))
                .unwrap()
                .is_empty()
        );
        assert!(super::parse_settings_updates(&cfg, &args(&["nope=1"])).is_err());
        assert!(super::parse_settings_updates(&cfg, &args(&["watch_interval=1"])).is_err());
        assert!(super::parse_settings_updates(&cfg, &args(&["watcher=maybe"])).is_err());
        assert!(
            super::parse_settings_updates(&cfg, &args(&["probe_attempts=2", "probe_ok=3"]))
                .is_err()
        );
        assert!(
            super::parse_settings_updates(&cfg, &args(&["probe_attempts=4", "probe_ok=3"])).is_ok()
        );
    }
}
