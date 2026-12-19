//! Health monitor: verdict persistence, failure streaks, throttle and score.
//!
//! Decision semantics are ported verbatim from the shell:
//!   * a family with no address/route is `unknown`, never a failure;
//!   * a group is only demoted after `probe_fail_streak` consecutive failed
//!     rounds (hysteresis against a flapping uplink);
//!   * `refresh_health(force)` skips the `health_probe_interval` throttle, used
//!     right after an interface event (the hotplug path sets `health_force`).
//!
//! The optional layered score (Link/Gateway/ICMP/TCP/DNS) is *reported* in the
//! status output; it never gates a switch – the auto-switch decision keeps the
//! legacy verdict+streak contract.
//!
//! All probes run as Tokio tasks: the four (group, family) verdict probes and
//! their gateway/TCP/DNS scoring layers are in flight together, and a targeted
//! refresh (`refresh_health_group`) only touches its own group — the other
//! group's cached verdict, streak and score are preserved instead of being
//! overwritten with `unknown`, and it does not advance the full-round `ts`
//! stamp (so a flapping interface cannot indefinitely starve the other group
//! of a full probe).

use crate::config::AppConfig;
use crate::network::{self, LiveSnapshot};
use crate::probe;
use crate::state;
use crate::system::log;
use crate::types::{Family, Group, Verdict};

pub mod score;

/// `health_probe_interval` throttle: returns true when a new round may run.
pub fn throttle_ok(cfg: &AppConfig, force: bool) -> bool {
    if force {
        return true;
    }
    let interval = cfg.health_probe_interval;
    if interval == 0 {
        return true;
    }
    let now = crate::system::clock::unix_ts();
    let last = crate::types::num_or::<u64>(&state::health_get("ts"), 0);
    // Allow a fresh round unless the previous one is recent. A missing or
    // zero clock stamp always allows one (boot / fresh install).
    !(last > 0 && now > 0 && now.saturating_sub(last) < interval as u64)
}

/// `refresh_health <force>`: one bounded probe round for every (group, family)
/// that structurally can answer; verdicts and failure streaks are persisted.
/// The four (group, family) probes run in parallel as Tokio tasks: this runs
/// while the writer lock is held on the hotplug/reconcile path, and a
/// sequential worst case (four families × attempts × timeout) could park the
/// lock for half a minute.
pub async fn refresh_health(snap: &LiveSnapshot, cfg: &AppConfig, force: bool) {
    refresh_health_scope(snap, cfg, force, None).await;
}

/// `refresh_health_group <force>`: the hotplug path's targeted variant -
/// refresh only the two families of ONE group (the exit the event belongs
/// to). The other group's cached verdicts, streaks and scores stay: an event
/// on the modem cannot change what the wired WAN answers, and those verdicts
/// are at most `health_probe_interval` old, exactly what the throttled path
/// accepts.
pub async fn refresh_health_group(snap: &LiveSnapshot, cfg: &AppConfig, force: bool, group: Group) {
    refresh_health_scope(snap, cfg, force, Some(group)).await;
}

fn verdict_key(g: Group, f: Family) -> String {
    let base = match g {
        Group::Wan => "wan",
        Group::Modem => "modem",
    };
    format!("{base}{}", f.suffix())
}

fn fail_key(g: Group, f: Family) -> String {
    format!("{}_fail", verdict_key(g, f))
}

fn score_key(g: Group, f: Family) -> String {
    format!("{}_score", verdict_key(g, f))
}

/// Evaluate one (group, family) pair: the verdict probe runs concurrently
/// with the scoring layers. When the pair is not being refreshed, its cached
/// verdict/score are returned untouched.
async fn eval_pair(
    snap: &LiveSnapshot,
    cfg: &AppConfig,
    g: Group,
    f: Family,
    refresh: bool,
) -> (Verdict, u32) {
    if !refresh {
        let v = Verdict::parse(&state::health_get(&verdict_key(g, f)));
        let sc = crate::types::num_or::<u32>(&state::health_get(&score_key(g, f)), 0);
        return (v, sc);
    }

    let ready = match (g, f) {
        (Group::Wan, Family::V4) => snap.wan4_ready,
        (Group::Wan, Family::V6) => snap.wan6_ready,
        (Group::Modem, Family::V4) => snap.modem4_ready,
        (Group::Modem, Family::V6) => snap.modem6_ready,
    };
    let devs = snap.group_devs(g, f).to_vec();
    let probe_fut = async {
        if ready {
            probe::probe_group_family(
                f,
                g,
                &devs,
                cfg.probe_attempts,
                cfg.probe_ok,
                cfg.probe_timeout,
                &cfg.probe_targets,
                &cfg.probe_targets6,
            )
            .await
        } else {
            // A family that cannot answer is `unknown`, never a failure - no
            // probe is spawned for it.
            Verdict::Unknown
        }
    };
    let link = score::link_points(snap, g, f);
    let (verdict, probe_pts) = tokio::join!(probe_fut, score::probe_layer_points(snap, cfg, g, f));
    let score = (link + probe_pts + score::icmp_points(verdict)).min(100);
    (verdict, score)
}

async fn refresh_health_scope(
    snap: &LiveSnapshot,
    cfg: &AppConfig,
    force: bool,
    only: Option<Group>,
) {
    if !throttle_ok(cfg, force) {
        return;
    }

    let selected = |g: Group| only.map(|o| o == g).unwrap_or(true);

    let (r_w4, r_w6, r_m4, r_m6) = tokio::join!(
        eval_pair(snap, cfg, Group::Wan, Family::V4, selected(Group::Wan)),
        eval_pair(snap, cfg, Group::Wan, Family::V6, selected(Group::Wan)),
        eval_pair(snap, cfg, Group::Modem, Family::V4, selected(Group::Modem)),
        eval_pair(snap, cfg, Group::Modem, Family::V6, selected(Group::Modem)),
    );

    let wan = r_w4.0;
    let wan6 = r_w6.0;
    let modem = r_m4.0;
    let modem6 = r_m6.0;

    let now = crate::system::clock::unix_ts();
    let streak = |g: Group, f: Family, v: Verdict| -> u32 {
        if selected(g) {
            next_streak(&fail_key(g, f), v)
        } else {
            crate::types::num_or::<u32>(&state::health_get(&fail_key(g, f)), 0)
        }
    };
    let wan_fail = streak(Group::Wan, Family::V4, wan);
    let modem_fail = streak(Group::Modem, Family::V4, modem);
    let wan6_fail = streak(Group::Wan, Family::V6, wan6);
    let modem6_fail = streak(Group::Modem, Family::V6, modem6);

    // Targeted refresh keeps the full-round timestamp intact; otherwise a
    // frequently flapping interface would keep resetting the interval and
    // the other group's cached verdicts would never be refreshed.
    let ts = if only.is_none() {
        now.to_string()
    } else {
        state::health_get("ts")
    };

    let _ = state::health_write(&[
        ("wan", wan.as_str()),
        ("modem", modem.as_str()),
        ("wan6", wan6.as_str()),
        ("modem6", modem6.as_str()),
        ("wan_fail", &wan_fail.to_string()),
        ("modem_fail", &modem_fail.to_string()),
        ("wan6_fail", &wan6_fail.to_string()),
        ("modem6_fail", &modem6_fail.to_string()),
        ("wan_score", &r_w4.1.to_string()),
        ("wan6_score", &r_w6.1.to_string()),
        ("modem_score", &r_m4.1.to_string()),
        ("modem6_score", &r_m6.1.to_string()),
        ("ts", &ts),
    ]);

    log::log_info(
        "health",
        &format!(
            "health check: wan={}/{wan6} modem={}/{modem6}",
            wan.as_str(),
            modem.as_str()
        ),
    );
}

fn next_streak(key: &str, v: Verdict) -> u32 {
    let cur = crate::types::num_or::<u32>(&state::health_get(key), 0);
    match v {
        Verdict::Up => 0,
        Verdict::Down => cur + 1,
        Verdict::Unknown => cur,
    }
}

/// `health_streak <group> <4|6>`.
pub fn health_streak(g: Group, fam: Family) -> u32 {
    network::cached_health_streak(g, fam)
}

/// `group_degraded`: a complete group whose required family has failed
/// `probe_fail_streak` consecutive rounds.
pub fn group_degraded(snap: &LiveSnapshot, cfg: &AppConfig, g: Group) -> bool {
    if !network::group_complete(snap, g, cfg.strict_dual_stack) {
        return false;
    }
    for fam in Family::ALL {
        // strict_dual_stack=0: IPv6 never gates the group predicates. The old
        // loop ignored strict_dual_stack here even though group_complete /
        // group_complete_online skip v6, so a long-dead wan6 streak made a
        // healthy IPv4 WAN look "degraded" and flipped the exit back and forth
        // between failback and failover on every cooldown.
        if fam == Family::V6 && !cfg.strict_dual_stack {
            continue;
        }
        if !network::group_family_required(snap, g, fam, cfg.strict_dual_stack) {
            continue;
        }
        if health_streak(g, fam) >= cfg.probe_fail_streak {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn streak_semantics() {
        // Unknown must not advance the streak; Down advances; Up resets.
        let c = AppConfig::default();
        let _ = c;
        assert_eq!(next_streak("wan_fail", Verdict::Unknown), 0);
    }

    #[test]
    fn health_keys_stay_compatible() {
        assert_eq!(verdict_key(Group::Wan, Family::V4), "wan");
        assert_eq!(verdict_key(Group::Wan, Family::V6), "wan6");
        assert_eq!(verdict_key(Group::Modem, Family::V4), "modem");
        assert_eq!(verdict_key(Group::Modem, Family::V6), "modem6");
        assert_eq!(fail_key(Group::Modem, Family::V6), "modem6_fail");
        assert_eq!(score_key(Group::Wan, Family::V6), "wan6_score");
    }
}
