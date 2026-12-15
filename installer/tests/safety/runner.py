"""scripts/check_safety.py's parts, each a module here with `run(options) -> Report`:

- crash.py: power cuts and command failures through each lifecycle operation (rank 1);
- ordering.py: events injected into the print, Box, and calibration flows (rank 2);
- regressions.py: shipped bugs put back, each of which must fail its property;
- unreached.py: installer call sites that can change the printer and that no crash run reached;
- compat.py: earlier releases' updaters over this bundle.

A new part is a module with `run(options) -> Report` added to PARTS here and to scripts/check_safety.py's choices.
"""
from __future__ import annotations

import importlib
import sys

from installer.tests.safety.report import Options, Report

PARTS = ("crash", "ordering", "regressions", "unreached", "compat")


def run(*, parts=PARTS, deep: bool = False, printer: str | None = None, jobs: int | None = None,
        gate: bool = False) -> Report:
    options = Options(deep=deep, printer=printer, jobs=jobs, gate=gate)
    report = Report()
    for part in PARTS:
        if part not in parts:
            continue
        module = importlib.import_module(f"installer.tests.safety.{part}")
        if part == "unreached":
            # From this run's crash runs when they ran, else from the last crash run's record.
            result = module.run(options, reached=report.reached if "crash" in parts else None,
                                scenarios=report.scenarios if "crash" in parts else None)
        else:
            result = module.run(options)
        report.add(result)
        sys.stdout.flush()
    return report


def replay(case_id: str) -> Report:
    part = case_id.split("/", 1)[0]
    if part not in PARTS:
        raise SystemExit(f"{case_id}: a replay id starts with one of {', '.join(PARTS)}")
    module = importlib.import_module(f"installer.tests.safety.{part}")
    if not hasattr(module, "replay"):
        raise SystemExit(f"{part} has no replay")
    return module.replay(case_id)
