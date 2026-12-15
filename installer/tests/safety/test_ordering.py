"""The ordering check (installer/tests/safety/ordering/): it finds a background actor that moves the toolhead while a
probe runs and names its source line, it offers events at every point of a flow, and a counterexample it prints
replays alone by its id."""
from __future__ import annotations

import inspect
import io
import logging
import unittest
from contextlib import redirect_stdout

from installer.tests.safety.ordering import cli, explore, flows, observe

PRINTER = "max4"


def scratch_mover(printer):
    """A Valve Oil-style timer, armed far ahead, that moves X on the toolhead when it fires, without the G-code
    lock."""
    def vo_scratch_move(eventtime):
        printer.toolhead.manual_move([60., None, None], 100.)
        return printer.reactor.NEVER
    vo_scratch_move.ordering_actor = "vo_scratch"
    printer.reactor.register_timer(vo_scratch_move, printer.reactor.monotonic() + 100000.)
    return vo_scratch_move


def _homed(printer):
    printer.idle(at=(150., 150., 10.))
    scratch_mover(printer)


SCRATCH_START = flows.StartState("scratch", flows.START_STATES["no_box"].box, prepare=_homed)
SCRATCH_FLOW = flows.Flow("scratch probe", lambda run: [flows.command("BED_MESH_CALIBRATE")], ("scratch",))


class OrderingCheckTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        logging.disable(logging.CRITICAL)

    @classmethod
    def tearDownClass(cls):
        logging.disable(logging.NOTSET)

    def explore(self, flow, start):
        explorer = explore.Explorer(jobs=4)
        self.addCleanup(explorer.close)
        explorer.operator_commands[PRINTER] = []
        explorer.run_flow(PRINTER, flow, start)
        explorer._reap(0)
        return explorer

    def test_a_timer_that_moves_x_during_a_probe_fails_one_mover_with_its_source_line(self):
        flows.START_STATES[SCRATCH_START.name] = SCRATCH_START
        flows.FLOWS[SCRATCH_FLOW.name] = SCRATCH_FLOW
        self.addCleanup(flows.START_STATES.pop, SCRATCH_START.name)
        self.addCleanup(flows.FLOWS.pop, SCRATCH_FLOW.name)
        explorer = self.explore(SCRATCH_FLOW, SCRATCH_START)
        failures = [(result, violation) for result in explorer.results if result.status == "fail"
                    for violation in result.violations if violation["property"] == "S2.1"]
        self.assertTrue(failures, [r.__dict__ for r in explorer.results if r.status != "pass"][:3])
        result, violation = failures[0]
        self.assertEqual(violation["message"], "vo_scratch (no command) moved the toolhead while flow ran "
                                               "BED_MESH_CALIBRATE")
        line = inspect.getsourcelines(scratch_mover)[1] + 3
        self.assertEqual(result.source, "installer/tests/safety/test_ordering.py:%d" % (line,))
        text = cli.format_failure(result, violation)
        for part in ("S2.1 One mover:", "printer: max4; flow: scratch probe; start state: scratch", "injected:",
                     "broke at:", "replay: python3 scripts/check_safety.py --replay '%s'" % (result.replay,),
                     "Fix the code so the property holds."):
            self.assertIn(part, text)

        # The same case replays alone by its id.
        out = io.StringIO()
        with redirect_stdout(out):
            code = cli.run(["--replay", result.replay])
        self.assertEqual(code, 1)
        self.assertIn("%s: fail" % (result.replay,), out.getvalue())
        self.assertIn("vo_scratch (no command) moved the toolhead while", out.getvalue())

    def test_every_max_4_flow_has_points_with_events(self):
        """Each flow that runs on the Max 4 reaches points, and each point offers events to inject."""
        for flow in flows.FLOWS.values():
            if flow.deep_only or PRINTER not in flow.printers:
                continue
            start = flows.START_STATES[flow.starts[0]]
            with self.subTest(flow=flow.name):
                counted = {"points": 0, "events": 0}

                class Counting(explore.Explorer):
                    def at_point(self, run, point):
                        counted["points"] += 1
                        counted["events"] += len(explore.event_sources.events_at(self, run, point))

                explorer = Counting(jobs=1)
                explorer.operator_commands[PRINTER] = ["M104"]
                run = explore.Run(PRINTER, flow, start, explorer)
                run.drive()
                self.assertGreater(counted["points"], 0)
                self.assertGreaterEqual(counted["events"], counted["points"])
                self.assertFalse(run.checker.found, [v.message for v in run.checker.found])

    def test_background_actor_names(self):
        self.assertTrue(observe.is_background("vo_box_rfid"))
        self.assertTrue(observe.is_background("qidi:Vendor.heating_handler"))
        self.assertFalse(observe.is_background(observe.FLOW))
        self.assertFalse(observe.is_background(observe.PRINT))
        self.assertFalse(observe.is_background(observe.OPERATOR + "PAUSE"))


if __name__ == "__main__":
    unittest.main()
