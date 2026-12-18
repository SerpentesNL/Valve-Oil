"""vo-status says what draws on the touchscreen, the VO screen, its fallback screen, or QIDI's app, and tries the VO
screen again by running the installed bundle's `screen` as a job, one at a time and never during a print, so Valve Oil
UI can offer Try again and say why it can't happen now."""
from __future__ import annotations

import json
import os
import signal

from installer.runtime import touchscreen, vo_screen_service, vo_services
from installer.tests.interface.harness import for_each_implementation
from installer.tests.interface.status_printer import BOOTSTRAP, STATE_DIR, SYSTEMD_RUN, StatusCase

JOB = f"{STATE_DIR}/job.json"
UNITS = {"valve_oil": "vo-screen.service", "fallback": vo_screen_service.FALLBACK_UNIT,
         "qidi": "qidi-client.service"}
FALLBACK = {"reason": "failed", "result": "start-limit-hit", "error": "the panel didn't answer",
            "at": "2026-12-06T01:00:00Z"}


class Screen(StatusCase):
    def run_app(self, *apps: str, state: str = "active") -> None:
        """What systemd says runs on the touchscreen, through systemctl as the service asks it."""
        self.printer.set_fake_state("systemctl", {"units": {
            unit: state if name in apps else "inactive" for name, unit in UNITS.items()}})

    def install_vo_screen(self) -> None:
        """The VO screen's unit, the program it runs, its fallback unit, and the link `systemctl enable` makes."""
        self.printer.write(vo_screen_service.UNIT_FILE, vo_screen_service.UNIT_CONTENT)
        self.printer.write(vo_screen_service.FALLBACK_UNIT_FILE, "[Service]\n")
        self.printer.write(vo_services.PROGRAM_FILE, "program\n")
        self.enable_vo_screen()

    def enable_vo_screen(self) -> None:
        link = self.printer.path(touchscreen.check_program().ENABLED)
        link.parent.mkdir(parents=True, exist_ok=True)
        link.symlink_to(vo_screen_service.UNIT_FILE)

    def settle(self, running: str | None) -> dict:
        """The screen block once the service has read what runs again (it keeps it a moment)."""
        return self.wait_until(lambda: (screen := self.status()["screen"])["running"] == running and screen,
                               f"{running} running")

    def test_try_again_runs_as_a_job_once_nothing_needs_the_screen_as_it_is(self) -> None:
        # Partway through an install, before the VO screen's unit is in place, QIDI's app has the screen.
        self.run_app("qidi")
        self.start()
        state = self.settle("qidi")
        self.assertEqual(set(state), {"installed", "running", "fallback", "retry"})
        self.assertEqual((state["installed"], state["fallback"]), (False, None))
        self.assertEqual((state["retry"]["allowed"], self.codes(state["retry"]["blocked_by"])),
                         (False, ["vo_screen_unavailable"]))
        self.printer.write(vo_screen_service.UNIT_FILE, vo_screen_service.UNIT_CONTENT)
        self.assertFalse(self.status()["screen"]["installed"], "not without the program it runs")
        self.printer.write(vo_services.PROGRAM_FILE, "program\n")
        self.assertFalse(self.status()["screen"]["installed"], "not until its unit is enabled")
        self.enable_vo_screen()
        self.assertTrue(self.status()["screen"]["installed"])
        # A print running, paused, or starting refuses it; a heater that is on doesn't.
        self.moonraker.objects["print_stats"]["state"] = "printing"
        status, body = self.post("/api/screen", {})
        self.assertEqual((status, self.codes(body["blocked_by"])), (409, ["printing"]))
        self.assertTrue(body["error"].startswith("The VO screen can't be started again now: "))
        self.moonraker.objects["print_stats"]["state"] = "standby"
        self.moonraker.objects["extruder"]["target"] = 200.0
        self.assertTrue(self.status()["screen"]["retry"]["allowed"])
        # The choice between apps is gone, so a body that names an app is refused, as is any other key or source.
        for bad in ({"use": "valve_oil"}, {"use": "qidi"}, {"use": "valve_oil", "source": "ui"},
                    {"source": "fluidd"}, {"source": "console"}, {"source": None}, {"now": True}):
            with self.subTest(bad=bad):
                self.assertEqual(self.post("/api/screen", bad),
                                 (400, {"error": 'Expected an optional "source" of "ui" or "screen".'}))
        self.assertEqual(self.post("/api/screen", {}, headers={"X-Valve-Oil": "x"})[0], 403)
        self.assertEqual(self.printer.calls("systemd-run"), [])
        # Through systemd-run as root, the installed bundle's `screen`, with who asked for it.
        self.printer.set_fake_state("bootstrap", {"hold": True, "output": ["Starting the VO screen..."]})
        status, body = self.post("/api/screen", {"source": "screen"})
        self.assertEqual((status, body["job"]["kind"], body["job"]["state"]), (202, "screen", "running"))
        [call] = self.wait_until(lambda: self.printer.calls("systemd-run"), "the job's systemd-run")
        self.assertEqual(self.python_command(call[len(SYSTEMD_RUN) + 3:]),
                         ["/usr/bin/python3", "-I", "-S", BOOTSTRAP, "screen", "--plain", "--source", "screen"])
        # One run at a time.
        self.wait_until(self.runs, "the run")
        self.assertEqual(self.codes(self.status()["screen"]["retry"]["blocked_by"]), ["run_in_progress"])
        self.assertEqual(self.post("/api/update-now")[0], 409)
        os.killpg(self.read_json(JOB)["pid"], signal.SIGKILL)
        job = self.wait_until(lambda: (job := self.status()["job"])["state"] != "running" and job, "the job ending")
        self.assertEqual((job["kind"], job["state"], job["message"]),
                         ("screen", "failed", "The VO screen's restart stopped before it finished."))

    def test_without_a_source_it_comes_from_valve_oil_ui(self) -> None:
        self.install_vo_screen()
        self.start()
        self.printer.set_fake_state("bootstrap", {"hold": True})
        self.assertEqual(self.post("/api/screen")[0], 202)
        [call] = self.wait_until(lambda: self.printer.calls("systemd-run"), "the job's systemd-run")
        self.assertEqual(self.python_command(call[len(SYSTEMD_RUN) + 3:])[-4:],
                         ["screen", "--plain", "--source", "ui"])
        os.killpg(self.read_json(JOB)["pid"], signal.SIGKILL)
        self.wait_until(lambda: self.status()["job"]["state"] != "running", "the job ending")

    def test_the_fallback_screen_runs_in_place_of_the_vo_screen(self) -> None:
        # The VO screen kept failing: its fallback unit records why and stays active while its screen is up.
        self.install_vo_screen()
        self.write_json(touchscreen.FALLBACK_FILE, FALLBACK)
        self.run_app("fallback")
        self.start()
        state = self.settle("fallback")
        self.assertEqual(state, {"installed": True, "running": "fallback",
                                 "fallback": {"reason": "failed", "error": "the panel didn't answer",
                                              "at": "2026-12-06T01:00:00Z"},
                                 "retry": {"allowed": True, "blocked_by": []}})
        # A panel the VO screen can't draw on, with nothing more in the record.
        self.write_json(touchscreen.FALLBACK_FILE, {"reason": "unsupported_panel"})
        self.assertEqual(self.status()["screen"]["fallback"],
                         {"reason": "unsupported_panel", "error": None, "at": None})
        # The VO screen comes first, then the fallback, then QIDI's app, and a unit waiting to start counts as running.
        self.run_app("valve_oil", "fallback", "qidi")
        self.settle("valve_oil")
        self.run_app("fallback", "qidi", state="activating")
        self.settle("fallback")
        # An uninstall that removed the fallback unit's file gives the screen to QIDI's app.
        self.printer.path(vo_screen_service.FALLBACK_UNIT_FILE).unlink()
        self.settle("qidi")
        # Started again, the VO screen runs and the record is gone.
        self.printer.path(touchscreen.FALLBACK_FILE).unlink()
        self.run_app("valve_oil")
        state = self.settle("valve_oil")
        self.assertEqual(state["fallback"], None)
        # Nothing running.
        self.run_app()
        self.assertEqual(json.loads(json.dumps(self.settle(None)))["running"], None)


class ScreenUnits(StatusCase):
    # At full time, so the states read once are still kept when the status reaches the screen's block.
    time_scale = 1.0

    def test_one_systemctl_answers_for_every_unit_a_status_reports(self) -> None:
        # The update check's service and what can draw on the touchscreen, read together, and kept a few seconds.
        self.printer.write(vo_screen_service.UNIT_FILE, vo_screen_service.UNIT_CONTENT)
        self.printer.write(vo_screen_service.FALLBACK_UNIT_FILE, "[Service]\n")
        self.printer.write("/etc/systemd/system/vo-auto-update.timer", "")
        self.printer.set_fake_state("systemctl", {"units": {"vo-auto-update.service": "activating",
                                                            vo_screen_service.FALLBACK_UNIT: "active"}})
        self.start()
        body = self.status()
        self.assertEqual((body["check"]["running"], body["screen"]["running"]), (True, "fallback"))
        self.assertEqual(self.printer.calls("systemctl"), [[
            "systemctl", "is-active", "vo-auto-update.service", "vo-screen.service", vo_screen_service.FALLBACK_UNIT,
            "qidi-client.service"]])
        self.assertFalse([call for call in self.printer.calls("busctl") if "ActiveState" in call])


for_each_implementation("status", globals(), Screen)
for_each_implementation("status", globals(), ScreenUnits)
