"""Earlier releases' updaters over this bundle: installer/tests/lifecycle/test_installer_compatibility.py, run as the
safety check's `compat` part."""
from __future__ import annotations

import io
import unittest

from installer.tests.safety.report import Options, Report

MODULE = "installer.tests.lifecycle.test_installer_compatibility"


def run(options: Options) -> Report:
    report = Report()
    suite = unittest.defaultTestLoader.loadTestsFromName(MODULE)
    stream = io.StringIO()
    result = unittest.TextTestRunner(stream=stream, verbosity=1).run(suite)
    report.lines.append(f"compat: {result.testsRun} tests of {MODULE}")
    if not result.wasSuccessful():
        report.failures.append(f"compat: {MODULE} failed\n{stream.getvalue()}")
    return report
