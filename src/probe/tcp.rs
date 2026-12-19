//! TCP connect probe bound to the interface (opt-in layer).
//!
//! A non-blocking socket is created, `SO_BINDTODEVICE`'d, `connect`'d and
//! registered with Tokio's `AsyncFd` for readiness; the hard timeout is a
//! `tokio::time::timeout`, so the probe never parks a thread. This is the
//! Layer-4 check the shell backend does not have; it is off by default
//! (`tcp_check`), feeds the optional health score, and never joins the
//! auto-switch decision.

use std::net::{IpAddr, SocketAddr};
use std::time::{Duration, Instant};

use tokio::io::unix::AsyncFd;

use crate::probe::OwnedFd;
use crate::types::{Error, Family, Result};

pub async fn tcp_connect(dev: &str, addr: IpAddr, port: u16, timeout: Duration) -> Result<bool> {
    let family = match addr {
        IpAddr::V4(_) => Family::V4,
        IpAddr::V6(_) => Family::V6,
    };
    let af = match family {
        Family::V4 => libc::AF_INET,
        Family::V6 => libc::AF_INET6,
    };
    let fd = unsafe {
        libc::socket(
            af,
            libc::SOCK_STREAM | libc::SOCK_CLOEXEC | libc::SOCK_NONBLOCK,
            0,
        )
    };
    if fd < 0 {
        return Err(Error::probe(format!(
            "tcp socket: {}",
            std::io::Error::last_os_error()
        )));
    }
    let afd = unsafe { AsyncFd::register(OwnedFd(fd)) }
        .map_err(|e| Error::probe(format!("tcp register: {e}")))?;
    let cdev = std::ffi::CString::new(dev).map_err(|_| Error::probe("dev NUL"))?;
    let rc = unsafe {
        libc::setsockopt(
            fd,
            libc::SOL_SOCKET,
            libc::SO_BINDTODEVICE,
            cdev.as_ptr() as *const libc::c_void,
            cdev.as_bytes().len() as libc::socklen_t,
        )
    };
    if rc < 0 {
        return Err(Error::probe(format!(
            "SO_BINDTODEVICE({dev}): {}",
            std::io::Error::last_os_error()
        )));
    }
    let rc = match (family, addr) {
        (Family::V4, IpAddr::V4(a)) => unsafe {
            let sa = libc::sockaddr_in {
                sin_family: libc::AF_INET as u16,
                sin_port: port.to_be(),
                // octets() is already network byte order in memory; a
                // .to_be() here double-swaps the address (see icmp.rs).
                sin_addr: libc::in_addr {
                    s_addr: u32::from_ne_bytes(a.octets()),
                },
                sin_zero: [0; 8],
            };
            libc::connect(
                fd,
                &sa as *const libc::sockaddr_in as *const libc::sockaddr,
                std::mem::size_of::<libc::sockaddr_in>() as libc::socklen_t,
            )
        },
        (Family::V6, IpAddr::V6(a)) => unsafe {
            let sa = libc::sockaddr_in6 {
                sin6_family: libc::AF_INET6 as u16,
                sin6_port: port.to_be(),
                sin6_flowinfo: 0,
                sin6_addr: libc::in6_addr {
                    s6_addr: a.octets(),
                },
                sin6_scope_id: 0,
            };
            libc::connect(
                fd,
                &sa as *const libc::sockaddr_in6 as *const libc::sockaddr,
                std::mem::size_of::<libc::sockaddr_in6>() as libc::socklen_t,
            )
        },
        _ => return Err(Error::probe("family/addr mismatch")),
    };
    if rc == 0 {
        return Ok(true);
    }
    let err = std::io::Error::last_os_error();
    let raw = err.raw_os_error().unwrap_or(0);
    // ECONNREFUSED means the host answered; EINPROGRESS is the normal
    // non-blocking connect path. Any other immediate network error means the
    // path does not work.
    if raw == libc::ECONNREFUSED || raw == libc::ECONNRESET {
        return Ok(true);
    }
    if raw != libc::EINPROGRESS && raw != libc::EAGAIN && raw != libc::EINTR {
        return Ok(false);
    }

    // Wait for connect completion (writable) with the hard deadline.
    let deadline = Instant::now() + timeout;
    let remaining = deadline.saturating_duration_since(Instant::now());
    if remaining.is_zero() {
        return Ok(false);
    }
    let _guard = match tokio::time::timeout(remaining, afd.writable()).await {
        Ok(Ok(g)) => g,
        _ => return Ok(false),
    };
    let mut err: libc::c_int = 0;
    let mut elen = std::mem::size_of::<libc::c_int>() as libc::socklen_t;
    let grc = unsafe {
        libc::getsockopt(
            fd,
            libc::SOL_SOCKET,
            libc::SO_ERROR,
            &mut err as *mut _ as *mut libc::c_void,
            &mut elen,
        )
    };
    if grc < 0 {
        return Ok(false);
    }
    // Writable with SO_ERROR 0 means connected.
    if err == 0 {
        return Ok(true);
    }
    // ECONNREFUSED/ECONNRESET: the path works and a host answered.
    if err == libc::ECONNREFUSED || err == libc::ECONNRESET {
        return Ok(true);
    }
    Ok(false)
}

/// One TCP probe against a `host:port` pair (default: public domestic services).
pub async fn tcp_probe(dev: &str, target: &str, timeout: Duration) -> Result<bool> {
    // target format: "ip" (use port 443) or "ip:port"
    let (host, port) = match target.rsplit_once(':') {
        Some((h, p)) => (h, p.parse::<u16>().unwrap_or(443)),
        None => (target, 443),
    };
    let ip: IpAddr = host
        .parse()
        .map_err(|_| Error::probe(format!("bad tcp target {host}")))?;
    let _ = SocketAddr::new(ip, port);
    tcp_connect(dev, ip, port, timeout).await
}
