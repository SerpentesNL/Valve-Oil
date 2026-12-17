from __future__ import annotations

import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from installer.runtime import wifi_power
from installer.tests.host.test_wifi_join import ADDRESSES, HOME, FakeWpaSupplicant


class WifiPowerTests(unittest.TestCase):
    """Valve Oil turns Wi-Fi off only while the printer is on Ethernet, and back on, as QIDI's Wi-Fi switch does it:
    every saved network off and wlan0 held off, then every one on and a reconnect, with nothing saved."""

    def setUp(self) -> None:
        # Short, as a Unix socket's path is limited to about 100 bytes.
        self.folder = tempfile.mkdtemp(dir="/tmp")
        self.addCleanup(shutil.rmtree, self.folder, True)
        self.net = Path(self.folder) / "net"
        (self.net / "wlan0").mkdir(parents=True)
        (self.net / "eth0").mkdir()
        self.ethernet("up", "10.1.2.3")

    def ethernet(self, state: str | None, address: str | None) -> None:
        operstate = self.net / "eth0" / "operstate"
        if state is None:
            operstate.unlink(missing_ok=True)
        else:
            operstate.write_text(state + "\n")
        self.eth_address = address

    def address(self, name: str) -> str | None:
        return self.eth_address if name == "eth0" else None

    def supplicant(self) -> FakeWpaSupplicant:
        fake = FakeWpaSupplicant(tempfile.mkdtemp(dir=self.folder), [HOME])
        self.addCleanup(fake.stop)
        return fake

    def run_main(self, fake: FakeWpaSupplicant | None, request: str) -> tuple[int, dict]:
        out = io.StringIO()
        ctrl_dir = Path(fake.folder) if fake else Path(self.folder) / "none"
        with mock.patch("sys.stdin", io.StringIO(request)), mock.patch("sys.stdout", out):
            code = wifi_power.main([], net_class=self.net, ctrl_dir=ctrl_dir, address=self.address)
        return code, json.loads(out.getvalue())

    def test_off_and_on_again_leave_the_saved_networks_as_they_were(self):
        fake = self.supplicant()
        self.assertEqual(fake.networks[fake.current]["ssid"], "Home")
        self.assertEqual(self.run_main(fake, '{"enabled": false}\n'), (0, {"enabled": False}))
        self.assertIsNone(fake.current)
        self.assertTrue(fake.disconnected)
        self.assertTrue(all(entry["disabled"] for entry in fake.networks.values()))
        # Turning a network on alone doesn't reconnect, as on the printers; on does.
        fake.answer("ENABLE_NETWORK 0")
        self.assertIsNone(fake.current)
        self.assertEqual(self.run_main(fake, '{"enabled": true}\n'), (0, {"enabled": True}))
        self.assertEqual((fake.networks[fake.current]["ssid"], fake.address()), ("Home", ADDRESSES["Home"]))
        self.assertEqual(fake.saved, [HOME])
        self.assertNotIn("SAVE_CONFIG", fake.received)
        self.assertEqual(fake.received, ["DISABLE_NETWORK all", "DISCONNECT", "ENABLE_NETWORK all", "REASSOCIATE"])

    def test_off_is_refused_unless_the_printer_is_on_ethernet(self):
        # A link that's down, one with only the address the printer gives itself, and a printer without eth0.
        for state, address in (("down", None), ("up", None), (None, None), ("dormant", "10.1.2.3")):
            with self.subTest(state=state, address=address):
                fake = self.supplicant()
                self.ethernet(state, address)
                self.assertEqual(self.run_main(fake, '{"enabled": false}'), (2, {"error": wifi_power.NO_ETHERNET}))
                self.assertEqual(fake.received, [])
                self.assertIsNotNone(fake.current)
                fake.stop()
        # On needs no Ethernet.
        fake = self.supplicant()
        self.assertEqual(self.run_main(fake, '{"enabled": true}')[0], 0)

    def test_requests_and_printers_it_cant_serve(self):
        fake = self.supplicant()
        for request in ("", "not json", "[]", '{"enabled": 0}', '{"enabled": "false"}', '{"enabled": false, "x": 1}'):
            with self.subTest(request=request):
                self.assertEqual(self.run_main(fake, request), (2, {"error": wifi_power.EXPECTED}))
        self.assertEqual(self.run_main(None, '{"enabled": true}'),
                         (2, {"error": "wpa_supplicant isn't running on wlan0."}))
        (self.net / "wlan0").rmdir()
        self.assertEqual(self.run_main(fake, '{"enabled": true}'), (2, {"error": "This printer has no Wi-Fi adapter."}))
        self.assertEqual(fake.received, [])

    def test_a_refused_command_is_said(self):
        fake = self.supplicant()
        fake.networks.clear()  # DISABLE_NETWORK all fails with no network to name
        self.assertEqual(self.run_main(fake, '{"enabled": false}'),
                         (2, {"error": "wpa_supplicant refused DISABLE_NETWORK."}))

    def test_only_the_switchs_commands_can_be_sent(self):
        with self.assertRaises(ValueError):
            wifi_power.wifi_scan.Control.request(mock.Mock(allowed=wifi_power.COMMANDS), "SAVE_CONFIG")


if __name__ == "__main__":
    unittest.main()
