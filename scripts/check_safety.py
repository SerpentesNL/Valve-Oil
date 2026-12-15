#!/usr/bin/env python3
"""The safety check (openspec/contracts/safety/README.md): crash points, orderings, regressions, unreached call sites,
and earlier releases' updaters over this bundle.

    python3 scripts/check_safety.py                      every part, at PR depth
    python3 scripts/check_safety.py --deep               the deep run (safety-deep.yml, started by hand)
    python3 scripts/check_safety.py --printer max4       one printer's scenarios
    python3 scripts/check_safety.py --only crash         one part: crash, ordering, regressions, unreached, compat
    python3 scripts/check_safety.py --replay <id>        one case, shown in full
    python3 scripts/check_safety.py --deep --shard 2/3   the second of three shares, for one CI job

installer/tests/safety/runner.py runs each part. Exits 1 on any failure.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT))
TEST_VENV = REPO_ROOT / "build/test-venv"
REQUIREMENTS = REPO_ROOT / "installer/tests/requirements.txt"

PARTS = ("crash", "ordering", "regressions", "unreached", "compat")


def ensure_requirements(argv: list[str]) -> None:
    """Run under a Python with installer/tests/requirements.txt, as scripts/run_installer_core_tests.py does: this
    one, or build/test-venv, made on first use."""
    try:
        import greenlet  # noqa: F401
        import jinja2  # noqa: F401
        return
    except ImportError:
        pass
    python = TEST_VENV / "bin/python"
    if Path(sys.prefix).resolve() == TEST_VENV.resolve():
        raise SystemExit(f"{TEST_VENV} lacks {REQUIREMENTS.relative_to(REPO_ROOT)}; remove it and run again")
    if not python.exists():
        print(f"Setting up {TEST_VENV.relative_to(REPO_ROOT)} for the safety check", file=sys.stderr)
        subprocess.run([sys.executable, "-m", "venv", str(TEST_VENV)], check=True)
    if subprocess.run([str(python), "-c", "import greenlet, jinja2"], capture_output=True).returncode:
        subprocess.run([str(python), "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
                        "-r", str(REQUIREMENTS)], check=True)
    os.execv(str(python), [str(python), str(Path(__file__).resolve()), *argv])


def _shard(text: str) -> tuple[int, int]:
    try:
        index, count = (int(part) for part in text.split("/"))
    except ValueError:
        raise argparse.ArgumentTypeError(f"{text!r} isn't K/N") from None
    if not 1 <= index <= count:
        raise argparse.ArgumentTypeError(f"{text!r}: K must be from 1 to N")
    return index, count


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    ensure_requirements(argv)
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--deep", action="store_true", help="every cut point and command failure")
    parser.add_argument("--printer", help="run only this printer's scenarios (max4, plus5, smart5, q2)")
    parser.add_argument("--only", choices=PARTS, action="append", help="run only this part (repeatable)")
    parser.add_argument("--replay", metavar="ID", help="run one case by the id a failure printed")
    parser.add_argument("--jobs", type=int, default=None, help="children at once (default: one per core)")
    parser.add_argument("--shard", type=_shard, metavar="K/N",
                        help="run the K-th of N shares of the crash cuts and failures and the deep ordering flows (the "
                             "other parts run in shard 1)")
    parser.add_argument("--gate", action="store_true",
                        help="fail on unreached call sites even before every scenario is in (unreached.yaml gate)")
    args = parser.parse_args(argv)

    from installer.tests.safety import runner

    started = time.monotonic()
    if args.replay:
        report = runner.replay(args.replay)
    else:
        report = runner.run(parts=args.only or PARTS, deep=args.deep, printer=args.printer, jobs=args.jobs,
                            gate=args.gate, shard=args.shard)
    for line in report.lines:
        print(line)
    for warning in report.warnings:
        print(f"warning: {warning}")
    for failure in report.failures:
        print()
        print(failure)
    print()
    if report.failures:
        print(f"safety: {len(report.failures)} failure(s) in {time.monotonic() - started:.0f} s")
        return 1
    print(f"safety: passed in {time.monotonic() - started:.0f} s")
    return 0


if __name__ == "__main__":
    os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")
    sys.exit(main())
