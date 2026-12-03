#!/usr/bin/env python3
"""Consume signed production release tags. Run periodically as verra-deploy."""

import fcntl
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path


STATE = Path(os.environ.get("VERRA_DEPLOY_STATE", "/var/lib/verra-deploy"))
PRIVATE = STATE / "worker"
PUBLIC = STATE / "public"
SIGNERS = os.environ.get("VERRA_DEPLOY_SIGNERS", "/etc/verra-deploy/allowed_signers")
PROGRAMS = Path(os.environ.get("VERRA_DEPLOY_PROGRAMS", "/usr/local/libexec/verra-deploy"))
REPOS = {
    "backend": os.environ.get("VERRA_DEPLOY_BACKEND_REPO", "https://github.com/TongWei131700/Verra-Voile-End.git"),
    "frontend": os.environ.get("VERRA_DEPLOY_FRONTEND_REPO", "https://github.com/TongWei131700/Verra-Voile.git"),
}
REQUEST = re.compile(r"[0-9]{13}-[0-9a-f]{24}")
OBJECT = re.compile(r"(?:[0-9a-f]{40}|[0-9a-f]{64})")
MAX_AGE_MS = 24 * 3600 * 1000


def git(*args, cwd=None, timeout=120, output=False):
    command = ["git", "-c", "core.hooksPath=/dev/null", "-c", "gc.auto=0",
               "-c", "http.lowSpeedLimit=256", "-c", "http.lowSpeedTime=60", *map(str, args)]
    result = subprocess.run(command, cwd=cwd, check=True, timeout=timeout,
                            stdout=subprocess.PIPE if output else None)
    return result.stdout.decode("utf-8") if output else None


def write_json(path, record):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as stream:
        json.dump(record, stream)
        stream.write("\n")
        stream.flush()
        os.fsync(stream.fileno())
        if path.parent == PUBLIC:
            os.fchmod(stream.fileno(), 0o644)
        temporary = stream.name
    os.replace(temporary, path)


def receipt_path(target, request):
    return PUBLIC / f"{target}-{request}.json"


def persist(state_path, state, status):
    state["status"] = status
    state["updated"] = int(time.time())
    write_json(state_path, state)
    public = {k: state[k] for k in ("target", "sha", "request", "status", "updated")}
    write_json(receipt_path(state["target"], state["request"]), public)


def authenticate(mirror, oid, tag, target):
    if git("cat-file", "-t", oid, cwd=mirror, output=True).strip() != "tag":
        raise ValueError("Expected an annotated tag")
    if int(git("cat-file", "-s", oid, cwd=mirror, output=True)) > 8192:
        raise ValueError("Request tag is too large")
    content = git("cat-file", "tag", oid, cwd=mirror, output=True)
    headers, body = content.split("\n\n", 1)
    header = headers.splitlines()
    if len(header) != 4 or not header[0].startswith("object ") or header[1] != "type commit" or header[2] != "tag " + tag:
        raise ValueError("Release tag does not match its ref or object type")
    sha = header[0][7:]
    if not OBJECT.fullmatch(sha) or not body.startswith(f"Deploy {target} {sha}\n-----BEGIN SSH SIGNATURE-----\n"):
        raise ValueError("Release tag has an invalid target, commit, or signature format")
    git("-c", "gpg.ssh.program=ssh-keygen", "-c", f"gpg.ssh.allowedSignersFile={SIGNERS}", "verify-tag", oid, cwd=mirror)
    if git("cat-file", "-t", sha, cwd=mirror, output=True).strip() != "commit":
        raise ValueError("Signed object is not a commit")
    return sha


def activate(target, mirror, sha, request):
    with tempfile.TemporaryDirectory(prefix=target + "-", dir=PRIVATE) as temporary:
        checkout = Path(temporary) / "source"
        git("worktree", "add", "--quiet", "--detach", checkout, sha, cwd=mirror, timeout=900)
        try:
            subprocess.run([PROGRAMS / ("release-" + target), checkout, sha, request], check=True)
        finally:
            git("worktree", "remove", "--force", checkout, cwd=mirror, timeout=300)


def process(target, url, mirror, ref, advertised_oid, request, state, state_path):
    if not mirror.exists():
        git("init", "--quiet", "--bare", mirror)
    git("fetch", "--quiet", "--no-tags", url, ref, cwd=mirror, timeout=1800)
    fetched = git("rev-parse", "--verify", "FETCH_HEAD", cwd=mirror, output=True).strip()
    if fetched != advertised_oid:
        raise ValueError("Release ref changed during fetch")
    sha = authenticate(mirror, fetched, ref[len("refs/tags/"):], target)
    latest = state.get("request", "")
    if request <= latest:
        write_json(receipt_path(target, request), {"target": target, "sha": sha, "request": request,
                   "updated": int(time.time()), "status": "superseded"})
        return
    previous = state.get("last_good")
    state.update(target=target, sha=sha, request=request)
    if previous:
        try:
            git("merge-base", "--is-ancestor", previous, sha, cwd=mirror)
        except subprocess.CalledProcessError as error:
            if error.returncode != 1:
                raise
            persist(state_path, state, "rollback-blocked")
            return
    persist(state_path, state, "running")
    try:
        activate(target, mirror, sha, request)
        git("update-ref", "refs/verra/last-success", sha, cwd=mirror)
    except (OSError, subprocess.SubprocessError):
        persist(state_path, state, "failed")
        raise
    state["last_good"] = sha
    persist(state_path, state, "succeeded")


def poll(target, url):
    mirror = PRIVATE / (target + ".git")
    state_path = PRIVATE / (target + ".json")
    state = json.loads(state_path.read_text()) if state_path.exists() else {}
    if state and (state["status"] == "running" or not receipt_path(target, state["request"]).exists()):
        status = "interrupted" if state["status"] == "running" else state["status"]
        persist(state_path, state, status)
    prefix = f"refs/tags/verra-deploy/v1/{target}/"
    listing = git("ls-remote", "--refs", url, prefix + "*", timeout=90, output=True)
    now = int(time.time() * 1000)
    for line in sorted(listing.splitlines(), key=lambda row: row.split("\t")[-1]):
        advertised_oid, ref = line.split("\t", 1)
        if not ref.startswith(prefix) or not OBJECT.fullmatch(advertised_oid):
            continue
        request = ref[len(prefix):]
        if not REQUEST.fullmatch(request) or receipt_path(target, request).exists():
            continue
        age = now - int(request.split("-", 1)[0])
        if not -300_000 <= age <= MAX_AGE_MS:
            continue
        try:
            process(target, url, mirror, ref, advertised_oid, request, state, state_path)
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            print(f"{target} {request}: {error}", file=sys.stderr, flush=True)


def main():
    os.environ["GIT_TERMINAL_PROMPT"] = "0"
    PRIVATE.mkdir(parents=True, mode=0o700, exist_ok=True)
    PUBLIC.mkdir(mode=0o755, exist_ok=True)
    with (PRIVATE / "lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        for target, url in REPOS.items():
            try:
                poll(target, url)
            except (OSError, ValueError, subprocess.SubprocessError) as error:
                print(f"{target}: {error}", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
