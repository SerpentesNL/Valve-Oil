"""The regressions part of the safety check (openspec/changes/add-safety-checks/design.md). Not written yet: it reports
that it didn't run, and fails nothing."""
from __future__ import annotations

from installer.tests.safety.report import Options, Report


def run(options: Options) -> Report:
    report = Report()
    report.lines.append("regressions: not written yet")
    return report
