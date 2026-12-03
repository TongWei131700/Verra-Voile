#!/usr/bin/env python3
"""Exercise request.py and worker.py against local bare Git remotes."""

import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


SCRIPTS = Path(__file__).resolve().parents[1] / "scripts" / "release"
spec = importlib.util.spec_from_file_location("release_request", SCRIPTS / "request.py")
client = importlib.util.module_from_spec(spec)
spec.loader.exec_module(client)


def run(*args, cwd=None, env=None):
    return subprocess.run(args, check=True, cwd=cwd, env=env, capture_output=True, text=True).stdout.strip()


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.env = dict(os.environ, VERRA_DEPLOY_PROGRAMS=str(self.root),
                        VERRA_DEPLOY_SIGNERS=str(self.root / "signers"),
                        VERRA_DEPLOY_STATE=str(self.root / "state"))
        self.repos = {}
        for target in ("frontend", "backend"):
            remote = self.root / f"{target}.git"
            checkout = self.root / target
            run("git", "init", "-q", "--bare", remote)
            run("git", "clone", "-q", remote, checkout)
            run("git", "config", "user.name", "Test", cwd=checkout)
            run("git", "config", "user.email", "test@example.invalid", cwd=checkout)
            run("git", "-c", "commit.gpgsign=false", "commit", "--allow-empty", "-qm", "initial", cwd=checkout)
            self.env[f"VERRA_DEPLOY_{target.upper()}_REPO"] = str(remote)
            self.repos[target] = checkout
            runner = self.root / f"release-{target}"
            runner.write_text('#!/bin/sh\nset -eu\ntest "$(git -C "$1" rev-parse HEAD)" = "$2"\n'
                              'echo "$3" >> "$VERRA_DEPLOY_STATE/activated"\n')
            runner.chmod(0o755)
        self.key = self.root / "deploy-key"
        run("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", self.key)
        public_key = (self.root / "deploy-key.pub").read_text()
        (self.root / "signers").write_text('verra-deploy namespaces="git" ' + public_key)

    def request(self, target, revision="HEAD", key=None):
        with patch.object(client, "REPOS", self.repos), patch.object(
                sys, "argv", ["request.py", target, revision, "--no-wait"]), patch.dict(
                os.environ, VERRA_DEPLOY_SIGNING_KEY=str(key or self.key)):
            self.assertEqual(client.main(), 0)
        tag = run("git", "tag", "--list", f"verra-deploy/v1/{target}/*", cwd=self.repos[target]).splitlines()[-1]
        return self.root / "state" / "public" / (target + "-" + tag.split("/")[-1] + ".json")

    def poll(self):
        run(sys.executable, "-B", SCRIPTS / "worker.py", env=self.env)

    def test_signed_targets_replay_and_rollback(self):
        first = self.request("frontend")
        backend = self.request("backend")
        self.poll()
        for file in (first, backend):
            self.assertEqual(json.loads(file.read_text())["status"], "succeeded")
        self.poll()
        activations = self.root / "state" / "activated"
        self.assertEqual(len(activations.read_text().splitlines()), 2)
        run("git", "-c", "commit.gpgsign=false", "commit", "--allow-empty", "-qm", "second", cwd=self.repos["frontend"])
        forward = self.request("frontend")
        self.poll()
        self.assertEqual(json.loads(forward.read_text())["status"], "succeeded")
        rollback = self.request("frontend", "HEAD^")
        self.poll()
        self.assertEqual(json.loads(rollback.read_text())["status"], "rollback-blocked")
        self.assertEqual(len(activations.read_text().splitlines()), 3)

    def test_unknown_key_and_failed_runner(self):
        other = self.root / "other-key"
        run("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", other)
        bad = self.request("frontend", key=other)
        self.poll()
        self.assertFalse(bad.exists())
        runner = self.root / "release-backend"
        runner.write_text("#!/bin/sh\nexit 1\n")
        valid = self.request("backend")
        self.poll()
        self.assertEqual(json.loads(valid.read_text())["status"], "failed")
        self.assertFalse((self.root / "state" / "activated").exists())


if __name__ == "__main__":
    unittest.main()
