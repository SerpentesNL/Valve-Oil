"""Turns the printer's Wi-Fi off or on for Valve Oil's status service (rust/vo-services/src/status/wifi.rs), which runs
this from the installed bundle as root (systemd-run) and writes {"enabled": false | true} to its input.

It works through the control socket of the wpa_supplicant QIDI's firmware runs on wlan0 (makerbase-wlan0.service), as
QIDI's touchscreen app does for its Wi-Fi switch:

- Off sends DISABLE_NETWORK all and DISCONNECT, which leave every saved network and wlan0 off until something turns
  them on. It's refused unless eth0 is connected with an address, so it can't take the printer off the network.
- On sends ENABLE_NETWORK all and REASSOCIATE. ENABLE_NETWORK alone doesn't reconnect after DISCONNECT, and
  REASSOCIATE does (openspec/observations/qidi-platform.md "Wi-Fi").

Neither saves the configuration, as QIDI's app doesn't, so the saved networks stay as they are and wpa_supplicant
connects at the next boot. The status service keeps Wi-Fi off across a reboot through QIDI's switch (general.wlan),
which QIDI's app applies at its start, and which the status service applies at its own start while the VO screen has
the touchscreen.

Standard library only: it runs with -I -S. Prints {"enabled": false | true} and exits 0, or prints {"error": "..."} and
exits 2.
"""
from __future__ import annotations

import json
import shutil
import sys
import tempfile
from pathlib import Path

try:
    from installer.runtime import wifi_join, wifi_scan  # from the repository, in tests
except ImportError:  # run as a script with -I, which leaves the script's folder off the path
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import wifi_join  # type: ignore[no-redef]
    import wifi_scan  # type: ignore[no-redef]

INTERFACE = wifi_scan.INTERFACE
ETHERNET = "eth0"
CTRL_DIR = wifi_scan.CTRL_DIR
NET_CLASS = wifi_scan.NET_CLASS
COMMANDS = ("DISABLE_NETWORK", "DISCONNECT", "ENABLE_NETWORK", "REASSOCIATE")
OFF = ("DISABLE_NETWORK all", "DISCONNECT")
ON = ("ENABLE_NETWORK all", "REASSOCIATE")
EXPECTED = "Expected {\"enabled\": false} or {\"enabled\": true}."
NO_ETHERNET = "The printer isn't connected over Ethernet, so Wi-Fi stays on."


class PowerError(Exception):
    pass


def check_request(request: object) -> bool:
    if not isinstance(request, dict) or set(request) != {"enabled"} or not isinstance(request["enabled"], bool):
        raise PowerError(EXPECTED)
    return request["enabled"]


def ethernet_connected(net_class: Path = NET_CLASS, address=wifi_join.ipv4) -> bool:
    """eth0 is up with an address that isn't one the printer gave itself."""
    try:
        state = (net_class / ETHERNET / "operstate").read_text().strip()
    except OSError:
        return False
    return state == "up" and address(ETHERNET) is not None


def switch(ctrl_path: Path, folder: str, enabled: bool) -> None:
    ctrl = wifi_scan.Control(ctrl_path, folder, "ctrl", COMMANDS)
    try:
        for command in ON if enabled else OFF:
            reply = ctrl.request(command).strip()
            if reply != "OK":
                raise PowerError(f"wpa_supplicant refused {command.split(' ', 1)[0]}.")
    finally:
        ctrl.close()


def main(argv: list[str] | None = None, *, net_class: Path = NET_CLASS, ctrl_dir: Path = CTRL_DIR,
         address=wifi_join.ipv4) -> int:
    del argv
    try:
        enabled = check_request(json.loads(sys.stdin.readline() or "null"))
    except ValueError:
        result, code = {"error": EXPECTED}, 2
    except PowerError as exc:
        result, code = {"error": str(exc)}, 2
    else:
        if not (net_class / INTERFACE).exists():
            result, code = {"error": "This printer has no Wi-Fi adapter."}, 2
        elif not (ctrl_dir / INTERFACE).exists():
            result, code = {"error": "wpa_supplicant isn't running on wlan0."}, 2
        elif not enabled and not ethernet_connected(net_class, address):
            result, code = {"error": NO_ETHERNET}, 2
        else:
            folder = tempfile.mkdtemp(prefix="vo-wifi-power-")
            try:
                switch(ctrl_dir / INTERFACE, folder, enabled)
                result, code = {"enabled": enabled}, 0
            except (OSError, wifi_scan.ScanError, PowerError) as exc:
                message = str(exc) if isinstance(exc, (wifi_scan.ScanError, PowerError)) \
                    else f"wpa_supplicant couldn't be reached: {exc.strerror or exc}"
                result, code = {"error": message}, 2
            finally:
                shutil.rmtree(folder, ignore_errors=True)
    print(json.dumps(result), flush=True)
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
