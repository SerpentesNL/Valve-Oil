"""The touchscreen: which app runs on it while Valve Oil is installed, and every stop, start, and restart of it the
package makes.

While Valve Oil is installed the VO screen (vo-screen.service, installed by vo_screen_service.py) is the touchscreen
app. QIDI's app (qidi-client.service) stays installed and enabled, and runs only while the VO screen isn't installed,
as partway through an install or an uninstall, and after an uninstall. Each unit runs a start check
(installer/system/vo_screen_check.py) that lets only the app that should run start, so any start of the other, from
Fluidd's service control, a QIDI firmware update, or a reboot, is skipped and leaves the running app alone.

When the VO screen keeps failing, its OnFailure= unit, the fallback unit, records why in FALLBACK_FILE and draws the
fallback screen. That unit stays active while its screen is up, and counts as the app on the screen. The app that should
run, chosen_unit, is the VO screen while it is installed and hasn't fallen back this boot, the fallback unit while it is
installed and has, and QIDI's app while it isn't installed. Code that stops the touchscreen for a while stops whichever
app runs (stop) and, when it ends, starts the app that should run only when one was running (start). A restart
restarts that app when it runs. An app running that shouldn't gives way to the one that should, since restarting it
would stop it and its start check would then skip it, leaving the screen with neither.

Releases before 26.12.17.2 let the operator keep QIDI's app, recorded in CHOICE_FILE in printer_data. Every install
and update removes it (retire_choice), and says so when it held QIDI's app.

Shell code run as root (the install's watcher) starts the touchscreen with START_SHELL, which asks for both apps and
lets the start checks pick one, and starts the fallback unit when the VO screen has fallen back.
"""
from __future__ import annotations

import importlib.util
import json
import subprocess
from functools import lru_cache
from pathlib import Path
from typing import Callable, Iterable

from . import printer_disruption
from .fs_atomic import atomic_delete

VO_SCREEN = "vo-screen.service"
FALLBACK_UNIT = "vo-screen-fallback.service"
QIDI_APP = "qidi-client.service"
# Every touchscreen app, in the order they start. The board flashes stop them in the reverse order.
UNITS = (VO_SCREEN, FALLBACK_UNIT, QIDI_APP)
# Units that run only while their unit file is in place: Valve Oil's.
UNIT_FILES = {VO_SCREEN: "/etc/systemd/system/" + VO_SCREEN, FALLBACK_UNIT: "/etc/systemd/system/" + FALLBACK_UNIT}
# The touchscreen app earlier releases let the operator choose, in printer_data.
CHOICE_FILE = ".vo_screen.json"
FALLBACK_FILE = "/run/vo-screen-fallback.json"
# Who asks to try the VO screen again: VO UI, the VO screen, or the console.
SOURCES = ("ui", "screen", "console")
# Run as root: start the app that should run. The VO screen's unit may not exist, and the start checks pick one of the
# two apps. Without the VO screen's unit, the fallback unit doesn't exist either.
START_SHELL = (f"systemctl start {VO_SCREEN} 2>/dev/null; systemctl start {QIDI_APP}; "
               f"if [ -e {FALLBACK_FILE} ]; then systemctl start {FALLBACK_UNIT} 2>/dev/null; fi; true")
RUNNING_STATES = frozenset({"active", "activating", "reloading"})
CHECK_PROGRAM = Path(__file__).resolve().parents[1] / "system/vo_screen_check.py"

Sudo = Callable[[list], subprocess.CompletedProcess]


class TouchscreenError(Exception):
    pass


@lru_cache(maxsize=1)
def check_program():
    """The start check the units run, loaded from the bundle, so the installer decides as systemd will."""
    spec = importlib.util.spec_from_file_location("vo_screen_check", CHECK_PROGRAM)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def choice_path(printer_data_root: Path) -> Path:
    return Path(printer_data_root) / CHOICE_FILE


def qidi_app_recorded(printer_data_root: Path) -> bool:
    """Whether an earlier release recorded QIDI's app as the touchscreen app."""
    try:
        data = json.loads(choice_path(printer_data_root).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    return isinstance(data, dict) and data.get("use") == "qidi"


def retire_choice(printer_data_root: Path) -> bool:
    """Remove the touchscreen app an earlier release recorded; whether it was QIDI's app. A record that can't be read
    goes too."""
    path = choice_path(printer_data_root)
    if not (path.exists() or path.is_symlink()):
        return False
    qidi = qidi_app_recorded(printer_data_root)
    atomic_delete(path)
    return qidi


def system_root(environ=None) -> Path:
    from .auto_update import SYSTEM_ROOT_ENV

    value = (environ or {}).get(SYSTEM_ROOT_ENV)
    return Path(value) if value else Path("/")


def _at(root: Path, path: str) -> Path:
    return Path(root) / path.lstrip("/")


def read_fallback(root: Path = Path("/")) -> dict | None:
    """The VO screen's fallback this boot: {reason, result, exit_status, error, at}, or None."""
    path = _at(root, FALLBACK_FILE)
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    return data if isinstance(data, dict) else {}


def installed(root: Path = Path("/")) -> bool:
    """The VO screen's unit and the program it runs are in place, and the unit is enabled."""
    return check_program().installed(str(root))


def chosen_unit(paths, root: Path = Path("/")) -> str:
    """The app that should be on the touchscreen now, as the start checks decide it."""
    if not installed(root):
        return QIDI_APP
    return VO_SCREEN if read_fallback(root) is None else FALLBACK_UNIT


def running(run, root: Path = Path("/")) -> tuple[str, ...]:
    """The touchscreen apps running now."""
    found = []
    for unit in UNITS:
        if unit in UNIT_FILES and not _at(root, UNIT_FILES[unit]).is_file():
            continue  # not installed, so not running
        try:
            result = run(["systemctl", "show", unit, "--property=ActiveState"], capture_output=True, text=True,
                         timeout=10)
        except (OSError, subprocess.SubprocessError):
            continue
        if (result.stdout or "").strip().split("=", 1)[-1] in RUNNING_STATES:
            found.append(unit)
    return tuple(found)


def idle(paths) -> bool:
    """No print is running, paused, or starting, as Klipper says now. Only then does one app give way to another."""
    from .errors import ActivePrintError, PrinterStateError

    try:
        printer_disruption.ensure_no_print(paths, action="switch the touchscreen app")
    except (ActivePrintError, PrinterStateError):
        return False
    return True


def stop(paths, *, run, sudo: Sudo, root: Path = Path("/")) -> tuple[str, ...]:
    """Stop whichever touchscreen app runs, for work that needs the screen; the apps that were running.
    TouchscreenError when one wouldn't stop."""
    stopped = []
    for unit in reversed(running(run, root)):
        if sudo(printer_disruption.systemctl(paths, "stop", unit)).returncode:
            raise TouchscreenError(f"Could not stop {unit}.")
        stopped.append(unit)
    return tuple(stopped)


def start(paths, *, sudo: Sudo, root: Path = Path("/"), was_running: Iterable[str] | None = None) -> str | None:
    """Start the app that should run (chosen_unit), when an app was running before the work (was_running), or always when that is None.
    Returns the unit started, or None. TouchscreenError when it wouldn't start."""
    if was_running is not None and not tuple(was_running):
        return None
    unit = chosen_unit(paths, root)
    if sudo(["systemctl", "start", unit]).returncode:
        raise TouchscreenError(f"Could not start {unit}.")
    return unit


def restart(paths, *, run, sudo: Sudo, root: Path = Path("/"), units: Iterable[str] = UNITS) -> str | None:
    """Restart the app that should run (chosen_unit) if it runs and is one of `units`, whose files or connections
    changed. An app running that shouldn't gives way to the one that should whatever `units` holds, unless a print is
    running, paused, or starting, or Klipper can't say. Then the app on the screen stays, and the start checks put the
    right one on at the next boot. Nothing starts when no app runs. Returns the unit (re)started, or None. TouchscreenError when a
    command fails."""
    now = running(run, root)
    if not now:
        return None
    chosen = chosen_unit(paths, root)
    others = [unit for unit in now if unit != chosen]
    if not others:
        if chosen not in tuple(units):
            return None
        if sudo(printer_disruption.systemctl(paths, "restart", chosen)).returncode:
            raise TouchscreenError(f"Could not restart {chosen}.")
        return chosen
    if not idle(paths):
        return None
    for unit in others:
        if sudo(printer_disruption.systemctl(paths, "stop", unit)).returncode:
            raise TouchscreenError(f"Could not stop {unit}.")
    if chosen not in now and sudo(["systemctl", "start", chosen]).returncode:
        raise TouchscreenError(f"Could not start {chosen}.")
    return chosen
