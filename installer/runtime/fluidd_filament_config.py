"""The config/qidi_filament_config link earlier releases made to QIDI's filament files for Fluidd's config file browser.

Valve Oil's filament library replaced the files for editing (filament_library.py), so install and update remove the link
while it still points at QIDI's folder and put back the operator's links an earlier release removed for overlapping it
(system_optimizations._retire_filament_config_link). The rest restores what an earlier release's record or
interrupted run left."""
from __future__ import annotations

import os
from pathlib import Path

OPERATION = "fluidd_filament_config_link"

CURRENT = "current"
ABSENT = "absent"
CONFLICT = "conflict"
TARGET_MISSING = "target_missing"


def link_state(link: Path, *, target: str, target_present: bool) -> str:
    """Classify the config entry; anything other than our own link is operator-owned."""
    if link.is_symlink():
        return CURRENT if os.readlink(link) == target else CONFLICT
    if link.exists():
        return CONFLICT
    return ABSENT if target_present else TARGET_MISSING


def restore_duplicate(entry: Path, *, target: str) -> None:
    """Put an operator's link back, unless something else took its name since."""
    if not entry.is_symlink() and not entry.exists():
        os.symlink(target, entry)


def remove_link(link: Path, *, target: str) -> bool:
    """Remove only the installer's link; report whether the entry is now absent."""
    if link.is_symlink() and os.readlink(link) == target:
        link.unlink()
        return True
    return not link.exists() and not link.is_symlink()
