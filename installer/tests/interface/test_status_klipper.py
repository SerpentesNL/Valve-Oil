"""vo-status reports Valve Oil's Klipper, the only Klipper while Valve Oil is installed: the version its launcher
(installer/system/vo_klipper_launch.py) started last, and what no longer matches what the installer put in place. These
run the service against a temporary printer."""
from __future__ import annotations

from installer.tests.interface.harness import for_each_implementation
from installer.tests.interface.status_printer import PRINTER_DATA, StatusCase

KLIPPER_STATUS = f"{PRINTER_DATA}/.vo_klipper_status.json"
FIRMWARE_CHANGED = "QIDI's firmware changed since Valve Oil's Klipper was installed."


class Klipper(StatusCase):
    def klipper(self) -> dict:
        return self.status()["klipper"]

    def test_the_klipper_block_follows_the_launchers_record(self) -> None:
        self.start()
        # Before an install, or after uninstall, the launcher has recorded nothing.
        self.assertEqual(self.klipper(), {"version": None, "problem": None})
        self.write_json(KLIPPER_STATUS, {"running": "valve_oil", "launch_id": "a", "attempts": 1, "problem": None,
                                         "problem_code": None, "version": "v0.14.0-vo1"})
        self.assertEqual(self.klipper(), {"version": "v0.14.0-vo1", "problem": None})
        self.write_json(KLIPPER_STATUS, {"running": "valve_oil", "launch_id": "b", "attempts": 1,
                                         "problem": FIRMWARE_CHANGED, "problem_code": "firmware_changed",
                                         "version": "v0.14.0-vo1"})
        self.assertEqual(self.klipper(), {"version": "v0.14.0-vo1", "problem": FIRMWARE_CHANGED})
        # An unreadable record reports nothing.
        self.printer.write(KLIPPER_STATUS, "{")
        self.assertEqual(self.klipper(), {"version": None, "problem": None})

    def test_there_is_no_switch(self) -> None:
        self.start()
        self.assertEqual(self.call("GET", "/api/klipper")[0], 404)
        self.assertEqual(self.post("/api/klipper", {"use": "qidi"})[0], 404)
        self.assertFalse(self.exists(f"{PRINTER_DATA}/.vo_klipper.json"))


for_each_implementation("status", globals(), Klipper)
