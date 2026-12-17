"""Quiet hours (vo_quiet_hours, from quiet_hours.py), on every printer: between two hours of the printer's clock a print
runs at a share of its speed and acceleration, the exhaust fan runs no faster than a limit, the lights stay off
except during a print with timelapse on, and the beeper stays silent. Each is put back when they end (issue #782)."""
from __future__ import annotations

import unittest

from installer.tests.gcode_flow import checks
from installer.tests.gcode_flow.printer import FIRMWARE, FlowPrinter
from installer.tests.gcode_flow.qidi import BoxSetup

PRINTERS = (*FIRMWARE, "q2")
QUIET = {"vo_quiet_hours": 1, "vo_quiet_hours_start": 22, "vo_quiet_hours_end": 8, "vo_quiet_hours_speed": 50,
         "vo_quiet_hours_exhaust": 40}
# A second for quiet hours to see the print running.
SETTLE = "G4 P1500\nM400"


def quiet_printer(printer_id, hour, **variables):
    printer = FlowPrinter(printer_id, box=BoxSetup(), variables={**QUIET, **variables})
    printer.lookup_object("vo_quiet_hours").local_hour = lambda: hour
    printer.reactor.advance(printer.reactor.monotonic() + 1.)
    return printer


def set_hour(printer, hour):
    printer.lookup_object("vo_quiet_hours").local_hour = lambda: hour
    printer.reactor.advance(printer.reactor.monotonic() + 1.5)


class QuietHoursPrintTests(checks.FlowTestCase):
    def test_a_print_inside_quiet_hours_runs_at_the_share_of_its_speed_and_acceleration(self):
        """The issue's reporter lowered the speed by hand every night and the slicer's own acceleration commands
        undid any change to acceleration. Inside quiet hours, a move along X or Y runs at the chosen share of the
        speed the file asks for, and every acceleration the file asks for is held to the same share. A retract keeps
        its speed, since a slow one strings, and so does a Box load. M220's factor stays the operator's own. Once the
        print ends, the acceleration it last asked for is back."""
        for printer_id in PRINTERS:
            with self.subTest(printer=printer_id):
                printer = quiet_printer(printer_id, 23)
                accel_cap = printer.toolhead.max_accel_cap
                printer.start_print("\n".join((SETTLE, "M204 S4000", "G1 X160 Y150 F6000", "G1 E-0.8 F2400",
                                               "SET_VELOCITY_LIMIT ACCEL=3000", "G1 X170 Y160 E0.5 F6000",
                                               "M204 S2000", "")))
                checks.assert_no_errors(self, printer)
                xy = [move for move in printer.toolhead.moves if move.xy_moved]
                retract = [move for move in printer.toolhead.moves if not move.xy_moved and move.extrude < 0]
                self.assertEqual([move.speed for move in xy], [50., 50.])
                self.assertEqual([move.speed for move in retract], [40.])
                self.assertEqual(printer.status("gcode_move")["speed_factor"], 1.)
                # The print has ended, so the last acceleration it asked for is back.
                printer.reactor.advance(printer.reactor.monotonic() + 1.5)
                self.assertEqual(printer.toolhead.max_accel, min(2000., accel_cap))
                self.assertFalse(printer.status("vo_quiet_hours")["slowing"])

    def test_acceleration_the_print_asks_for_is_held_to_the_share_while_it_runs(self):
        """The slicer sends M204 or SET_VELOCITY_LIMIT ACCEL for each feature; each one would put the full
        acceleration back if it weren't held."""
        printer = quiet_printer("plus5", 23)
        accels = []
        printer.lookup_object("gcode").register_command(
            "_RECORD_ACCEL", lambda gcmd: accels.append(printer.toolhead.max_accel))
        printer.start_print("\n".join((SETTLE, "M204 S4000", "_RECORD_ACCEL", "SET_VELOCITY_LIMIT ACCEL=3000",
                                       "_RECORD_ACCEL", "M204 P3000 T2500", "_RECORD_ACCEL", "M204", "_RECORD_ACCEL",
                                       "")))
        checks.assert_no_errors(self, printer)
        self.assertEqual(accels, [2000., 1500., 1250., 1250.])

    def test_outside_quiet_hours_or_with_them_off_a_print_runs_as_asked(self):
        """Quiet hours change nothing outside their window, and nothing at all while they're off."""
        for hour, variables in ((12, {}), (23, {"vo_quiet_hours": 0}), (23, {"vo_quiet_hours_start": 8})):
            with self.subTest(hour=hour, variables=variables):
                printer = quiet_printer("max4", hour, **variables)
                printer.start_print("\n".join((SETTLE, "M204 S4000", "G1 X160 Y150 F6000", "")))
                self.assertEqual([move.speed for move in printer.toolhead.moves if move.xy_moved], [100.])
                self.assertEqual(printer.toolhead.max_accel, min(4000., printer.toolhead.max_accel_cap))
                self.assertFalse(printer.status("vo_quiet_hours")["active"])

    def test_a_print_running_as_quiet_hours_end_goes_back_to_full_speed(self):
        """The reporter's prints run for days. The morning's moves run at the speed and acceleration the print asks
        for again, without anyone changing anything, as they would had quiet hours never been on."""
        results = []
        for quiet in (1, 0):
            printer = quiet_printer("smart5", 7, vo_quiet_hours=quiet)
            printer.start_print("\n".join((SETTLE, "M204 S4000", "G1 X160 Y150 F6000", "PAUSE", "")))
            self.assertEqual(printer.status("print_stats")["state"], "paused")
            set_hour(printer, 8)
            printer.toolhead.moves.clear()
            printer.command("RESUME")
            printer.command("G1 X170 Y150 F6000")
            self.assertFalse(printer.status("vo_quiet_hours")["active"])
            results.append((printer.toolhead.max_accel, printer.toolhead.moves[-1].speed))
        self.assertEqual(results[0], results[1])
        self.assertEqual(results[0][1], 100.)


class QuietHoursExhaustTests(checks.FlowTestCase):
    def test_the_exhaust_fan_runs_no_faster_than_the_limit_and_comes_back_after(self):
        """The issue's reporter found the fans too loud at night. The exhaust fan is held to the limit, whether the
        print file or the operator asks for more, and runs at the last speed asked for once quiet hours end."""
        for printer_id in PRINTERS:
            with self.subTest(printer=printer_id):
                printer = quiet_printer(printer_id, 12)
                fan = printer.lookup_object("fan_generic chamber_circulation_fan")
                printer.command("M106 P3 S255")
                self.assertEqual(fan.speed, 1.)
                set_hour(printer, 23)
                self.assertAlmostEqual(fan.speed, .4)
                printer.command("M106 P3 S204")
                self.assertAlmostEqual(fan.speed, .4)
                printer.command("M106 P3 S51")
                self.assertAlmostEqual(fan.speed, .2)
                printer.command("M106 P3 S230")
                set_hour(printer, 8)
                self.assertAlmostEqual(fan.speed, 230 / 255., places=3)
                checks.assert_no_errors(self, printer)

    def test_an_exhaust_fan_turned_off_during_quiet_hours_stays_off(self):
        """The chamber exhaust guard turns the fan off when the chamber falls behind, and a print's end turns it off.
        Quiet hours ending mustn't turn it back on."""
        printer = quiet_printer("max4", 12)
        fan = printer.lookup_object("fan_generic chamber_circulation_fan")
        printer.command("M106 P3 S255")
        set_hour(printer, 23)
        printer.command("SET_FAN_SPEED FAN=chamber_circulation_fan SPEED=0")
        set_hour(printer, 8)
        self.assertEqual(fan.speed, 0.)


class QuietHoursLightAndSoundTests(checks.FlowTestCase):
    def caselight(self, printer):
        return printer.status("output_pin caselight")["value"]

    def test_the_lights_go_off_and_come_back_as_they_were(self):
        """The lights stay off through quiet hours, and those that were on come back on when they end."""
        for printer_id in PRINTERS:
            with self.subTest(printer=printer_id):
                printer = quiet_printer(printer_id, 12)
                rgb = printer.lookup_object("neopixel RGB", None) is not None
                printer.command("SET_PIN PIN=caselight VALUE=1")
                set_hour(printer, 23)
                self.assertEqual(self.caselight(printer), 0.)
                if rgb:
                    self.assertEqual(printer.status("gcode_macro VO_LIGHT_EFFECT")["effect"], "off")
                set_hour(printer, 8)
                self.assertEqual(self.caselight(printer), 1.)
                if rgb:
                    self.assertEqual(printer.status("gcode_macro VO_LIGHT_EFFECT")["effect"], "status")
                checks.assert_no_errors(self, printer)

    def test_a_light_that_was_off_stays_off_and_the_setting_can_leave_them(self):
        printer = quiet_printer("plus5", 12)
        printer.command("SET_PIN PIN=caselight VALUE=0")
        set_hour(printer, 23)
        set_hour(printer, 8)
        self.assertEqual(self.caselight(printer), 0.)

        printer = quiet_printer("plus5", 12, vo_quiet_hours_lights=0)
        printer.command("SET_PIN PIN=caselight VALUE=1")
        set_hour(printer, 23)
        self.assertEqual(self.caselight(printer), 1.)

    def test_a_print_with_timelapse_on_keeps_its_lights(self):
        """Timelapse frames taken in the dark show nothing, so a print with timelapse on keeps the lights it had,
        and they go off again once it ends."""
        printer = quiet_printer("max4", 12)
        printer.command("SET_PIN PIN=caselight VALUE=1")
        set_hour(printer, 23)
        self.assertEqual(self.caselight(printer), 0.)
        printer.command("SET_GCODE_VARIABLE MACRO=TIMELAPSE_TAKE_FRAME VARIABLE=enable VALUE=True")
        lit = []
        printer.lookup_object("gcode").register_command(
            "_RECORD_LIGHT", lambda gcmd: lit.append(self.caselight(printer)))
        printer.start_print("\n".join((SETTLE, "_RECORD_LIGHT", "")))
        checks.assert_no_errors(self, printer)
        self.assertEqual(lit, [1.])
        printer.reactor.advance(printer.reactor.monotonic() + 1.5)
        self.assertEqual(self.caselight(printer), 0.)

    def test_the_beeper_stays_silent(self):
        """A song in a print file, a pause's beeps, and the load alert all play through the beeper; none sounds
        inside quiet hours with the beeper silenced, and the print keeps going."""
        for printer_id in PRINTERS:
            with self.subTest(printer=printer_id):
                printer = quiet_printer(printer_id, 23)
                pin = printer.lookup_object("pwm_cycle_time beeper")
                printer.start_print("\n".join((SETTLE, "M300 S1174 P401", "G1 X160 F6000", "")))
                checks.assert_no_errors(self, printer)
                self.assertEqual(printer.status("print_stats")["state"], "complete")
                self.assertFalse([change for change in pin.changes if change[1]])

        printer = quiet_printer("max4", 23, vo_quiet_hours_beeper=0)
        pin = printer.lookup_object("pwm_cycle_time beeper")
        printer.start_print("\n".join((SETTLE, "M300 S1174 P401", "")))
        printer.reactor.advance(printer.toolhead.print_time + 1.)
        self.assertTrue([change for change in pin.changes if change[1]])


if __name__ == "__main__":
    unittest.main()
