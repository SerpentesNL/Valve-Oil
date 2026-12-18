"""The TMC2240 X/Y drivers of the Plus 5 and the Q2 (and the Q2C, which runs the Q2's profile) switch at 400 V/us.
QIDI's printer.cfg leaves `driver_SLOPE_CONTROL` commented out in both drivers' sections, so Klipper's default 0
(100 V/us) applies on stock. Valve Oil's printer profile adds the line, which Klipper merges into QIDI's sections."""
from __future__ import annotations

import re

from installer.tests.gcode_flow import checks
from installer.tests.gcode_flow.printer import FlowPrinter
from installer.tests.gcode_flow.qidi import BoxSetup
from installer.tests.helpers import REPO_ROOT

STOCK = {"plus5": "qidi-plus5-defaults", "q2": "qidi-q2-defaults", "q2c": "qidi-q2c-defaults"}


class XYDriverSlopeTests(checks.FlowTestCase):
    def test_the_xy_drivers_run_with_slope_control_2(self):
        for printer_id in ("plus5", "q2"):
            with self.subTest(printer=printer_id):
                config = FlowPrinter(printer_id, box=BoxSetup()).config
                for axis in "xy":
                    section = config.getsection(f"tmc2240 stepper_{axis}")
                    self.assertEqual(section.getint("driver_SLOPE_CONTROL"), 2)

    def test_qidis_printer_cfg_leaves_the_slope_commented_out(self):
        for printer_id, defaults in STOCK.items():
            for path in sorted((REPO_ROOT / "installer/stock" / defaults / "firmwares").glob("*/config/printer.cfg")):
                with self.subTest(printer=printer_id, firmware=path.parts[-3]):
                    text = path.read_text(encoding="utf-8")
                    self.assertEqual(len(re.findall(r"^#driver_SLOPE_CONTROL:2$", text, re.M)), 2)
                    self.assertNotRegex(text, r"(?mi)^driver_slope_control")
