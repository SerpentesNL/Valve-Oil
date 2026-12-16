"""The bed soak test (vo_bed_soak) run from the console between prints, through QIDI's homing, wipe, Z tilt, and bed
mesh stand-ins."""
from __future__ import annotations

import unittest

from installer.tests.gcode_flow import checks
from installer.tests.gcode_flow.printer import FIRMWARE, FlowPrinter
from installer.tests.gcode_flow.qidi import BoxSetup
from installer.tests.printer_geometry import TRAVEL

PRINTERS = (*FIRMWARE, "q2")


class BedSoakTests(checks.FlowTestCase):
    def test_a_bed_soak_meshes_until_the_bed_settles_and_turns_its_heaters_off(self):
        """It homes, wipes at the chute, levels, meshes cold and then hot until the bed stops moving, stays inside
        the printer's travel and around the chute, and ends with the heaters off and the mesh from before it."""
        for printer_id in PRINTERS:
            with self.subTest(printer=printer_id):
                printer = FlowPrinter(printer_id, box=BoxSetup())
                printer.idle()
                printer.operator("VO_BED_SOAK BED=60")
                soak = printer.lookup_object("vo_bed_soak")
                give_up = printer.reactor.monotonic() + 3600.
                while soak.state == "running":
                    self.assertLess(printer.reactor.monotonic(), give_up)
                    printer.reactor.advance(printer.reactor.monotonic() + 30.)
                checks.assert_no_errors(self, printer)
                self.assertEqual((soak.state, soak.reason), ("finished", "The bed stopped moving"))
                self.assertGreaterEqual(len(soak.meshes), 4)
                self.assertEqual({len(row) for mesh in soak.meshes for row in mesh["matrix"]}, {5})
                travel = TRAVEL[printer_id]
                for move in printer.toolhead.moves:
                    for index, axis in enumerate("XY"):
                        low, high = travel[axis]
                        self.assertTrue(low <= move.end[index] <= high, (axis, move.end, move.stack))
                checks.assert_rear_moves_around_the_chute(self, printer)
                self.assertEqual(printer.status("extruder")["target"], 0.)
                self.assertEqual(printer.status("heater_bed")["target"], 0.)
                self.assertIsNone(printer.lookup_object("bed_mesh").get_mesh())


if __name__ == "__main__":
    unittest.main()
