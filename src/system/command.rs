//! Bounded external-command wrapper (Tokio).
//!
//! The Rust core performs all reads in-process; a small set of OpenWrt-native
//! operations still requires its own binaries and is wrapped here with a hard
//! timeout so a wedged daemon can never hang a switch or an RPC:
//!   * `ubus` – network.interface.<sec> status (per-section up/available
//!     state), wireless status (status output only);
//!   * `ifup` – one bounded retry inside `wait_group_family`;
//!   * `uci`  – mutations only (see config/uci.rs);
//!   * `mt5700m-manager sync` – post-commit vendor integration.
//!
//! Every child is driven through `tokio::process` with `kill_on_drop` and
//! `tokio::time::timeout`: the old wrapper polled `try_wait` every 20 ms and
//! read the pipe through a non-blocking fd, which both burned a scheduler slot
//! per call and added up to one poll interval to every `ubus` fork. Here the
//! runtime parks the task until the child exits or the deadline fires, and a
//! whole snapshot can ask all four sections in parallel.
//!
//! No business module ever invokes a subprocess directly.

use std::collections::BTreeMap;
use std::process::Stdio;
use std::sync::Mutex;
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::Command;

use crate::types::{Error, Result};

/// Run a command with a hard timeout. Returns stdout on rc 0, Err otherwise.
pub async fn run_bounded(program: &str, args: &[&str], timeout: Duration) -> Result<String> {
    run_bounded_impl(program, args, None, timeout).await
}

/// `run_bounded` with the given bytes on the child's stdin (used by
/// `uci batch`, which reads its commands one per line from stdin).
pub async fn run_bounded_stdin(
    program: &str,
    args: &[&str],
    input: &[u8],
    timeout: Duration,
) -> Result<String> {
    run_bounded_impl(program, args, Some(input), timeout).await
}

async fn run_bounded_impl(
    program: &str,
    args: &[&str],
    input: Option<&[u8]>,
    timeout: Duration,
) -> Result<String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        });
    // A timed-out child is killed when its handle is dropped; the explicit
    // start_kill + wait on the timeout branch below also reaps it.
    cmd.kill_on_drop(true);
    let mut child = cmd
        .spawn()
        .map_err(|e| Error::system(format!("spawn {program}: {e}")))?;

    if let Some(data) = input {
        if let Some(mut si) = child.stdin.take() {
            let data = data.to_vec();
            // Write on a task so a full pipe cannot deadlock the wait below
            // (a `uci batch` script is a few hundred bytes, but the bound is
            // still correct for arbitrary input).
            tokio::spawn(async move {
                let _ = si.write_all(&data).await;
                let _ = si.shutdown().await;
            });
        }
    }

    let mut stdout = child
        .stdout
        .take()
        .ok_or_else(|| Error::system(format!("spawn {program}: no stdout pipe")))?;
    let mut out_buf = Vec::new();
    let outcome = {
        let io = async {
            let (status, read) = tokio::join!(child.wait(), stdout.read_to_end(&mut out_buf));
            (status, read)
        };
        tokio::time::timeout(timeout, io).await
    };
    match outcome {
        Ok((Ok(status), Ok(_))) => {
            if status.success() {
                Ok(String::from_utf8_lossy(&out_buf).into_owned())
            } else {
                Err(Error::system(format!(
                    "{program} rc={}",
                    status.code().unwrap_or(-1)
                )))
            }
        }
        Ok((Ok(_), Err(e))) => Err(Error::system(format!("read {program}: {e}"))),
        Ok((Err(e), _)) => Err(Error::system(format!("wait {program}: {e}"))),
        Err(_) => {
            let _ = child.start_kill();
            let _ = child.wait().await;
            Err(Error::system(format!(
                "{program} timed out after {}s",
                timeout.as_secs()
            )))
        }
    }
}

// ---------------------------------------------------------------------------
// ubus answer memoisation (one snapshot = one query per section)
// ---------------------------------------------------------------------------

type UbusCache = BTreeMap<String, Option<String>>;

fn ubus_cache() -> &'static Mutex<UbusCache> {
    static CACHE: std::sync::OnceLock<Mutex<UbusCache>> = std::sync::OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(BTreeMap::new()))
}

/// Drop the memoised ubus answers. `read_live_state` calls this once at the
/// start of every snapshot: within one snapshot the same section is queried
/// once (a snapshot build + the status DNS pass used to fork `ubus` six
/// times for at most four distinct sections).
pub fn invalidate_ubus_cache() {
    match ubus_cache().lock() {
        Ok(mut g) => g.clear(),
        Err(e) => e.into_inner().clear(),
    }
}

/// Insert one pre-fetched answer (used by the parallel snapshot prefetch).
pub fn cache_ubus_section(sec: &str, value: Option<String>) {
    match ubus_cache().lock() {
        Ok(mut g) => {
            g.insert(sec.to_string(), value);
        }
        Err(e) => {
            e.into_inner().insert(sec.to_string(), value);
        }
    }
}

/// Read a memoised answer without spawning anything. `None` when the section
/// has not been queried in this snapshot yet, `Some(None)` when `ubus` failed
/// and the failure itself was memoised.
pub fn ubus_section_status_cached(sec: &str) -> Option<Option<String>> {
    match ubus_cache().lock() {
        Ok(g) => g.get(sec).cloned(),
        Err(e) => e.into_inner().get(sec).cloned(),
    }
}

/// Escape a string for embedding in a JSON literal.
fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

/// `run_bounded` with the default 5s bound.
pub async fn run_bounded_default(program: &str, args: &[&str]) -> Result<String> {
    run_bounded(program, args, Duration::from_secs(5)).await
}

/// Resolve one helper binary without assuming a single layout.
///
/// A compile-time constant is wrong on some images: the H5000M ImmortalWrt
/// firmware ships `ubus` at `/bin/ubus`, while the old default here was
/// `/usr/bin/ubus`. That failure is silent - every
/// `network.interface.<sec> status` read returns None, so `up`/`available`
/// collapse to 0 and the status page (and any caller that trusts those fields)
/// reports a healthy WAN as down. Resolution order mirrors `command -v`:
/// explicit test seam -> `PATH` -> known absolute locations -> bare name
/// (execvp then reports the real error).
pub(crate) fn resolve_bin(env_key: &str, name: &str, known: &[&str]) -> String {
    if let Some(v) = std::env::var_os(env_key) {
        let value = v.to_string_lossy().to_string();
        if !value.is_empty() {
            return value;
        }
    }
    if let Some(path) = find_in_path(name) {
        return path;
    }
    for path in known {
        if std::path::Path::new(path).is_file() {
            return (*path).to_string();
        }
    }
    name.to_string()
}

fn find_in_path(name: &str) -> Option<String> {
    let path = std::env::var_os("PATH")?;
    let dirs: Vec<std::path::PathBuf> = std::env::split_paths(&path).collect();
    find_in_dirs(name, &dirs)
}

fn find_in_dirs(name: &str, dirs: &[std::path::PathBuf]) -> Option<String> {
    for dir in dirs {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate.to_string_lossy().into_owned());
        }
    }
    None
}

/// The `ubus` binary (test seam `H5000M_UBUS_BIN`).
fn ubus_bin() -> String {
    resolve_bin(
        "H5000M_UBUS_BIN",
        "ubus",
        &["/bin/ubus", "/usr/bin/ubus", "/sbin/ubus", "/usr/sbin/ubus"],
    )
}

/// The `ifup` binary (test seam `H5000M_IFUP_BIN`).
fn ifup_bin() -> String {
    resolve_bin(
        "H5000M_IFUP_BIN",
        "ifup",
        &["/sbin/ifup", "/usr/sbin/ifup", "/bin/ifup"],
    )
}

/// `ubus call network.interface.<sec> status` with a 1s connect-timeout hint.
/// Returns None on any failure (the caller decides the fallback). Memoised
/// for the lifetime of one snapshot (see `invalidate_ubus_cache`).
pub async fn ubus_section_status(sec: &str) -> Option<String> {
    if let Some(v) = ubus_section_status_cached(sec) {
        return v;
    }
    let v = run_bounded_default(
        &ubus_bin(),
        &["call", &format!("network.interface.{sec}"), "status"],
    )
    .await
    .ok();
    cache_ubus_section(sec, v.clone());
    v
}

/// `ubus call network.wireless status`.
pub async fn ubus_wireless_status() -> Option<String> {
    run_bounded_default(&ubus_bin(), &["call", "network.wireless", "status"])
        .await
        .ok()
}

/// `ubus call iwinfo assoclist {"device": "<dev>"}`.
pub async fn ubus_iwinfo_assoclist(dev: &str) -> Option<String> {
    let payload = format!("{{\"device\":\"{}\"}}", json_escape(dev));
    run_bounded_default(&ubus_bin(), &["call", "iwinfo", "assoclist", &payload])
        .await
        .ok()
}

/// `ifup <sec>` – bounded; never blocks a switch beyond the timeout.
pub async fn ifup_section(sec: &str) -> Result<()> {
    run_bounded_default(&ifup_bin(), &[sec]).await.map(|_| ())
}

/// `mt5700m-manager sync` (vendor integration after a committed switch).
pub async fn vendor_sync() {
    if !std::path::Path::new("/usr/sbin/mt5700m-manager").exists() {
        return;
    }
    match run_bounded_default("mt5700m-manager", &["sync"]).await {
        Ok(_) => {}
        Err(e) => {
            crate::system::log::log_warn("vendor", &format!("mt5700m-manager sync failed: {e}"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn path_lookup_finds_the_first_match() {
        let dir = std::env::temp_dir().join(format!("h5nm-path-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("ubus"), b"#!/bin/sh\n").unwrap();
        let missing = std::env::temp_dir().join("h5nm-path-does-not-exist");
        assert_eq!(
            find_in_dirs("ubus", &[missing, dir.clone()]),
            Some(dir.join("ubus").to_string_lossy().into_owned())
        );
        assert_eq!(find_in_dirs("not-there", std::slice::from_ref(&dir)), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn env_seam_wins_and_empty_means_unset() {
        std::env::set_var("H5NM_TEST_BIN", "/tmp/h5nm-seam-bin");
        assert_eq!(
            resolve_bin("H5NM_TEST_BIN", "ubus", &["/bin/ubus"]),
            "/tmp/h5nm-seam-bin"
        );
        // Empty seam must not be mistaken for a binary path.
        std::env::set_var("H5NM_TEST_BIN", "");
        let resolved = resolve_bin("H5NM_TEST_BIN", "ubus", &["/bin/ubus"]);
        assert!(!resolved.is_empty());
        std::env::remove_var("H5NM_TEST_BIN");
    }
}
