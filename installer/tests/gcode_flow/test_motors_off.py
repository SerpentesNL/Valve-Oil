"""vo_motors_off as the printer runs it, on Klipper's idle timeout: motors off after the saved minutes with nothing
running, and never with a print in progress, where M84 would drop the toolhead's position over the part."""
from __future__ import annotations

import unittest

from installer.tests.gcode_flow import checks, slicer
from installer.tests.gcode_flow.printer import FIRMWARE, FlowPrinter
from installer.tests.gcode_flow.qidi import BoxSetup

PRINT_TEMPERATURE = 220.
MINUTE = 60.


class MotorsOffTests(checks.FlowTestCase):
    def test_motors_go_off_five_minutes_after_a_print(self):
        for printer_id in FIRMWARE:
            with self.subTest(printer=printer_id):
                printer = FlowPrinter(printer_id, box=BoxSetup())
                printer.start_print("G1 X160 Y150 E0.5 F3000\nG1 X150 Y150 E0.5 F3000")
                self.assertEqual(printer.status("print_stats")["state"], "complete")
                printer.reactor.advance(printer.reactor.monotonic() + 4 * MINUTE)
                self.assertEqual(printer.status("toolhead")["homed_axes"], "xyz")
                printer.reactor.advance(printer.reactor.monotonic() + 2 * MINUTE)
                checks.assert_no_errors(self, printer)
                self.assertEqual(printer.status("toolhead")["homed_axes"], "")
                self.assertIn("M84", [command.name for command in printer.trace])

    def test_a_paused_print_keeps_its_motors(self):
        for printer_id in FIRMWARE:
            with self.subTest(printer=printer_id):
                printer = FlowPrinter(printer_id, box=BoxSetup())
                printer.start_print(slicer.print_with_pause("orca", printer_id).text, nozzle=PRINT_TEMPERATURE)
                self.assertTrue(printer.status("pause_resume")["is_paused"])
                printer.reactor.advance(printer.reactor.monotonic() + 30 * MINUTE)
                self.assertEqual(printer.status("toolhead")["homed_axes"], "xyz")
                self.assertNotIn("M84", [command.name for command in printer.trace])


if __name__ == "__main__":
    unittest.main()
