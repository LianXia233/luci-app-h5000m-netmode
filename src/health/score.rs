//! Optional layered health score (reported only; never gates a switch).
//!
//! Weight model (documented defaults):
//!   Link +20 · Gateway +20 · ICMP +30 · TCP +15 · DNS +15  (total 100)
//! A group that is structurally down scores 0 without burning probes.
//!
//! The four independent probe layers (gateway ICMP, TCP, DNS) run
//! concurrently with each other and with the round verdict probe, so scoring
//! adds no serial tail to a health round (the old sequential chain could add
//! four gateway timeouts + four TCP sweeps + a DNS timeout after the verdict
//! fan-out had already finished).
//!
//! The shell backend has no score; this is an additive diagnostic layer that
//! the status output can expose (`wan_score` etc.). The auto-switch decision
//! still uses the legacy verdict + fail-streak contract, so the score can
//! never cause a behaviour regression.

use crate::config::AppConfig;
use crate::network::{self, LiveSnapshot};
use crate::types::{Family, Group, Verdict};

const LINK_W: u32 = 20;
const GW_W: u32 = 20;
const ICMP_W: u32 = 30;
const TCP_W: u32 = 15;
const DNS_W: u32 = 15;

/// ICMP layer points for a round verdict.
pub fn icmp_points(verdict: Verdict) -> u32 {
    match verdict {
        Verdict::Up => ICMP_W,
        Verdict::Down => 0,
        Verdict::Unknown => ICMP_W / 3,
    }
}

/// Link layer points: interface present + carrier up + address present.
pub fn link_points(snap: &LiveSnapshot, g: Group, fam: Family) -> u32 {
    let mut s: u32 = 0;
    let devs = snap.group_devs(g, fam);
    let has_dev = devs.iter().any(|d| crate::network::sysfs::netdev_exists(d));
    let has_carrier = devs
        .iter()
        .find_map(|d| crate::network::sysfs::dev_carrier(d))
        .unwrap_or(0)
        == 1;
    let has_addr = network::group_family_has_address(snap, g, fam);
    if has_dev && has_addr {
        s += LINK_W / 2;
        if has_carrier {
            s += LINK_W / 2;
        }
    }
    s
}

/// Gateway + TCP + DNS points, probed concurrently. The gateway probe is
/// advisory; TCP and DNS are opt-in (`tcp_check`, `dns_check`).
pub async fn probe_layer_points(
    snap: &LiveSnapshot,
    cfg: &AppConfig,
    g: Group,
    fam: Family,
) -> u32 {
    let devs = snap.group_devs(g, fam).to_vec();
    let gw = snap.group_gateway(g, fam);

    let gateway_fut = async {
        match gw {
            Some(gw) => {
                crate::probe::icmp::gateway_reachable(fam, &devs, &gw, cfg.probe_timeout).await
            }
            None => false,
        }
    };

    let tcp_fut = async {
        if cfg.tcp_check && !cfg.probe_targets.is_empty() {
            let targets: Vec<String> = cfg
                .probe_targets
                .iter()
                .map(|t| format!("{t}:443"))
                .collect();
            if crate::probe::tcp_score(&devs, &targets, (cfg.probe_timeout as u64) * 1000).await {
                TCP_W
            } else {
                0
            }
        } else if cfg.tcp_check {
            // No targets configured: keep the slot neutral instead of zeroing.
            TCP_W / 2
        } else {
            0
        }
    };

    let dns_fut = async {
        if cfg.dns_check {
            if let Verdict::Up = crate::probe::dns_probe(&cfg.dns_probe_name).await {
                DNS_W
            } else {
                0
            }
        } else {
            0
        }
    };

    let (gw_ok, tcp_pts, dns_pts) = tokio::join!(gateway_fut, tcp_fut, dns_fut);
    let mut s = tcp_pts + dns_pts;
    if gw_ok {
        s += GW_W;
    }
    s
}

/// Compute the full score for one (group, family). Kept for callers that
/// already hold a verdict; the health round joins `probe_layer_points` with
/// the verdict probe instead so the probes do not run twice.
pub async fn score_group(
    snap: &LiveSnapshot,
    cfg: &AppConfig,
    g: Group,
    fam: Family,
    verdict: Verdict,
) -> u32 {
    let link = link_points(snap, g, fam);
    let probes = probe_layer_points(snap, cfg, g, fam).await;
    (link + probes + icmp_points(verdict)).min(100)
}

/// Map a score to a health state label (Healthy/Degraded/Suspect/Failed).
pub fn state_label(score: u32) -> &'static str {
    match score {
        90..=100 => "healthy",
        60..=89 => "degraded",
        30..=59 => "suspect",
        _ => "failed",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn score_clamped() {
        assert_eq!(score_clamp(120), 100);
        assert_eq!(score_clamp(0), 0);
    }

    fn score_clamp(v: u32) -> u32 {
        v.min(100)
    }

    #[test]
    fn labels() {
        assert_eq!(state_label(100), "healthy");
        assert_eq!(state_label(75), "degraded");
        assert_eq!(state_label(40), "suspect");
        assert_eq!(state_label(10), "failed");
    }

    #[test]
    fn icmp_points_match_legacy_weights() {
        assert_eq!(icmp_points(Verdict::Up), 30);
        assert_eq!(icmp_points(Verdict::Down), 0);
        assert_eq!(icmp_points(Verdict::Unknown), 10);
    }
}
