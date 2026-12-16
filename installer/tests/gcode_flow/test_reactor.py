"""The flow harness's reactor runs timers in the order Klipper's reactor does, including the ones that come due while
another timer waits, which on the printer is the whole of a print: QIDI's print loop is one timer, and every
background actor runs while it waits on moves. Before the harness ran timers in greenlets, no other timer ran inside
one, so a flow test never saw an actor act during a print, and a timer that met the G-code lock ran again from its
start, doing what it had done before the lock twice.

Each script runs on Klipper's reactor (test_reactor_timers' list scan, the order Valve Oil's Klipper keeps) and on
hardware.Reactor, and the order of what the callbacks log must match. Times match to the hundredth of a second: the
harness's callbacks take no time, and Klipper's main loop wakes a little after each due time."""
from __future__ import annotations

import unittest

from installer.tests.gcode_flow import hardware
from installer.tests.klipper.test_reactor_timers import ListScanReactor, Loop

NOW, NEVER = 0., hardware.NEVER


def on_klipper(script, until):
    loop = Loop(ListScanReactor)
    log = []
    script(loop.reactor, lambda *entry: log.append(entry + (round(loop.reactor.monotonic(), 2),)))
    loop.run(until)
    return log


def on_harness(script, until):
    reactor = hardware.Reactor()
    log = []
    script(reactor, lambda *entry: log.append(entry + (round(reactor.monotonic(), 2),)))
    reactor.pause(until)
    reactor.close()
    return log


class ReactorOrderTests(unittest.TestCase):
    def assert_same(self, script, until=1010.):
        klipper = on_klipper(script, until)
        self.assertEqual(on_harness(script, until), klipper)
        return klipper

    def test_timers_due_together_run_in_registration_order(self):
        def script(r, log):
            timers = {}
            for name in "abcd":
                timers[name] = r.register_timer(lambda e, name=name: log(name) or NEVER)

            def kick(eventtime):
                for name in "dbca":
                    r.update_timer(timers[name], NOW)
                return NEVER
            r.register_timer(kick, 1000.5)
        self.assertEqual([entry[0] for entry in self.assert_same(script)], ["a", "b", "c", "d"])

    def test_a_pause_until_now_lets_every_due_timer_run_first(self):
        def script(r, log):
            def work(eventtime):
                log("first move")
                r.pause(r.NOW)
                log("after the yield")
                return NEVER
            r.register_timer(work, 1000.5)
            for number in range(1, 4):
                r.register_timer(lambda e, number=number: log("timer%d" % number) or NEVER, 1000.5)
        self.assertEqual([entry[0] for entry in self.assert_same(script)],
                         ["first move", "timer1", "timer2", "timer3", "after the yield"])

    def test_timers_changed_from_a_callback(self):
        def script(r, log):
            timers = {}

            def first(eventtime):
                log("first")
                if "new" in timers:
                    return NEVER
                r.update_timer(timers["later"], NOW)
                r.update_timer(timers["earlier"], NOW)
                r.update_timer(timers["moved"], 1008.)
                r.unregister_timer(timers["dropped"])
                timers["new"] = r.register_timer(lambda e: log("new") or NEVER, NOW)
                return eventtime

            def named(name):
                return lambda e: log(name) or NEVER
            timers["earlier"] = r.register_timer(named("earlier"))
            r.register_timer(first, 1000.5)
            for name in ("later", "moved", "dropped"):
                timers[name] = r.register_timer(named(name), 1000.5 if name != "later" else NEVER)
        self.assertEqual([entry[0] for entry in self.assert_same(script)][:5],
                         ["first", "later", "earlier", "first", "new"])

    def test_timers_due_during_a_wait_run_inside_it(self):
        """A print loop's M400: the heaters' and actors' timers run while it waits, and it carries on after."""
        def script(r, log):
            def waits(eventtime):
                log("waits")
                r.pause(eventtime + 3.)
                log("carries on")
                return NEVER

            def ticks(eventtime):
                log("tick")
                return eventtime + 1.
            r.register_timer(waits, 1000.5)
            r.register_timer(ticks, 1001.)
        log = self.assert_same(script, 1005.)
        self.assertEqual(log[:5], [("waits", 1000.5), ("tick", 1001.), ("tick", 1002.), ("tick", 1003.),
                                   ("carries on", 1003.5)])

    def test_a_waiting_timer_is_not_run_again(self):
        def script(r, log):
            timers = {}

            def waits(eventtime):
                log("waits")
                r.pause(eventtime + 2.)
                log("done")
                return NEVER

            def moves_it(eventtime):
                log("waketime", timers["waits"].waketime)
                r.update_timer(timers["waits"], eventtime + .5)
                return NEVER
            timers["waits"] = r.register_timer(waits, 1000.5)
            r.register_timer(moves_it, 1001.)
        log = self.assert_same(script)
        self.assertEqual([entry[0] for entry in log], ["waits", "waketime", "done"])
        self.assertEqual(log[1][1], NEVER)

    def test_a_timer_waits_for_the_lock_and_carries_on(self):
        def script(r, log):
            mutex = r.mutex()

            def command(eventtime):
                with mutex:
                    log("command")
                    r.pause(eventtime + 2.)
                    log("command done")
                return NEVER

            def actor(eventtime):
                log("actor")
                with mutex:
                    log("actor locked")
                return NEVER
            r.register_timer(command, 1000.5)
            r.register_timer(actor, 1001.)
        self.assertEqual([entry[0] for entry in self.assert_same(script)],
                         ["command", "actor", "command done", "actor locked"])

    def test_a_timer_that_lets_go_of_the_lock_and_takes_it_again_waits_its_turn(self):
        # QIDI's print loop does this when a line fails: the line's run_script() lets go of the lock, and the loop's
        # on_error run_script() takes it again. A waiter is handed the lock first, and the loop waits behind it.
        def script(r, log):
            mutex = r.mutex()

            def print_loop(eventtime):
                with mutex:
                    log("line")
                    r.pause(eventtime + 2.)
                with mutex:
                    log("on_error")
                return NEVER

            def actor(eventtime):
                with mutex:
                    log("actor locked")
                return NEVER
            r.register_timer(print_loop, 1000.5)
            r.register_timer(actor, 1001.)
        self.assertEqual([entry[0] for entry in self.assert_same(script)], ["line", "actor locked", "on_error"])


class ConsoleTests(unittest.TestCase):
    """The test's own code is the console: its commands wait as a paused command does."""

    def setUp(self):
        hardware.ERRORS.clear()
        self.reactor = hardware.Reactor()
        self.addCleanup(self.reactor.close)

    def test_an_actor_waits_for_a_console_command_and_acts_once(self):
        r, log = self.reactor, []
        mutex = r.mutex()

        def actor(eventtime):
            log.append("actor")
            with mutex:
                log.append("actor locked")
            return NEVER
        r.register_timer(actor, r.monotonic() + 1.)
        with mutex:
            log.append("command")
            r.advance(r.monotonic() + 3.)
            log.append("command done")
        r.end_command()
        r.advance(r.monotonic())
        self.assertEqual(log, ["command", "actor", "command done", "actor locked"])

    def test_the_console_waits_for_the_lock_an_actor_holds(self):
        r, log = self.reactor, []
        mutex = r.mutex()

        def actor(eventtime):
            with mutex:
                log.append("actor")
                r.pause(eventtime + 2.)
                log.append("actor done")
            return NEVER
        r.register_timer(actor, r.monotonic())
        r.advance(r.monotonic())
        with mutex:
            log.append("command")
        self.assertEqual(log, ["actor", "actor done", "command"])

    def test_a_command_that_takes_the_lock_it_holds_fails(self):
        mutex = self.reactor.mutex()
        with mutex, self.assertRaisesRegex(hardware.HarnessGap, "waits forever"):
            with mutex:
                pass
        hardware.GAPS.clear()

    def test_top_level_advance_lets_a_waiting_timer_finish(self):
        r, log = self.reactor, []

        def waits(eventtime):
            r.pause(eventtime + 30.)
            log.append(r.monotonic())
            return NEVER
        r.register_timer(waits, r.monotonic())
        start = r.monotonic()
        r.advance(start)
        self.assertEqual(log, [start + 30.])

    def test_an_exception_out_of_a_timer_is_recorded_and_the_rest_run(self):
        r, log, failed = self.reactor, [], []
        r.on_error = lambda timer, error: failed.append(str(error))

        def breaks(eventtime):
            raise KeyError("status")
        r.register_timer(breaks, r.monotonic())
        r.register_timer(lambda e: log.append("after") or NEVER, r.monotonic())
        r.advance(r.monotonic() + 1.)
        self.assertEqual(log, ["after"])
        self.assertEqual(failed, ["'status'"])
        self.assertEqual(len(hardware.ERRORS), 1)
        self.assertIn("breaks: KeyError: 'status'", hardware.ERRORS[0][0])

    def test_the_scheduler_sees_each_wait_and_command_end(self):
        r, points = self.reactor, []
        r.scheduler = lambda point: points.append((point.kind, point.timer is not None))

        def waits(eventtime):
            r.pause(eventtime + 1.)
            return NEVER
        r.register_timer(waits, r.monotonic())
        r.advance(r.monotonic())
        r.end_command()
        self.assertEqual(points, [("wait", False), ("wait", True), ("wait", False), ("command", False)])


if __name__ == "__main__":
    unittest.main()
