"""The crash-point check rests on the recorder seeing every change a run makes and on the power-loss rule losing what
the printer's ext4 root loses at a cut (installer/tests/safety/recorder.py). A change it misses is never cut before,
and a rule kinder than the disk passes a run that strands a printer."""
from __future__ import annotations

import os
import shutil
import tempfile
import unittest
from pathlib import Path

from installer.runtime import bundle_swap, fs_atomic
from installer.tests.host.commands import HostCommands
from installer.tests.safety.recorder import CrashRecorder, PowerCut


def _fsync_path(path: Path) -> None:
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


class RecorderTests(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="vo-recorder-"))
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        (self.root / "etc").mkdir()
        (self.root / "etc/old.cfg").write_text("old\n")
        (self.root / "etc/keep.cfg").write_text("keep\n")
        (self.root / "boot").write_bytes(b"A" * 16)

    def recorder(self, **kwargs) -> CrashRecorder:
        recorder = CrashRecorder(self.root, **kwargs)
        self.addCleanup(recorder.stop)
        return recorder

    def kinds(self, recorder) -> list[tuple[str, ...]]:
        return [(event.kind, *(recorder.printer_path(path) for path in event.paths)) for event in recorder.events]

    def test_python_changes_are_recorded_in_order_with_their_site(self):
        outside = Path(tempfile.mkdtemp(prefix="vo-recorder-outside-"))
        self.addCleanup(shutil.rmtree, outside, ignore_errors=True)
        with self.recorder() as recorder:
            (self.root / "etc/new.cfg").write_text("new\n")
            (self.root / "etc/old.cfg").read_text()
            os.replace(self.root / "etc/new.cfg", self.root / "etc/old.cfg")
            os.mkdir(self.root / "var")
            os.makedirs(self.root / "var", exist_ok=True)  # already there: no change
            os.symlink("old.cfg", self.root / "etc/link")
            os.link(self.root / "etc/keep.cfg", self.root / "etc/hard")
            os.chmod(self.root / "etc/keep.cfg", 0o600)
            os.truncate(self.root / "etc/keep.cfg", 0)
            os.utime(self.root / "etc/keep.cfg")
            os.remove(self.root / "etc/hard")
            os.rmdir(self.root / "var")
            (outside / "x").write_text("not the printer's\n")
            fd = os.open(self.root / "etc/old.cfg", os.O_RDONLY)
            os.fsync(fd)
            os.close(fd)
            os.sync()
        self.assertEqual(self.kinds(recorder), [
            ("write", "/etc/new.cfg"), ("rename", "/etc/new.cfg", "/etc/old.cfg"), ("mkdir", "/var"),
            ("symlink", "/etc/link"), ("link", "/etc/keep.cfg", "/etc/hard"), ("chmod", "/etc/keep.cfg"),
            ("write", "/etc/keep.cfg"), ("utime", "/etc/keep.cfg"), ("remove", "/etc/hard"), ("remove", "/var"),
            ("flush", "/etc/old.cfg"), ("flush",)])
        self.assertTrue(recorder.events[0].detail["created"])
        self.assertTrue(recorder.events[1].detail["replaced"])
        self.assertEqual(recorder.events[0].site.split(":")[0], "installer/tests/safety/test_recorder.py")
        # After stop, nothing is recorded.
        (self.root / "etc/after").write_text("x")
        self.assertEqual(len(recorder.events), 12)

    def test_installer_changes_carry_their_installer_stack(self):
        with self.recorder() as recorder:
            fs_atomic.atomic_write_text(self.root / "etc/old.cfg", "new\n")
        kinds = [event.kind for event in recorder.events]
        self.assertEqual(kinds, ["write", "flush", "chmod", "chown", "rename", "flush"])
        self.assertTrue(all(event.site.startswith("installer/runtime/fs_atomic.py:") for event in recorder.events))
        self.assertTrue(all(event.stack and event.stack[0] == event.site for event in recorder.events))

    def test_a_file_not_flushed_comes_back_empty(self):
        with self.recorder() as recorder:
            (self.root / "etc/old.cfg").write_text("rewritten\n")
            (self.root / "etc/new.cfg").write_text("new\n")
            _fsync_path(self.root / "etc")
            lost = recorder.power_cut()
        self.assertEqual((self.root / "etc/old.cfg").read_text(), "")
        self.assertEqual((self.root / "etc/new.cfg").read_text(), "")
        self.assertEqual((self.root / "etc/keep.cfg").read_text(), "keep\n")
        self.assertEqual(lost["empty"], ["/etc/new.cfg", "/etc/old.cfg"])

    def test_a_file_opened_for_appending_and_left_alone_keeps_its_data(self):
        with self.recorder() as recorder:
            with open(self.root / "etc/old.cfg", "a"):
                pass
            recorder.power_cut()
        self.assertEqual((self.root / "etc/old.cfg").read_text(), "old\n")

    def test_a_flushed_file_whose_folder_was_not_flushed_loses_its_new_name(self):
        with self.recorder() as recorder:
            with open(self.root / "etc/new.cfg", "w") as handle:
                handle.write("new\n")
                handle.flush()
                os.fsync(handle.fileno())
            recorder.power_cut()
        self.assertFalse((self.root / "etc/new.cfg").exists())

    def test_the_atomic_write_keeps_the_new_file_and_a_plain_replace_loses_it(self):
        with self.recorder() as recorder:
            fs_atomic.atomic_write_text(self.root / "etc/old.cfg", "atomic\n")
            temporary = self.root / "etc/.keep.tmp"
            temporary.write_text("replaced\n")
            os.replace(temporary, self.root / "etc/keep.cfg")
            recorder.power_cut()
        self.assertEqual((self.root / "etc/old.cfg").read_text(), "atomic\n")
        # The rename is undone with its folder unflushed, and the file it replaced comes back whole.
        self.assertEqual((self.root / "etc/keep.cfg").read_text(), "keep\n")
        self.assertFalse(temporary.exists())

    def test_removals_mkdirs_and_links_not_flushed_are_undone(self):
        with self.recorder() as recorder:
            os.remove(self.root / "etc/old.cfg")
            os.mkdir(self.root / "var")
            os.symlink("keep.cfg", self.root / "etc/link")
            os.link(self.root / "etc/keep.cfg", self.root / "etc/hard")
            shutil.rmtree(self.root / "etc")
            recorder.power_cut()
        self.assertEqual((self.root / "etc/old.cfg").read_text(), "old\n")
        self.assertEqual((self.root / "etc/keep.cfg").read_text(), "keep\n")
        self.assertFalse((self.root / "var").exists())
        self.assertFalse(os.path.lexists(self.root / "etc/link"))
        self.assertFalse((self.root / "etc/hard").exists())

    def test_a_folder_flush_keeps_its_changes(self):
        with self.recorder() as recorder:
            os.remove(self.root / "etc/old.cfg")
            os.symlink("keep.cfg", self.root / "etc/link")
            os.mkdir(self.root / "var")
            _fsync_path(self.root / "etc")
            _fsync_path(self.root)
            recorder.power_cut()
        self.assertFalse((self.root / "etc/old.cfg").exists())
        self.assertEqual(os.readlink(self.root / "etc/link"), "keep.cfg")
        self.assertTrue((self.root / "var").is_dir())

    def test_sync_flushes_everything(self):
        with self.recorder() as recorder:
            (self.root / "etc/new.cfg").write_text("new\n")
            os.rename(self.root / "etc/old.cfg", self.root / "etc/moved.cfg")
            os.sync()
            (self.root / "etc/later.cfg").write_text("later\n")
            recorder.power_cut()
        self.assertEqual((self.root / "etc/new.cfg").read_text(), "new\n")
        self.assertEqual((self.root / "etc/moved.cfg").read_text(), "old\n")
        self.assertFalse((self.root / "etc/old.cfg").exists())
        self.assertFalse((self.root / "etc/later.cfg").exists())

    def test_a_file_written_again_after_its_flush_comes_back_empty(self):
        with self.recorder() as recorder:
            fs_atomic.atomic_write_text(self.root / "etc/old.cfg", "atomic\n")
            with open(self.root / "etc/old.cfg", "a") as handle:
                handle.write("more\n")
            recorder.power_cut()
        self.assertEqual((self.root / "etc/old.cfg").read_text(), "")

    def test_the_exchange_is_one_rename_undone_or_kept_whole(self):
        for flushed in (False, True):
            with self.subTest(flushed=flushed):
                home = self.root / f"home-{flushed}"
                for name, release in (("valve-oil", "1"), (".valve-oil.new", "2")):
                    (home / name).mkdir(parents=True)
                    (home / name / "install.sh").write_text(release)
                with self.recorder() as recorder:
                    self.assertTrue(bundle_swap.exchange_paths(home / ".valve-oil.new", home / "valve-oil"))
                    if flushed:
                        _fsync_path(home)
                    recorder.power_cut()
                self.assertEqual([(event.kind, event.detail.get("exchange")) for event in recorder.events][:1],
                                 [("rename", True)])
                self.assertEqual((home / "valve-oil/install.sh").read_text(), "2" if flushed else "1")
                self.assertEqual((home / ".valve-oil.new/install.sh").read_text(), "1" if flushed else "2")

    def test_stand_in_changes_follow_the_same_rule(self):
        (self.root / "dev").mkdir()
        (self.root / "dev/mmcblk0p1").write_bytes(b"old-boot")
        image = Path(tempfile.mkdtemp(prefix="vo-recorder-image-")) / "boot.img"
        self.addCleanup(shutil.rmtree, image.parent, ignore_errors=True)
        image.write_bytes(b"NEW")
        source = self.root / "etc/keep.cfg"
        with self.recorder() as recorder:
            run = HostCommands(self.root, recorder=recorder)
            run(["sudo", "-S", "-p", "", "install", "-D", "-m", "644", str(source), "/usr/local/x.cfg"])
            run(["sudo", "-S", "-p", "", "mv", "/etc/old.cfg", "/etc/moved.cfg"])
            run(["sudo", "-S", "-p", "", "dd", f"if={image}", "of=/dev/mmcblk0p1", "conv=notrunc"])
            lost = recorder.power_cut()
        self.assertEqual([event.kind for event in recorder.events], ["mkdir", "mkdir", "write", "chmod", "rename", "write"])
        self.assertFalse((self.root / "usr").exists())  # created under unflushed folders
        self.assertEqual((self.root / "etc/old.cfg").read_text(), "old\n")
        self.assertEqual((self.root / "dev/mmcblk0p1").read_bytes(), b"old-boot")
        self.assertEqual(lost["partitions"], ["/dev/mmcblk0p1"])

        with self.recorder() as recorder:
            run = HostCommands(self.root, recorder=recorder)
            run(["sudo", "-S", "-p", "", "dd", f"if={image}", "of=/dev/mmcblk0p1", "conv=notrunc,fsync"])
            run(["sudo", "-S", "-p", "", "install", "-D", "-m", "644", str(source), "/usr/local/x.cfg"])
            run(["sync"])
            recorder.power_cut()
        self.assertEqual((self.root / "dev/mmcblk0p1").read_bytes(), b"NEW-boot")
        self.assertEqual((self.root / "usr/local/x.cfg").read_text(), "keep\n")

    def test_a_cut_stops_the_run_before_its_change(self):
        def run():
            (self.root / "etc/a").write_text("a")                       # 0
            HostCommands(self.root, recorder=recorder)(["mkdir", "-p", "/var/lib"])  # 1, 2
            os.rename(self.root / "etc/a", self.root / "etc/b")         # 3
            (self.root / "etc/c").write_text("c")                       # 4

        for cut_at in range(5):
            with self.subTest(cut_at=cut_at):
                for name in ("etc/a", "etc/b", "etc/c"):
                    (self.root / name).unlink(missing_ok=True)
                shutil.rmtree(self.root / "var", ignore_errors=True)
                cuts = []
                recorder = self.recorder(cut_at=cut_at, on_cut=lambda rec: cuts.append(rec.cut_lost))
                with self.assertRaises(PowerCut), recorder:
                    run()
                self.assertEqual(len(recorder.events), cut_at)
                self.assertEqual(len(cuts), 1)
                # What the cut lost was then as the rule leaves it: here, everything not flushed.
                for name in ("etc/a", "etc/b", "etc/c", "var", "var/lib"):
                    self.assertFalse((self.root / name).exists(), name)

    def test_one_run_copies_out_each_cut_as_a_run_cut_there_leaves_it(self):
        def run(recorder):
            (self.root / "etc/a").write_text("a")                       # 0
            HostCommands(self.root, recorder=recorder)(["mkdir", "-p", "/var/lib"])  # 1, 2
            os.rename(self.root / "etc/a", self.root / "etc/b")         # 3
            _fsync_path(self.root / "etc")                              # 4
            (self.root / "etc/c").write_text("c")                       # 5

        def reset():
            for name in ("etc/a", "etc/b", "etc/c"):
                (self.root / name).unlink(missing_ok=True)
            shutil.rmtree(self.root / "var", ignore_errors=True)

        def tree(root: Path) -> dict:
            found = {}
            for path in sorted(root.rglob("*")):
                relative = path.relative_to(root).as_posix()
                found[relative] = ("link", os.readlink(path)) if path.is_symlink() else (
                    ("dir",) if path.is_dir() else ("file", path.read_bytes()))
            return found

        expected = {}
        for cut_at in range(7):
            reset()
            recorder = self.recorder(cut_at=cut_at, on_cut=lambda rec: None)
            with self.assertRaises(PowerCut), recorder:
                run(recorder)
                recorder.finish()
            expected[cut_at] = (recorder.cut_lost, tree(self.root))
        reset()
        copies = Path(tempfile.mkdtemp(prefix="vo-recorder-copies-"))
        self.addCleanup(shutil.rmtree, copies, ignore_errors=True)
        got = {}

        def on_point(recorder, index):
            lost, digest = recorder.cut_copy(os.fspath(copies / str(index)))
            got[index] = (lost, tree(copies / str(index)), digest)

        recorder = self.recorder(points=range(7), on_point=on_point)
        with recorder:
            run(recorder)
        recorder.finish()
        self.assertEqual({index: value[:2] for index, value in got.items()}, expected)
        # The run itself went on to its end, every change in place.
        self.assertEqual(len(recorder.events), 6)
        self.assertEqual((self.root / "etc/b").read_text(), "a")
        self.assertEqual((self.root / "etc/c").read_text(), "c")
        # The same printer has the same digest, and another printer another one.
        digests = {index: value[2] for index, value in got.items()}
        for first in range(7):
            for second in range(7):
                self.assertEqual(digests[first] == digests[second], got[first][1] == got[second][1], (first, second))

    def test_one_recorder_runs_at_a_time(self):
        with self.recorder():
            with self.assertRaises(RuntimeError):
                CrashRecorder(self.root).start()


if __name__ == "__main__":
    unittest.main()
