#!/usr/bin/env python3
"""Publish a complete SSG build through the symlink used by Nginx."""
import fcntl
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from html.parser import HTMLParser
from pathlib import Path


BASE = Path("/var/www/verra-voile-releases/automation")
HOST = "www.europewedding.cn"
SECTIONS = ("/destinations", "/photography", "/wedding-team", "/flowers",
            "/travel-photo", "/dresses", "/wine", "/agent-chat")


class EntryAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        key = {"script": "src", "link": "href"}.get(tag)
        path = dict(attrs).get(key) or ""
        if re.fullmatch(r"/assets/[\w.-]+\.(?:js|css)", path):
            self.paths.add(path)


def check_build(root):
    manifest = json.loads((root / "ssg-manifest.json").read_text())
    routes = manifest["routes"]
    if not isinstance(routes, list) or len(set(routes)) != len(routes) or manifest["total"] != len(routes):
        raise ValueError("Incomplete or duplicate SSG routes")
    if not set(("/", *SECTIONS)).issubset(routes):
        raise ValueError("Required SSG sections are missing")
    for route in routes:
        parts = [] if route == "/" else route[1:].split("/")
        if not route.startswith("/") or any(part in (".", "..", "") for part in parts):
            raise ValueError(f"Unexpected SSG route: {route!r}")
        page = root / ("index.html" if route == "/" else route[1:] + ".html")
        if not page.is_file() or page.stat().st_size == 0:
            raise ValueError(f"Missing SSG output: {route!r}")
    entries = EntryAssets()
    entries.feed((root / "index.html").read_text())
    if not all(any(path.endswith(ext) for path in entries.paths) for ext in (".js", ".css")):
        raise ValueError("Homepage entry JavaScript or stylesheet is missing")
    checks = {"/": "index.html", **{route: route[1:] + ".html" for route in SECTIONS}}
    for path in sorted(entries.paths):
        checks[path] = path[1:]
    return {url: (root / name).read_bytes() for url, name in checks.items()}


def verify_http(checks, origin):
    deadline = time.monotonic() + 60
    for url, expected in checks.items():
        command = ["curl", "--disable", "--silent", "--show-error", "--fail",
                   "--compressed", "--connect-timeout", "4", "--max-time", "10"]
        if origin:
            command += ["--noproxy", "*", "--resolve", f"{HOST}:443:127.0.0.1"]
        command.append(f"https://{HOST}{url}")
        while True:
            result = subprocess.run(command, stdout=subprocess.PIPE)
            if result.returncode == 0 and result.stdout == expected:
                break
            if time.monotonic() >= deadline:
                endpoint = "origin" if origin else "public"
                raise RuntimeError(f"{endpoint} response differs from the release at {url}")
            time.sleep(2)


def replace_link(link, target):
    with tempfile.TemporaryDirectory(dir=link.parent) as work:
        temporary = Path(work) / "next"
        temporary.symlink_to(target)
        os.replace(temporary, link)


def retain_asset(source, destination):
    # Nginx workers and already-open pages can still request old hashed chunks.
    try:
        os.link(source, destination)
    except OSError:
        shutil.copyfile(source, destination)


def publish(dist, sha):
    versions = BASE.resolve(strict=True) / "versions"
    versions.mkdir(exist_ok=True)
    current = BASE / "current"
    pending = BASE / ".previous-unverified"
    if not current.is_symlink():
        raise RuntimeError("Provision the Nginx current symlink before publishing")
    if pending.is_symlink():
        replace_link(current, pending.resolve(strict=True))
        pending.unlink()
    previous = current.resolve(strict=True)
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    release = Path(tempfile.mkdtemp(prefix=f"build-{stamp}-{sha}-", dir=versions))
    release.chmod(0o755)
    candidate = release / "dist"
    try:
        # No symlink or special file from the build should be served through Nginx.
        for path in dist.rglob("*"):
            if path.is_symlink() or not (path.is_file() or path.is_dir()):
                raise ValueError(f"Unexpected file in the SSG build: {path.relative_to(dist)}")
        shutil.copytree(dist, candidate, copy_function=shutil.copyfile)
        checks = check_build(candidate)
        own_assets = sorted(path.name for path in (candidate / "assets").iterdir() if path.is_file())
        (release / "own-assets.json").write_text(json.dumps(own_assets))
        if previous.parent.parent == versions:
            prior_names = json.loads((previous.parent / "own-assets.json").read_text())
        else:
            prior_names = [path.name for path in (previous / "assets").iterdir()]
        for name in prior_names:
            if Path(name).name != name or name in (".", ".."):
                raise ValueError("Unexpected filename in the previous build assets")
            old = previous / "assets" / name
            target = candidate / "assets" / name
            if old.is_file() and not old.is_symlink() and not target.exists():
                retain_asset(old, target)
        for directory, _, _ in os.walk(candidate):
            Path(directory).chmod(0o755)
        replace_link(pending, previous)
        replace_link(current, candidate)
        verify_http(checks, origin=True)
        verify_http(checks, origin=False)
        pending.unlink()
    except BaseException:
        if pending.is_symlink():
            replace_link(current, previous)
            pending.unlink()
        if current.resolve() != candidate:
            shutil.rmtree(release)
        raise
    # Only the versions created below this dedicated directory are eligible.
    for old in versions.iterdir():
        if (old not in (previous.parent, release) and not old.is_symlink() and old.is_dir()
                and re.fullmatch(r"build-\d{8}T\d{6}Z-[0-9a-f]{40}-[a-z0-9_]+", old.name)):
            try:
                shutil.rmtree(old)
            except OSError as error:
                print(f"Could not prune {old.name}: {error}", file=sys.stderr)
    print(f"Verified frontend release {sha} on origin and public site", flush=True)


if __name__ == "__main__":
    if len(sys.argv) != 3 or not re.fullmatch(r"[0-9a-f]{40}", sys.argv[2]) or os.geteuid() == 0:
        sys.exit("Run as the frontend release user: activate-frontend.py DIST COMMIT_SHA")
    os.umask(0o022)
    with (BASE / ".activation.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        publish(Path(sys.argv[1]).resolve(strict=True), sys.argv[2])
