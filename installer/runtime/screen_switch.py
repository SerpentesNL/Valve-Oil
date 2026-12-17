"""Try the VO screen again, after it fell back to the fallback screen (touchscreen.py).

VO UI asks the status service (POST api/screen), which runs this in its own session as
`bootstrap.py screen --source ui`, as it runs Update now. It refuses while a print is running, paused, or starting,
while another installer run holds the lock, while a QIDI firmware update is pending, while an unfinished installer or
board operation needs recovery (which keeps the touchscreen stopped on purpose), and while the VO screen isn't
installed.

It stops whatever runs on the touchscreen, the fallback screen, clears the fallback record and the VO screen's failed
starts, and starts the VO screen. With the VO screen already running and no fallback record, it changes nothing. A
power cut at any point leaves the next boot to start the VO screen, since /run is cleared at boot.
"""
from __future__ import annotations

import subprocess
from pathlib import Path

from . import messages, printer_disruption, touchscreen
from .errors import ActivePrintError, InstallerError, LockAcquisitionError, PrinterStateError
from .install_screen import recovery_records
from .locking import acquire
from .safety import FIRMWARE_UPDATE_MARKER
from .sudo import SudoError, authenticate_sudo, run_sudo


class ScreenSwitchRefused(InstallerError):
    def __init__(self, codes: list[str]):
        super().__init__(messages.VO_SCREEN_RETRY_REFUSED.format(
            reasons="; ".join(messages.VO_SCREEN_RETRY_BLOCKERS[code] for code in codes)))
        self.codes = codes


def blockers(paths, *, root: Path) -> list[str]:
    """Why the VO screen can't be tried again now, read without taking the lock."""
    codes = []
    try:
        printer_disruption.ensure_no_print(paths, action="start the VO screen again")
    except ActivePrintError:
        codes.append("printing")
    except PrinterStateError:
        codes.append("printer_state_unknown")
    if (paths.printer_data_root / FIRMWARE_UPDATE_MARKER).exists():
        codes.append("firmware_update_pending")
    if any(record.exists() for record in recovery_records(paths)):
        codes.append("recovery_required")
    if not touchscreen.installed(root):
        codes.append("vo_screen_unavailable")
    return codes


def retry(paths, *, reporter, environ, input_stream=None, run=subprocess.run) -> str:
    """Put the VO screen on the touchscreen again; the unit running it afterwards. ScreenSwitchRefused, or
    InstallerError when a step fails, in which case the app that should run is started."""
    root = touchscreen.system_root(environ)
    try:
        with acquire(paths.lock_path):
            codes = blockers(paths, root=root)
            if codes:
                raise ScreenSwitchRefused(codes)
            if touchscreen.read_fallback(root) is None and touchscreen.running(run, root) == (touchscreen.VO_SCREEN,):
                return touchscreen.VO_SCREEN
            password = authenticate_sudo(run=run, environ=environ, reporter=reporter, input_stream=input_stream)

            def sudo(command):
                return run_sudo(command, run=run, password=password or "", timeout=120)

            touchscreen.stop(paths, run=run, sudo=sudo, root=root)
            try:
                _clear_fallback(sudo=sudo)
            finally:
                # Without the record the VO screen starts. With it still there, the fallback screen comes back.
                unit = touchscreen.start(paths, sudo=sudo, root=root)
            return unit
    except LockAcquisitionError as exc:
        raise ScreenSwitchRefused(["installer_busy"]) from exc
    except (SudoError, touchscreen.TouchscreenError, OSError) as exc:
        raise InstallerError(messages.VO_SCREEN_RETRY_FAILED.format(reason=getattr(exc, "message", None) or exc)) from exc


def _clear_fallback(*, sudo) -> None:
    """The VO screen is tried again: its fallback record goes, and systemd forgets its failed starts."""
    if sudo(["rm", "-f", touchscreen.FALLBACK_FILE]).returncode:
        raise touchscreen.TouchscreenError("The VO screen's fallback record could not be cleared.")
    sudo(["systemctl", "reset-failed", touchscreen.VO_SCREEN])


def main(*, paths, reporter, source: str, environ, input_stream=None, run=subprocess.run) -> int:
    reporter.debug(event="screen.retry", source=source)
    try:
        unit = retry(paths, reporter=reporter, environ=environ, input_stream=input_stream, run=run)
    except InstallerError as exc:
        reporter.line(exc.message)
        return 1
    reporter.line(messages.VO_SCREEN_RETRIED if unit == touchscreen.VO_SCREEN else messages.VO_SCREEN_RETRY_FELL_BACK)
    return 0
