#!/usr/bin/env python3
"""Sign a production deployment request, publish it, and wait for its receipt."""

import argparse
import json
import os
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path


FRONTEND = Path(__file__).resolve().parents[2]
REPOS = {"frontend": FRONTEND, "backend": FRONTEND.parent / "Verra-Voile-End"}
STATUS_BASE = "https://www.europewedding.cn/_verra-release"


def wait_for_receipt(url, expected, seconds):
    deadline = time.monotonic() + seconds
    previous = None
    while time.monotonic() < deadline:
        try:
            req = urllib.request.Request(url + "?t=" + str(int(time.time())),
                                         headers={"Cache-Control": "no-cache"})
            with urllib.request.urlopen(req, timeout=12) as response:
                record = json.loads(response.read(4096))
            if all(record.get(k) == v for k, v in expected.items()):
                status = record.get("status")
                if status != previous:
                    print(f"Deployment status: {status}", flush=True)
                    previous = status
                if status == "succeeded":
                    return 0
                if status in {"failed", "interrupted", "superseded", "rollback-blocked"}:
                    return 1
        except (OSError, ValueError, AttributeError):
            pass  # A pending request has no receipt until the first poll.
        time.sleep(5)
    print(f"Timed out waiting for confirmation. Check {url}", file=sys.stderr)
    return 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=REPOS)
    parser.add_argument("commit", nargs="?", default="HEAD")
    parser.add_argument("--no-wait", action="store_true")
    args = parser.parse_args()
    repo = REPOS[args.target]
    key = Path(os.getenv("VERRA_DEPLOY_SIGNING_KEY", "~/.ssh/verra-deploy-ed25519")).expanduser().resolve()
    if not key.is_file():
        parser.exit(1, f"Deployment signing key unavailable: {key}\n")
    if any(root.resolve() in key.parents for root in REPOS.values()):
        parser.exit(1, "Store the private deployment signing key outside the project checkouts.\n")

    git = ["git", "-C", str(repo)]
    sha = subprocess.check_output(git + ["rev-parse", "--verify", "--end-of-options",
                                         args.commit + "^{commit}"], text=True).strip()
    request = f"{time.time_ns() // 1_000_000}-{secrets.token_hex(12)}"
    tag = f"verra-deploy/v1/{args.target}/{request}"
    ref = "refs/tags/" + tag
    subprocess.run(git + ["-c", "gpg.format=ssh", "-c", "gpg.ssh.program=ssh-keygen",
                          "-c", "user.name=Verra Deployment", "-c", "user.email=deploy@europewedding.cn",
                          "tag", "--local-user", str(key), "-m", f"Deploy {args.target} {sha}", tag, sha], check=True)
    for attempt in range(3):
        if subprocess.run(git + ["push", "origin", f"{ref}:{ref}"]).returncode == 0:
            break
        if attempt == 2:
            parser.exit(1, f"Unable to confirm publication of {ref}. Retry this tag with git push origin {ref}.\n")
        time.sleep(2 ** attempt)
    url = f"{STATUS_BASE}/{args.target}-{request}.json"
    print(f"Submitted {args.target} {sha}\nReceipt: {url}", flush=True)
    if args.no_wait:
        return 0
    return wait_for_receipt(url, {"target": args.target, "sha": sha, "request": request}, 7200)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
