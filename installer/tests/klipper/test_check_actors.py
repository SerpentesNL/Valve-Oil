"""scripts/check_actors.py: a background actor in Valve Oil's Klipper tree that acts on the printer says what it checks
first in a `# vo-actor:` comment, and one that only observes needs none."""
from __future__ import annotations

import textwrap
import unittest

from scripts.check_actors import check_cfg, check_python, scan

SCRATCH = "installer/klipper/extras/scratch_mover.py"

ACTING_TIMER = textwrap.dedent("""\
    class ScratchMover:
        def __init__(self, config):
            self.printer = config.get_printer()
            self.reactor = self.printer.get_reactor()
            self.gcode = self.printer.lookup_object("gcode")
            {comment}self.timer = self.reactor.register_timer(self._tick, self.reactor.NOW)

        def _tick(self, eventtime):
            self._nudge()
            return eventtime + 1.

        def _nudge(self):
            self.gcode.run_script("G1 X10 F600")
    """)


def acting_timer(comment: str = "") -> str:
    return ACTING_TIMER.format(comment=comment)


class PythonActors(unittest.TestCase):
    def test_timer_sending_g1_without_the_comment_fails_naming_the_module(self):
        failures = check_python(acting_timer(), SCRATCH)
        self.assertEqual(len(failures), 1)
        self.assertTrue(failures[0].startswith(SCRATCH + ":6: vo_scratch_mover timer"), failures[0])
        self.assertIn("_nudge() calls run_script()", failures[0])
        self.assertIn("add one saying what it checks before it acts, or make the callback not act", failures[0])

    def test_the_comment_on_the_line_above_passes(self):
        source = acting_timer("# vo-actor: idle only; skips while a print runs\n        ")
        self.assertEqual(check_python(source, SCRATCH), [])

    def test_the_comment_on_the_registration_line_passes(self):
        source = acting_timer().replace("self.reactor.NOW)", "self.reactor.NOW)  # vo-actor: idle only")
        self.assertEqual(check_python(source, SCRATCH), [])

    def test_an_empty_comment_doesnt_count(self):
        self.assertEqual(len(check_python(acting_timer("# vo-actor:\n        "), SCRATCH)), 1)

    def test_an_observer_only_timer_passes(self):
        source = textwrap.dedent("""\
            import logging

            class ScratchWatch:
                def __init__(self, config):
                    self.printer = config.get_printer()
                    self.reactor = self.printer.get_reactor()
                    self.reactor.register_timer(self._poll, self.reactor.NOW)

                def _poll(self, eventtime):
                    state = self.printer.lookup_object("print_stats").get_status(eventtime)["state"]
                    logging.info("state %s", state)
                    return eventtime + 1.
            """)
        self.assertEqual(check_python(source, "installer/klipper/extras/scratch_watch.py"), [])

    def test_a_motor_moved_through_a_helper_object_counts(self):
        source = textwrap.dedent("""\
            class Mover:
                def push(self, stepper):
                    stepper.set_trapq(self.trapq)

            class ScratchRoll:
                def __init__(self, config):
                    self.mover = Mover()
                    self.reactor = config.get_printer().get_reactor()
                    self.reactor.register_callback(lambda e: self.mover.push(None))
            """)
        failures = check_python(source, "installer/klipper/extras/scratch_roll.py")
        self.assertEqual(len(failures), 1)
        self.assertIn("push() calls set_trapq()", failures[0])

    def test_a_callback_it_cant_resolve_counts_as_acting(self):
        source = textwrap.dedent("""\
            class ScratchRelay:
                def __init__(self, config, handler):
                    config.get_printer().get_reactor().register_callback(handler)
            """)
        failures = check_python(source, "installer/klipper/extras/scratch_relay.py")
        self.assertEqual(len(failures), 1)
        self.assertIn("can't be resolved", failures[0])

    def test_a_command_handler_registered_at_ready_isnt_an_actor(self):
        source = textwrap.dedent("""\
            class ScratchCommand:
                def __init__(self, config):
                    self.printer = config.get_printer()
                    self.printer.register_event_handler("klippy:ready", self._ready)

                def _ready(self):
                    self.gcode = self.printer.lookup_object("gcode")
                    self.gcode.register_command("SCRATCH_HOME", self.cmd_SCRATCH_HOME)

                def cmd_SCRATCH_HOME(self, gcmd):
                    self.gcode.run_script_from_command("G28")
            """)
        self.assertEqual(check_python(source, "installer/klipper/extras/scratch_command.py"), [])


class DelayedGcode(unittest.TestCase):
    MACROS = "installer/klipper/macros/scratch.cfg"

    def test_a_delayed_gcode_that_homes_without_the_comment_fails(self):
        text = "[delayed_gcode _scratch_home]\ngcode:\n  RESPOND MSG=home\n  _SCRATCH_PARK\n\n" \
               "[gcode_macro _SCRATCH_PARK]\ngcode:\n  G28\n"
        failures = check_cfg({self.MACROS: text})
        self.assertEqual(len(failures), 1)
        self.assertTrue(failures[0].startswith(self.MACROS + ":1: [delayed_gcode _scratch_home]"), failures[0])
        self.assertIn("_SCRATCH_PARK -> G28", failures[0])

    def test_the_comment_inside_the_section_passes(self):
        text = "[delayed_gcode _scratch_home]\n# vo-actor: idle only\ngcode:\n  G28\n"
        self.assertEqual(check_cfg({self.MACROS: text}), [])

    def test_a_delayed_gcode_that_only_reports_passes(self):
        text = "[delayed_gcode _scratch_banner]\ninitial_duration: 1\ngcode:\n" \
               "  {action_respond_info(\"hello\")}\n  _SCRATCH_SAY\n\n" \
               "[gcode_macro _SCRATCH_SAY]\ngcode:\n  RESPOND MSG=hi\n  SET_GCODE_VARIABLE MACRO=x VARIABLE=y VALUE=1\n"
        self.assertEqual(check_cfg({self.MACROS: text}), [])


class Tree(unittest.TestCase):
    def test_the_tree_passes(self):
        self.assertEqual(scan(), [])


if __name__ == "__main__":
    unittest.main()
