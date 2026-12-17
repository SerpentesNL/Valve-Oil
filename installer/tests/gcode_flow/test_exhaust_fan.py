"""The exhaust fan (M106 P3) while the chamber heats, on every printer with a chamber heater and an exhaust fan."""
from __future__ import annotations

import unittest

from installer.tests.gcode_flow import checks
from installer.tests.gcode_flow.printer import FIRMWARE, FlowPrinter
from installer.tests.gcode_flow.qidi import BoxSetup

QUARTER = 64 / 255.


class ExhaustFanTests(checks.FlowTestCase):
    def test_after_the_guard_stops_the_exhaust_only_a_person_turns_it_back_on(self):
        """Issue #467: once the exhaust guard turned the fan off, every later M106 P3 was refused for the rest of the
        print, so the exhaust couldn't be turned on from Valve Oil UI, the console, or the touchscreen either. The
        print file's own requests, from the filament profile's air filtration, stay skipped; a request from anywhere
        else applies."""
        tested = []
        for printer_id in FIRMWARE:
            printer = FlowPrinter(printer_id, box=BoxSetup())
            fan = printer.lookup_object("fan_generic chamber_circulation_fan", None)
            if fan is None or printer.lookup_object("heater_generic chamber", None) is None:
                continue
            tested.append(printer_id)
            with self.subTest(printer=printer_id):
                guard = printer.lookup_object("vo_chamber_exhaust_guard")
                printer.command("SET_HEATER_TEMPERATURE HEATER=chamber TARGET=60")
                printer.start_print("M106 P3 S64\nPAUSE\nM106 P3 S64\nG1 X120 Y100 F3000\nPAUSE\n")
                self.assertEqual(printer.status("print_stats")["state"], "paused")
                self.assertAlmostEqual(fan.speed, QUARTER)

                # As the guard leaves the print when the chamber falls behind.
                printer.command("SET_FAN_SPEED FAN=chamber_circulation_fan SPEED=0")
                guard.stopped = True

                printer.command("RESUME")
                self.assertEqual(printer.status("print_stats")["state"], "paused")
                self.assertEqual(fan.speed, 0.)

                printer.command("M106 P3 S64")
                self.assertAlmostEqual(fan.speed, QUARTER)
                checks.assert_no_errors(self, printer)
        self.assertTrue(tested)

    def test_the_end_cooldown_turns_the_exhaust_off_once_the_print_has_ended(self):
        """The print end's exhaust cooldown turns the fan off 180 seconds after it starts, which is after the rest of
        the end G-code, even when its timer comes due while a console command holds the G-code lock. Klipper renders
        a delayed_gcode's template when its timer fires, before it waits for the lock, so the fan-off reads the
        printer as it was then."""
        tested = []
        for printer_id in FIRMWARE:
            printer = FlowPrinter(printer_id, box=BoxSetup())
            fan = printer.lookup_object("fan_generic chamber_circulation_fan", None)
            if fan is None:
                continue
            tested.append(printer_id)
            with self.subTest(printer=printer_id):
                cooldown = []
                macro = printer.lookup_object("gcode_macro VO_END_FAN_COOLDOWN")
                printer.gcode.register_command("VO_END_FAN_COOLDOWN", None)
                printer.gcode.register_command(
                    "VO_END_FAN_COOLDOWN", lambda gcmd: (cooldown.append(printer.reactor.monotonic()),
                                                         macro.cmd(gcmd)))
                # Orca's end G-code with the filament's air filtration on at completion.
                printer.start_print("G1 X150 Y150 E0.5 F3000\n"
                                    "SET_PRINT_MAIN_STATUS MAIN_STATUS=print_end\nG0 Z10 F600\nOPTIMIZED_MOVE_TO_TRASH\n"
                                    "OPTIMIZED_END_PRINT_FILAMENT_PREP T=0\n"
                                    "OPTIMIZED_END_NOZZLE_COOLDOWN_START EXHAUST_SPEED=128\nG1 Z100 F600\n"
                                    "OPTIMIZED_END_STAGED_NOZZLE_WIPE\nPRINT_END\n", nozzle=300.)
                self.assertEqual(printer.status("print_stats")["state"], "complete")
                self.assertLess(printer.reactor.monotonic(), cooldown[0] + 170.)
                self.assertAlmostEqual(fan.speed, 128 / 255.)

                printer.reactor.advance(cooldown[0] + 170.)
                printer.command("G4 P20000")
                self.assertEqual(fan.speed, 0.)
                checks.assert_no_errors(self, printer)
        self.assertTrue(tested)


if __name__ == "__main__":
    unittest.main()
