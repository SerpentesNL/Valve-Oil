"""The test host's commands (installer/tests/host/commands.py). Every host test runs the printer's path through them,
so a stand-in that does less than the printer's command would let a test pass that fails on the printer."""
from __future__ import annotations

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from installer.runtime import sudo
from installer.tests.helpers import temp_path
from installer.tests.host.commands import HostCommands, UnmodelledCommand


class HostCommandsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.root = temp_path("host-commands-")
        self.host = HostCommands(self.root)
        (self.root / "etc").mkdir()

    def sudo(self, *command: str) -> subprocess.CompletedProcess:
        return sudo.run_sudo(list(command), run=self.host, password="", stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE)

    def staged(self, text: str) -> str:
        handle = tempfile.NamedTemporaryFile("w", delete=False, dir=temp_path("host-commands-staged-"))
        with handle:
            handle.write(text)
        return handle.name

    def test_paths_map_into_the_root_except_the_roots_own_and_staged_files(self):
        staged = self.staged("new\n")
        self.assertEqual(self.host.path("/etc/x"), self.root / "etc/x")
        self.assertEqual(self.host.path(str(self.root / "etc/x")), self.root / "etc/x")
        self.assertEqual(self.host.path(staged), Path(staged))
        with self.assertRaises(UnmodelledCommand):
            self.host.path("etc/x")

    def test_install_replace_and_flush_as_the_printer_does_and_each_is_recorded_in_order(self):
        source = self.staged("unit\n")
        self.assertEqual(self.sudo("install", "-D", "-m", "0640", "-o", "root", "-g", "root", source,
                                   "/etc/systemd/system/x.service.vo-new").returncode, 0)
        self.assertEqual(self.sudo("sync", "/etc/systemd/system/x.service.vo-new").returncode, 0)
        self.assertEqual(self.sudo("mv", "-fT", "/etc/systemd/system/x.service.vo-new",
                                   "/etc/systemd/system/x.service").returncode, 0)
        self.assertEqual(self.sudo("sync", "/etc/systemd/system").returncode, 0)
        target = self.root / "etc/systemd/system/x.service"
        self.assertEqual(target.read_text(), "unit\n")
        self.assertEqual(target.stat().st_mode & 0o777, 0o640)
        events = self.host.recorder.events
        self.assertEqual([event.kind for event in events],
                         ["mkdir", "mkdir", "write", "chmod", "chown", "flush", "rename", "flush"])
        self.assertEqual([event.seq for event in events], list(range(len(events))))
        chown = events[4]
        self.assertEqual((chown.detail["owner"], chown.detail["group"], chown.detail["applied"]), ("root", "root", False))
        self.assertEqual(self.host.recorder.owners[self.root / "etc/systemd/system/x.service.vo-new"], ("root", "root"))
        self.assertEqual(events[6].paths, (self.root / "etc/systemd/system/x.service.vo-new", target))
        self.assertEqual(self.host.recorder.printer_path(target), "/etc/systemd/system/x.service")
        # The call site is the line that ran the command, outside sudo.py.
        self.assertTrue(all(event.site.startswith("installer/tests/host/test_host_commands.py:") for event in events))
        self.assertEqual([entry.argv[0] for entry in self.host.recorder.commands], ["install", "sync", "mv", "sync"])
        self.assertTrue(all(entry.sudo for entry in self.host.recorder.commands))

    def test_links_copies_and_removals(self):
        (self.root / "usr/sbin").mkdir(parents=True)
        (self.root / "sbin").mkdir()
        (self.root / "sbin/tool").write_text("tool\n")
        self.assertEqual(self.sudo("cp", "-a", "-n", "--", "/sbin/tool", "/usr/sbin/tool").returncode, 0)
        self.assertEqual(self.sudo("mv", "-T", "/sbin", "/sbin.old").returncode, 0)
        self.assertEqual(self.sudo("ln", "-s", "-T", "usr/sbin", "/.sbin.new").returncode, 0)
        self.assertEqual(self.sudo("mv", "-T", "/.sbin.new", "/sbin").returncode, 0)
        self.assertEqual(os.readlink(self.root / "sbin"), "usr/sbin")
        self.assertEqual((self.root / "sbin/tool").read_text(), "tool\n")
        self.assertEqual(self.sudo("ln", "-sfn", "/run/x", "/etc/x").returncode, 0)
        self.assertEqual(self.sudo("ln", "-sfn", "/run/y", "/etc/x").returncode, 0)
        self.assertEqual(os.readlink(self.root / "etc/x"), "/run/y")
        self.assertEqual(self.sudo("rm", "-rf", "--", "/sbin.old").returncode, 0)
        self.assertFalse((self.root / "sbin.old").exists())
        self.assertEqual(self.sudo("rm", "/etc/missing").returncode, 1)
        self.assertEqual(self.sudo("rm", "-f", "/etc/missing").returncode, 0)
        removed = [(event.kind, event.detail.get("type")) for event in self.host.recorder.changes("remove")]
        self.assertEqual(removed, [("remove", "file"), ("remove", "dir")])

    def test_dd_writes_in_place_and_flushes_with_conv_fsync(self):
        device = self.root / "dev/block"
        device.parent.mkdir()
        device.write_bytes(bytes(2048))
        chunk = self.staged("x" * 512)
        self.assertEqual(self.sudo("dd", f"if={chunk}", "of=/dev/block", "bs=512", "seek=2", "count=1",
                                   "conv=notrunc,fsync", "status=none").returncode, 0)
        self.assertEqual(device.read_bytes(), bytes(1024) + b"x" * 512 + bytes(512))
        write, flush = self.host.recorder.events
        self.assertEqual((write.kind, write.detail["offset"], write.detail["length"]), ("write", 1024, 512))
        self.assertEqual((flush.kind, flush.paths), ("flush", (device,)))
        read = sudo.run_sudo(["cat", "/dev/block"], run=self.host, password="", text=False, stdout=subprocess.PIPE)
        self.assertEqual(read.stdout, device.read_bytes())

    def test_services_and_the_system_are_recorded(self):
        self.assertEqual(self.sudo("systemctl", "disable", "--now", "bluetooth").returncode, 0)
        self.assertEqual(self.host(["systemctl", "is-enabled", "bluetooth"], text=True).stdout, "disabled\n")
        self.assertEqual(self.sudo("rmmod", "tun").returncode, 0)
        kinds = [(event.kind, event.detail.get("verb") or event.detail.get("action")) for event in self.host.recorder.events]
        self.assertEqual(kinds, [("service", "disable"), ("system", "rmmod")])

    def test_a_command_or_flag_without_a_stand_in_fails_the_test(self):
        for command in (["reboot"], ["rm", "-i", "/etc/x"], ["dd", "if=/a", "of=/b", "conv=sync"],
                        ["systemctl", "isolate", "rescue.target"], ["chmod", "u+x", "/etc/x"]):
            with self.subTest(command=command), self.assertRaises(UnmodelledCommand):
                self.sudo(*command)
        # Not an Exception, so the installer's own handlers can't hide it.
        self.assertFalse(issubclass(UnmodelledCommand, Exception))


if __name__ == "__main__":
    unittest.main()
