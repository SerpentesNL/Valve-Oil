"""Fake printers for the safety checks, each built whole under one folder, and the start states they begin in.

A `Printer` is one fake printer: its system root, with printer_data, Klipper, and QIDI's update folder where the
printer keeps them (`/home/qidi/...` under the root), and the environment that points the installer there. Nothing a
run reads or writes lives outside the root except the bundle (the repository) and what a `Fixture` pins in the
temporary folder, which the runs only read.

A start state is a `StartState`: a name, the printer and firmware, and `build(root, fixture)`, which writes the state
into an empty root. The crash runner builds each start state once into a template root and copies it into each
child's fresh root (`Fixture.template`), so a builder must not write its root's own path into a file; the runner
checks that and builds per child instead when one does. `fixture(printer, firmware)` makes what every start state of
a printer shares and that must exist before any child forks: the manifest pinned to small stand-in archives, the
patches that point the installer at them, and the template.

Adding a start state (task 3.3): write its builder here, starting from `build_stock` and changing what the state
differs in, and add it to `START_STATES` and openspec/contracts/safety/start-states.yaml.
"""
from __future__ import annotations

import contextlib

import json
import os
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

from installer.runtime.cli import resolve_runtime_paths
from installer.runtime.manifest import load_manifest
from installer.runtime.models import RuntimePaths
from installer.runtime.system_optimizations import SYSTEM_ROOT_ENV
from installer.tests.helpers import (
    REPO_ROOT,
    add_merged_usr,
    fake_klipper_tree,
    fake_system_root,
    homing_smart5_fixture_bytes,
    homing_sync_reset_fixture_bytes,
    stock_printer_data,
    temp_path,
    with_fluidd_build,
    with_moonraker_speedups,
    with_valve_oil_ui,
)

HOME = "home/qidi"
PRINTER_DATA = f"{HOME}/printer_data"
KLIPPER = f"{HOME}/klipper"
FIRMWARE_MANIFEST = f"{HOME}/update/firmware_manifest.json"
BOOT_ID = "proc/sys/kernel/random/boot_id"
MOONRAKER_URL = "http://moonraker.invalid/printer/objects/query?print_stats"

# Each printer's newest stock firmware, which a new install meets (the gcode_flow harness's).
FIRMWARE = {"max4": "01.01.07.02", "plus5": "01.01.02.02", "smart5": "smart5-01.01.02.01"}


@dataclass
class Fixture:
    """What every start state of one printer and firmware shares: the pinned manifest, the patches that point the
    installer at the small stand-ins (entered for the whole check, before any child forks), and each start state's
    template root once built."""

    printer: str
    firmware: str
    manifest: Any
    patches: list = field(default_factory=list)
    templates: dict[str, Path] = field(default_factory=dict)
    # Start states whose template holds its own root's path, which are built afresh for each child.
    per_child: set[str] = field(default_factory=set)

    @contextlib.contextmanager
    def active(self):
        with contextlib.ExitStack() as stack:
            for patch in self.patches:
                stack.enter_context(patch)
            yield self


def fixture(printer: str, firmware: str | None = None) -> Fixture:
    firmware = firmware or FIRMWARE[printer]
    manifest = load_manifest(REPO_ROOT / "installer/package.yaml")
    manifest = with_valve_oil_ui(with_moonraker_speedups(with_fluidd_build(manifest)))
    # Valve Oil's Klipper as a few small files, and QIDI's compiled modules for the firmware: every root gets the
    # same ones, written by the start state from the fixture's pins.
    scratch = temp_path("vo-safety-klipper-")
    manifest, tree_patch = fake_klipper_tree(scratch, manifest, firmware)
    return Fixture(printer=printer, firmware=firmware, manifest=manifest, patches=[tree_patch],
                   templates={"_qidi_klipper": scratch})


@dataclass
class Printer:
    """One fake printer under `root`."""

    root: Path
    printer: str
    firmware: str
    manifest: Any

    @property
    def printer_data(self) -> Path:
        return self.root / PRINTER_DATA

    @property
    def env(self) -> dict[str, str]:
        return {
            "VO_PRINTER_DATA_ROOT": str(self.printer_data),
            "VO_FIRMWARE_MANIFEST": str(self.root / FIRMWARE_MANIFEST),
            "VO_MOONRAKER_URL": MOONRAKER_URL,
            "VO_KLIPPER_ROOT": str(self.root / KLIPPER),
            SYSTEM_ROOT_ENV: str(self.root),
            "VO_BOOT_ID_PATH": str(self.root / BOOT_ID),
        }

    @property
    def paths(self) -> RuntimePaths:
        return resolve_runtime_paths(bundle_root=REPO_ROOT, environ=self.env)

    def host(self, path: str) -> Path:
        """Where a printer path is under the root."""
        return self.root / path.lstrip("/")


@dataclass(frozen=True)
class StartState:
    name: str
    build: Callable[[Path, Fixture], None]
    description: str


def build_stock(root: Path, fix: Fixture) -> None:
    """A printer as QIDI ships it on the fixture's firmware: its stock printer_data and config, QIDI's Klipper and
    compiled modules, Moonraker, Fluidd, the touchscreen app, a merged /usr, and the host files the installer reads."""
    system = fake_system_root(
        include_moonraker_cache=True, include_fluidd_bundle=True, include_filament_config=True,
        include_klipper_box_config=True, include_klipper_print_stats_manager=True, include_klipper_chelper=True,
        include_nginx_site=True, include_moonraker_asvc=True, include_moonraker_metadata=True,
        include_qidiclient=True)
    add_merged_usr(system)
    shutil.copytree(system, root, symlinks=True, dirs_exist_ok=True)
    shutil.copytree(fix.templates["_qidi_klipper"], root, symlinks=True, dirs_exist_ok=True)
    homing = homing_smart5_fixture_bytes() if fix.printer == "smart5" else homing_sync_reset_fixture_bytes()
    data = stock_printer_data(load_manifest(REPO_ROOT / "installer/package.yaml"), fix.firmware, homing=homing)
    printer_data = root / PRINTER_DATA
    shutil.copytree(data, printer_data, symlinks=True, dirs_exist_ok=True)
    # Klipper lives beside printer_data, and QIDI's firmware manifest in ~/update, as on the printer.
    shutil.copytree(printer_data / "klipper", root / KLIPPER, symlinks=True, dirs_exist_ok=True)
    shutil.rmtree(printer_data / "klipper")
    (root / FIRMWARE_MANIFEST).parent.mkdir(parents=True, exist_ok=True)
    os.replace(printer_data / "firmware_manifest.json", root / FIRMWARE_MANIFEST)
    # The boards' serial numbers, which printer.cfg includes; this repository keeps none.
    mcu_ids = printer_data / "config/MCU_ID.cfg"
    if not mcu_ids.exists():
        mcu_ids.write_text("", encoding="utf-8")
    (root / BOOT_ID).parent.mkdir(parents=True, exist_ok=True)
    (root / BOOT_ID).write_text("boot-0\n", encoding="utf-8")
    (root / "tmp").mkdir(exist_ok=True)
    # Folders Debian ships, which the installer writes into rather than makes.
    for folder in ("usr/local/bin", "usr/local/lib", "usr/local/sbin", "usr/local/share", "etc/udev/rules.d"):
        (root / folder).mkdir(parents=True, exist_ok=True)


START_STATES: dict[str, StartState] = {
    "stock": StartState("stock", build_stock, "QIDI's firmware as shipped, without Valve Oil"),
}


def holds_own_path(root: Path) -> bool:
    """Whether any file under `root` names `root` itself, so a copy elsewhere would point back at the template."""
    needles = {os.fsencode(str(root)), os.fsencode(os.path.realpath(root))}
    for directory, _dirnames, filenames in os.walk(root):
        for name in filenames:
            path = Path(directory, name)
            if path.is_symlink():
                if any(needle in os.fsencode(os.readlink(path)) for needle in needles):
                    return True
                continue
            try:
                data = path.read_bytes()
            except OSError:
                continue
            if any(needle in data for needle in needles):
                return True
    return False


def template(fix: Fixture, state: str) -> Path:
    """The start state's template root, built once."""
    if state not in fix.templates:
        root = temp_path(f"vo-safety-{fix.printer}-{state}-") / "root"
        root.mkdir()
        START_STATES[state].build(root, fix)
        if holds_own_path(root):
            fix.per_child.add(state)
        fix.templates[state] = root
    return fix.templates[state]


def make_printer(fix: Fixture, state: str, root: Path) -> Printer:
    """The start state in `root`, which must not exist yet."""
    if state in fix.per_child:
        root.mkdir()
        START_STATES[state].build(root, fix)
    else:
        shutil.copytree(template(fix, state), root, symlinks=True)
    return Printer(root=root, printer=fix.printer, firmware=fix.firmware, manifest=fix.manifest)


def snapshot(root: Path, *paths: str) -> dict[str, bytes | str | None]:
    """The bytes of each file and the text of each link under `root` at `paths`, recursively for folders: what S1.8
    compares before and after a run."""
    found: dict[str, bytes | str | None] = {}
    for relative in paths:
        base = root / relative
        if not os.path.lexists(base):
            found[relative] = None
            continue
        items = [base] if not base.is_dir() or base.is_symlink() else [base, *sorted(base.rglob("*"))]
        for item in items:
            key = item.relative_to(root).as_posix()
            if item.is_symlink():
                found[key] = "-> " + os.readlink(item)
            elif item.is_file():
                found[key] = item.read_bytes()
    return found


def json_file(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


