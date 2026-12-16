"""scripts/check_safety.py's parts:

- crash (crash.py): power cuts and command failures through each lifecycle operation (rank 1);
- ordering (the ordering package): events injected into the print, Box, and calibration flows (rank 2);
- regressions (crash_regressions.py for rank 1, ordering/regressions.py for rank 2): shipped bugs put back, each of
  which must fail its property;
- unreached (unreached.py): installer call sites that can change the printer and that no crash run reached;
- compat (compat.py): earlier releases' updaters over this bundle.

crash, unreached, and compat are modules with `run(options) -> Report`. The ordering package has its own command
line, which prints as it goes and returns an exit status, so `_ordering` runs it with the options turned into its
arguments. With `shard`, crash runs its share of each scenario's cuts and command failures and the deep ordering check its
share of the flow runs, and the other parts run only in the first shard. A new part is added to PARTS here and to scripts/check_safety.py's choices.
"""
from __future__ import annotations

import importlib
import sys

from installer.tests.safety.report import Options, Report

PARTS = ("crash", "ordering", "regressions", "unreached", "compat")
# The parts whose replay ids start with the part's name; any other replay id is the ordering check's.
REPLAYED_BY_PREFIX = ("crash",)


def _ordering(name: str, argv: list[str]) -> Report:
    from installer.tests.safety import ordering

    report = Report()
    sys.stdout.flush()
    status = ordering.run(argv)
    sys.stdout.flush()
    report.lines.append(f"{name}: {'passed' if status == 0 else 'failed'} (its output is above)")
    if status:
        report.failures.append(f"{name}: failed; its counterexamples are printed above")
    return report


def _ordering_argv(options: Options) -> list[str]:
    argv = ["--deep"] if options.deep else []
    if options.printer:
        argv += ["--printer", options.printer]
    if options.jobs:
        argv += ["--jobs", str(options.jobs)]
    if options.shard and options.deep:
        argv += ["--shard", "%d/%d" % options.shard]
    return argv


def _sharded(part: str, options: Options) -> bool:
    """Whether a part splits into shards; the others run whole in the first shard. The ordering check splits only
    deep: at PR depth an event is tried once per context across every flow of a printer, so its flows don't split."""
    return part == "crash" or (part == "ordering" and options.deep)


def run(*, parts=PARTS, deep: bool = False, printer: str | None = None, jobs: int | None = None,
        gate: bool = False, shard: tuple[int, int] | None = None) -> Report:
    options = Options(deep=deep, printer=printer, jobs=jobs, gate=gate, shard=shard)
    report = Report()
    for part in PARTS:
        if part not in parts:
            continue
        if shard and shard[0] != 1 and not _sharded(part, options):
            continue
        if part == "ordering":
            result = _ordering(part, _ordering_argv(options))
        elif part == "regressions":
            result = importlib.import_module("installer.tests.safety.crash_regressions").run(options)
            result.add(_ordering(part, ["--regressions"]))
        elif part == "unreached":
            # From this run's crash runs when they ran, else from the last crash run's record.
            module = importlib.import_module("installer.tests.safety.unreached")
            result = module.run(options, reached=report.reached if "crash" in parts else None,
                                scenarios=report.scenarios if "crash" in parts else None)
        else:
            result = importlib.import_module(f"installer.tests.safety.{part}").run(options)
        report.add(result)
        sys.stdout.flush()
    return report


def replay(case_id: str) -> Report:
    part = case_id.split("/", 1)[0]
    if part in REPLAYED_BY_PREFIX:
        return importlib.import_module(f"installer.tests.safety.{part}").replay(case_id)
    return _ordering("ordering replay", ["--replay", case_id])
