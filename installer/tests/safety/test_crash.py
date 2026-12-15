"""The crash runner's pieces, the unreached scan, and the counterexamples the first crash runs found, each cut where it
was found (installer/tests/safety/crash.py)."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from installer.tests.host.commands import Recorder
from installer.tests.safety import crash
from installer.tests.safety.crash import Case, Step


def _step(seq: int, kind: str, stack: tuple[str, ...]) -> Step:
    return Step(seq, kind, (), stack[0], stack)


class CaseIdTests(unittest.TestCase):
    def test_every_kind_of_case_parses_back_from_its_id(self):
        for case in (Case("uncut", "install-max4-stock"), Case("cut", "install-max4-stock", 22),
                     Case("fail", "install-max4-stock", 281), Case("recovery-cut", "install-max4-stock", 811, 4)):
            self.assertEqual(Case.parse(case.id), case)
        with self.assertRaises(ValueError):
            Case.parse("crash/install-max4-stock/cut-")


class CutChoiceTests(unittest.TestCase):
    def test_pr_depth_cuts_the_first_and_last_change_of_each_stack_and_after_the_last(self):
        loop, other = ("a.py:1 in f", "b.py:9 in g"), ("a.py:5 in h",)
        steps = [_step(0, "write", loop), _step(1, "flush", loop), _step(2, "write", loop), _step(3, "flush", loop),
                 _step(4, "write", loop), _step(5, "rename", other), _step(6, "write", loop)]
        self.assertEqual(crash.pr_cuts(steps), [0, 1, 3, 5, 6, 7])

    def test_pr_depth_fails_the_first_and_last_of_each_command_from_each_stack(self):
        stack = ("a.py:1 in f",)
        commands = [Step(index, "command", (argv,), stack[0], stack)
                    for index, argv in enumerate(("sync /a", "sync /b", "mv /a /b", "sync /c"))]
        self.assertEqual(crash.pr_failures(commands), [0, 2, 3])


class FailingCommandsTests(unittest.TestCase):
    def test_only_the_chosen_command_fails(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            host = crash.FailingCommands(root, fail_at=1, recorder=Recorder(root))
            self.assertEqual(host(["mkdir", "-p", str(root / "a")]).returncode, 0)
            self.assertNotEqual(host(["mkdir", "-p", str(root / "b")]).returncode, 0)
            self.assertEqual(host(["mkdir", "-p", str(root / "c")]).returncode, 0)
            self.assertEqual(host.failed, f"mkdir -p {root / 'b'}")
            self.assertEqual(sorted(path.name for path in root.iterdir() if path.name in "abc"), ["a", "c"])


if __name__ == "__main__":
    unittest.main()
