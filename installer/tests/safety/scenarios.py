"""The lifecycle operations the crash-point check runs, and the scenarios that put them on a printer.

A `Scenario` is an operation on one printer from one start state, and what the operator runs next:

    Scenario(operation="install", printer="max4", start="stock", run=install, next_run=install)

`run` and `next_run` take a `Run`: the fake printer (start_states.Printer) and the `run` the installer passes its
host commands to (installer/tests/host/commands.py HostCommands, recording into the crash recorder). An operation
calls the installer the way its entry point does, with the test stand-ins for Moonraker and the host's commands, and
lets an installer error out: the crash runner treats an operation that ends in an error as one that stopped there.
`next_run` must finish, or refuse with an InstallerError that the scenario's `recovery` then finishes (S1.5).

`flashes_boards` marks a scenario that writes a board's firmware, which S1.7 checks. `boot_hooks` replaces a boot
step (boot.py `STEPS`) for a scenario whose boot needs its own stand-ins, such as the THR's serial link for a rescue.

Adding a scenario (task 3.3): add an operation function here if it is new, and a `Scenario` to `scenarios()`. Its id,
`<operation>-<printer>-<start>`, is what replay ids and known.yaml name.
"""
from __future__ import annotations

import io
from dataclasses import dataclass, field
from typing import Callable

from installer.runtime import file_digest, install_screen, progress, sudo
from installer.runtime.compatibility import load_supported_upgrade_sources
from installer.runtime.models import SystemOptimizationCliOptions
from installer.runtime.reporter import PlainReporter
from installer.runtime.runner import run_install
from installer.runtime.system_optimizations import recover_pending_system_optimization
from installer.runtime.uninstall import run_uninstall
from installer.tests.helpers import REPO_ROOT, moonraker_urlopen
from installer.tests.safety.start_states import FIRMWARE, Printer


@dataclass
class Run:
    """One run of the installer on a printer: what it ran with, and what it said."""

    printer: Printer
    host: Callable
    output: io.StringIO = field(default_factory=io.StringIO)

    @property
    def reporter(self) -> PlainReporter:
        return PlainReporter(self.output)

    def urlopen(self):
        return moonraker_urlopen(saved_variables_path=self.printer.paths.config_root / "saved_variables.cfg")


def new_process() -> None:
    """Forget what an earlier run kept in this process, as a new process of the installer starts without it."""
    sudo._entered = sudo._through = sudo._helper = None
    install_screen._held, install_screen._marker = False, None
    progress._run = None
    file_digest._digests = None


def _recover(run: Run) -> None:
    # What the command line does before every install and uninstall (installer/runtime/cli.py).
    printer = run.printer
    recover_pending_system_optimization(paths=printer.paths, manifest=printer.manifest, reporter=run.reporter,
                                        input_stream=io.StringIO(), environ=printer.env, run=run.host,
                                        urlopen=run.urlopen())


def install(run: Run) -> None:
    """`./install.sh --yes` as the operator runs it: system optimizations on, automatic updates as they were."""
    new_process()
    _recover(run)
    printer = run.printer
    run_install(printer.paths, printer.manifest, run.reporter, urlopen=run.urlopen(), environ=printer.env,
                system_options=SystemOptimizationCliOptions(), auto_updates=False, run=run.host)


def uninstall(run: Run) -> None:
    """`./install.sh --uninstall`, answering yes."""
    new_process()
    _recover(run)
    printer = run.printer
    compatibility = load_supported_upgrade_sources(REPO_ROOT / "installer/supported_upgrade_sources.yaml")
    run_uninstall(printer.paths, printer.manifest, compatibility, run.reporter, input_stream=io.StringIO("Y\nY\n"),
                  urlopen=run.urlopen(), environ=printer.env, run=run.host)


OPERATIONS: dict[str, Callable[[Run], None]] = {"install": install, "uninstall": uninstall}


@dataclass(frozen=True)
class Scenario:
    operation: str
    printer: str
    start: str
    run: Callable[[Run], None]
    next_run: Callable[[Run], None]
    firmware: str | None = None
    # What finishes a printer whose next run refused, as the refusal says (S1.5).
    recovery: Callable[[Run], None] = install
    flashes_boards: bool = False
    boot_hooks: dict = field(default_factory=dict, hash=False, compare=False)

    @property
    def id(self) -> str:
        return f"{self.operation}-{self.printer}-{self.start}"

    @property
    def firmware_version(self) -> str:
        return self.firmware or FIRMWARE[self.printer]


def scenarios() -> list[Scenario]:
    return [
        Scenario(operation="install", printer="max4", start="stock", run=install, next_run=install),
    ]


def by_id(scenario_id: str) -> Scenario:
    for scenario in scenarios():
        if scenario.id == scenario_id:
            return scenario
    raise KeyError(f"No scenario {scenario_id!r}; the scenarios are {', '.join(s.id for s in scenarios())}")
