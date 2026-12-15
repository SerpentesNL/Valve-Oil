"""A song in a print file, played with M300 on the beeper Valve Oil sets up to play notes, on every printer."""
from __future__ import annotations

import unittest

from installer.tests.gcode_flow import checks
from installer.tests.gcode_flow.printer import FIRMWARE, FlowPrinter
from installer.tests.gcode_flow.qidi import BoxSetup

# The opening of the song a QIDI owner ends prints with, and a rest.
SONG = ("M300 S1174 P401", "M300 S1174 P401", "M300 S466 P267", "M300 S1396 P133", "M300 S0 P200",
        "M300 S1174 P401")
SONG_LENGTH = 1.803


class BeeperSongTests(checks.FlowTestCase):
    def test_a_song_in_a_print_plays_its_notes_and_the_print_carries_on_after_it(self):
        """Owners end prints with M300 songs. QIDI's M300 beeped every note at the buzzer's one pitch, and
        Valve Oil's plays each note's pitch. It must keep the print's time, with the move after the song
        waiting for it, end with the beeper off, and never stop the print."""
        for printer_id in (*FIRMWARE, "q2"):
            with self.subTest(printer=printer_id):
                printer = FlowPrinter(printer_id, box=BoxSetup())
                pin = printer.lookup_object("pwm_cycle_time beeper")
                self.assertIsNone(printer.lookup_object("output_pin beeper", None))
                printer.start_print("\n".join(("G1 X160 F6000", *SONG, "G1 X150 F6000", "")))
                checks.assert_no_errors(self, printer)
                self.assertEqual(printer.status("print_stats")["state"], "complete")
                # The last note's stop goes out just before it's due.
                printer.reactor.advance(printer.toolhead.print_time + 1.)
                pitches = [round(1. / cycle) if value else 0 for _, value, cycle in pin.changes]
                self.assertEqual(pitches, [1174, 0, 1174, 466, 1396, 0, 1174, 0])
                times = [print_time for print_time, _, _ in pin.changes]
                self.assertTrue(all(b - a >= .1 - 1e-9 for a, b in zip(times, times[1:])))
                self.assertEqual(pin.value, 0.)
                first_move, last_move = printer.toolhead.moves[0], printer.toolhead.moves[-1]
                self.assertGreaterEqual(last_move.print_time - last_move.duration,
                                        first_move.print_time + SONG_LENGTH - 1e-6)


if __name__ == "__main__":
    unittest.main()
