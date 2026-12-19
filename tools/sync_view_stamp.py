#!/usr/bin/env python3
"""Keep the LuCI view URL content-addressed by the package version.

LuCI loads a view as `view/<path>.js?v=<LuCI resource_version>`.  The query is
the LuCI package version (e.g. 26.349...), not ours, and Request.get uses
cache:true, so replacing netmode.js on the router does not invalidate an open
browser's cached copy.  Stamp the package version into the *path* instead:
menu.d points at `netmode_v<ver>_r<release>`, and the bytes live in that file.

The canonical source stays htdocs/luci-static/resources/view/h5000m/netmode.js
so tooling and diffs stay readable; this script copies it to the stamped name
and rewrites menu.d.  Run after every PKG_VERSION/PKG_RELEASE bump.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAKEFILE = ROOT / "Makefile"
VIEW_DIR = ROOT / "htdocs/luci-static/resources/view/h5000m"
SOURCE = VIEW_DIR / "netmode.js"
MENU = ROOT / "root/usr/share/luci/menu.d/luci-app-h5000m-netmode.json"


def stamp() -> tuple[str, Path]:
    mk = MAKEFILE.read_text(encoding="utf-8")
    ver = re.search(r"^PKG_VERSION:=\s*(\S+)", mk, re.M)
    rel = re.search(r"^PKG_RELEASE:=\s*(\S+)", mk, re.M)
    if not ver or not rel:
        raise SystemExit("sync_view_stamp: PKG_VERSION/PKG_RELEASE missing from Makefile")
    slug = "v%s_r%s" % (ver.group(1).replace(".", "_"), rel.group(1))
    name = "netmode_%s.js" % slug
    return slug, VIEW_DIR / name


def main() -> int:
    check = "--check" in sys.argv[1:]
    slug, target = stamp()
    canonical = SOURCE.read_bytes()
    problems: list[str] = []

    if check:
        if not target.exists():
            problems.append(f"{target.relative_to(ROOT)} is missing (run python3 tools/sync_view_stamp.py)")
        elif target.read_bytes() != canonical:
            problems.append(
                f"{target.relative_to(ROOT)} differs from {SOURCE.relative_to(ROOT)} "
                "(run python3 tools/sync_view_stamp.py)"
            )
    else:
        target.write_bytes(canonical)
        print(f"wrote {target.relative_to(ROOT)} ({len(canonical)} bytes)")

    # Drop stale stamped copies from earlier releases.
    for p in sorted(VIEW_DIR.glob("netmode_v*.js")):
        if p.name != target.name:
            if check:
                problems.append(f"stale stamped view {p.relative_to(ROOT)} (run python3 tools/sync_view_stamp.py)")
            else:
                p.unlink()
                print(f"removed stale {p.relative_to(ROOT)}")

    menu_text = MENU.read_text(encoding="utf-8")
    want_path = f"h5000m/netmode_{slug}"
    new_menu, count = re.subn(
        r'("path"\s*:\s*"h5000m/)[^"]+(")',
        lambda m: m.group(1) + "netmode_" + slug + m.group(2),
        menu_text,
    )
    if count != 1:
        raise SystemExit(f"sync_view_stamp: expected 1 h5000m view path in menu.d, found {count}")

    if check:
        if new_menu != menu_text:
            problems.append(
                f"{MENU.relative_to(ROOT)} does not point at {want_path} "
                "(run python3 tools/sync_view_stamp.py)"
            )
        if problems:
            print("sync_view_stamp: FAIL", file=sys.stderr)
            for p in problems:
                print("  - " + p, file=sys.stderr)
            return 1
        print(f"sync_view_stamp: OK ({want_path}, {len(canonical)} bytes)")
        return 0

    # Explicit LF: on Windows, text-mode writes otherwise emit CRLF, which
    # breaks the repository's `* text=auto eol=lf` contract for shipped files.
    MENU.write_text(new_menu, encoding="utf-8", newline="\n")
    print(f"menu path -> {want_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
