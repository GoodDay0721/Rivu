"""Run with /usr/bin/python3 -I tests/linux.py. No desktop settings writes."""
import json
import os
from pathlib import Path
import select
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

os.environ["GSETTINGS_BACKEND"] = "memory"
from gi.repository import Gio, GLib

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "native/linux"))
import host
import install


class Adapter(unittest.TestCase):
    def setUp(self):
        self.s = Gio.Settings.new(host.SCHEMA)
        self.s["mode"] = "manual"
        self.s["ignore-hosts"] = []
        for name in ["http", "https", "socks", "ftp"]:
            child = self.s.get_child(name)
            child["host"] = host.LOCAL if name in ("http", "https") else ""
            child["port"] = 6268 if child["host"] else 0
        self.s.get_child("http")["use-authentication"] = False

    def test_fixtures(self):
        fixtures = json.loads((ROOT / "tests/fixtures/snapshots.json").read_text())
        packets = [x["raw"] for x in fixtures if x["raw"].get("adapter") == "gnome"]
        self.assertEqual(len(packets), 2)
        for raw in packets:
            for key in ("http", "https", "socks"):
                enabled = key != "socks" or raw["socks"]
                self.s.get_child(key)["port"] = raw["port"] if enabled else 0
                self.s.get_child(key)["host"] = host.LOCAL if enabled else ""
            self.s["ignore-hosts"] = raw["bypass"]
            self.assertEqual(host.snapshot(self.s), raw)

    def test_modes(self):
        self.s["mode"] = "auto"
        self.assertEqual(host.snapshot(self.s), host.unsupported("automatic"))
        self.s["mode"] = "none"
        self.assertEqual(host.snapshot(self.s), dict(v=1, kind="off"))
        self.assertEqual(host.snapshot(None), host.unsupported("read"))

    def test_topology(self):
        for name, key, value in [
            ("http", "use-authentication", True), ("ftp", "port", 1),
            ("ftp", "host", host.LOCAL), ("https", "host", "remote.example"),
            ("http", "port", 9999), ("https", "port", 7897),
            ("socks", "port", 6268), ("socks", "host", host.LOCAL)
        ]:
            child = self.s.get_child(name)
            old = child[key]
            child[key] = value
            self.assertEqual(host.snapshot(self.s), host.unsupported("topology"))
            child[key] = old

    def test_exceptions(self):
        good = ["ZJU.EDU.CN", "*.zju.edu.cn", "localhost", "localhost", "127.0.0.1", "::1"]
        self.s["ignore-hosts"] = good
        self.assertEqual(host.snapshot(self.s)["bypass"], good)
        self.s["ignore-hosts"] = ["a"] * 512
        self.assertEqual(len(host.snapshot(self.s)["bypass"]), 512)
        for bad in ["x" * 513, "a\nb", ".example.org", "10.*", "fe80::/10",
                    "10.1.2.3/8", "0.0.0.0/0", "a:80", "https://x", "a,b", "a b", ""]:
            self.s["ignore-hosts"] = good + [bad]
            self.assertEqual(host.snapshot(self.s), host.unsupported("exceptions"))
        self.s["ignore-hosts"] = ["a"] * 513
        self.assertEqual(host.snapshot(self.s), host.unsupported("exceptions"))

    def test_debounce_and_dedup(self):
        loop = GLib.MainLoop()
        http = self.s.get_child("http")
        https = self.s.get_child("https")
        def change():
            http["port"] = 7897
            https["port"] = 7897
        def repeat():
            http["port"] = 6268
            http["port"] = 7897
        fd, out = os.pipe()
        self.addCleanup(os.close, fd)
        self.addCleanup(os.close, out)
        with patch.object(host, "send") as send:
            GLib.timeout_add(10, change)
            GLib.timeout_add(350, repeat)
            GLib.timeout_add(700, loop.quit)
            host.run(loop, fd)
            self.assertEqual([x.args[0]["port"] for x in send.call_args_list], [6268, 7897])

    def test_stdio(self):
        cmd = ["/usr/bin/python3", "-I", host.__file__]
        for args in [[], [host.ORIGIN + "x"]]:
            result = subprocess.run(cmd + args, capture_output=True, timeout=5)
            self.assertEqual((result.returncode, result.stdout), (2, b""))
        with subprocess.Popen(cmd + [host.ORIGIN], stdin=-1, stdout=-1) as p:
            self.assertTrue(select.select([p.stdout], [], [], 4)[0])
            size, = struct.unpack("=I", p.stdout.read(4))
            self.assertLessEqual(size, 900000)
            self.assertEqual(json.loads(p.stdout.read(size)), dict(v=1, kind="off"))
            p.stdin.close()
            self.assertEqual(p.wait(3), 0)
            self.assertEqual(p.stdout.read(), b"")
        with subprocess.Popen(cmd + [host.ORIGIN], stdin=-1, stdout=-1) as p:
            p.stdout.close()
            self.assertEqual(p.wait(3), 0)


class Installer(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.folder = self.home / ".local/share/rivu-dev"
        self.reg = self.home / ".config/microsoft-edge/NativeMessagingHosts" / (install.NAME + ".json")

    def test_update_remove(self):
        install.setup(self.home, False)
        install.setup(self.home, False)
        self.assertEqual(json.loads(self.reg.read_text())["allowed_origins"], [host.ORIGIN])
        extra = self.folder / "unrelated"
        extra.touch()
        source = self.home / "upgrade"
        source.mkdir()
        for name in install.FILES:
            (source / name).write_bytes((self.folder / name).read_bytes() + b"\n")
        with patch.object(install, "__file__", str(source / "install.py")):
            install.setup(self.home, False)
        self.assertEqual((self.folder / "host.py").read_bytes(), (source / "host.py").read_bytes())
        install.setup(self.home, True)
        self.assertEqual(list(self.folder.iterdir()), [extra])
        self.assertFalse(self.reg.exists())

    def test_conflicts(self):
        self.reg.parent.mkdir(parents=True)
        self.reg.write_text("other")
        self.assertRaises(ValueError, install.setup, self.home, False)
        self.assertEqual(self.reg.read_text(), "other")
        self.reg.unlink()
        self.reg.symlink_to(self.home / "missing")
        self.assertRaises(ValueError, install.setup, self.home, False)
        self.reg.unlink()
        (self.home / ".local").symlink_to(self.home)
        self.assertRaises(ValueError, install.setup, self.home, False)
        (self.home / ".local").unlink()
        install.setup(self.home, False)
        (self.folder / "host.py").write_text("modified")
        for remove in [False, True]:
            self.assertRaises(ValueError, install.setup, self.home, remove)

    def test_rollback(self):
        def fail(path, data, old):
            if path == self.reg:
                raise OSError()
            original(path, data, old)
        original = install.write
        with patch.object(install, "write", fail):
            self.assertRaises(OSError, install.setup, self.home, False)
        self.assertFalse(self.folder.exists())


if __name__ == "__main__":
    unittest.main()
