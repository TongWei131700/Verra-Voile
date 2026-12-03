import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


module = Path(__file__).resolve().parents[1] / "scripts/release/activate-frontend.py"
spec = importlib.util.spec_from_file_location("frontend_release", module)
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


class FrontendReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        self.base = root / "automation"
        self.base.mkdir()
        self.old = root / "legacy"
        (self.old / "assets").mkdir(parents=True)
        (self.old / "assets/legacy.js").write_text("legacy")
        self.current = self.base / "current"
        self.current.symlink_to(self.old)
        self.dist = root / "dist"
        (self.dist / "assets").mkdir(parents=True)
        (self.dist / "assets/app.js").write_text("new")
        (self.dist / "assets/app.css").write_text(".app{}")
        (self.dist / "index.html").write_text(
            '<script src="/assets/app.js"></script><link href="/assets/app.css">')
        routes = ["/", *release.SECTIONS]
        (self.dist / "ssg-manifest.json").write_text(json.dumps({"routes": routes, "total": len(routes)}))
        for route in release.SECTIONS:
            (self.dist / (route[1:] + ".html")).write_text(route)
        self.sha = "a" * 40
        self.enter_patch("BASE", self.base)

    def enter_patch(self, name, value):
        patcher = patch.object(release, name, value)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_public_failure_rolls_back(self):
        def check(checks, origin):
            self.assertNotEqual(self.current.resolve(), self.old)
            self.assertEqual(checks["/assets/app.js"], b"new")
            self.assertEqual((self.current / "assets/legacy.js").read_text(), "legacy")
            if not origin:
                raise RuntimeError("unexpected public response")

        self.enter_patch("verify_http", check)
        with self.assertRaisesRegex(RuntimeError, "unexpected public response"):
            release.publish(self.dist, self.sha)
        self.assertEqual(self.current.resolve(), self.old)
        self.assertFalse((self.base / ".previous-unverified").is_symlink())

    def test_retain_two_managed_versions_and_original(self):
        self.enter_patch("verify_http", lambda checks, origin: None)
        for index in range(3):
            release.publish(self.dist, str(index) * 40)
        self.assertEqual(len(list((self.base / "versions").iterdir())), 2)
        self.assertFalse((self.current / "assets/legacy.js").exists())
        self.assertTrue((self.old / "assets/legacy.js").is_file())

    def test_incomplete_manifest_preserves_current(self):
        (self.dist / "destinations.html").unlink()
        with self.assertRaisesRegex(ValueError, "Missing SSG output"):
            release.publish(self.dist, self.sha)
        self.assertEqual(self.current.resolve(), self.old)


if __name__ == "__main__":
    unittest.main()
