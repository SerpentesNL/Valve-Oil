## Context

See proposal.md for why. This change replaces `add-exhaustive-safety-checks` and `add-ordering-checks`. Facts on dev at 59925c84 that shape it:

- **Root file system.** The root file system is ext4 with `commit=5,delalloc,auto_da_alloc`. A file replaced by rename without `fsync` came back empty after a reset on a Max 4 (`openspec/observations/qidi-platform.md`). `installer/runtime/fs_atomic.py` writes, fsyncs, renames, and fsyncs the folder. About 100 other writes don't go through it, many of them under `sudo`.
- **How a lifecycle run executes.** It isn't one Python process.
  - `bootstrap.run_again_as_root` restarts through `systemd-run`.
  - Auto-update and Update now run `sh install.sh` as a child process.
  - `bootstrap.start_root_helper` forks a helper that runs every privileged command.
  - The shell launchers (`installer/usb/launch.sh`, `installer/usb/postinst`, `installer/release/install-latest.sh`) replace the bundle themselves.
  - `qidi_package.exchange_paths` swaps folders with `renameat2` through ctypes.
- **Fake-root branches.** `_is_fake_root`, `real`, and `fake` branches appear about 30 times in `system_optimizations.py`, 7 in `addons.py`, 4 in `boot_path.py`, 4 in `earlier_names.py`, and 2 in `boot_logo.py`. The fake test host (`fake_host_run`) carries out `systemctl` and `mount` only.
- **Size.** One fake install records about 1 700 file changes and 738 fsyncs, and runs 72 host commands. It takes 0.42 s. Booting and loading Klipper's config takes about 1 s.
- **The flow harness's reactor.** `installer/tests/gcode_flow/hardware.py` `Reactor.advance` runs nothing while a timer waits (`_advancing`). A timer that hits the held G-code lock raises `LockBusy` and runs again from the start at a later wait, so its side effects before `run_script` happen twice. `installer/tests/klipper/test_reactor_timers.py` already drives Valve Oil's real Klipper reactor on a simulated clock.
- **Flow harness timing.** Measured on a Mac at 59925c84: building a `FlowPrinter` takes 55–60 ms, an Orca print start 6–8 ms without a Box and 14–16 ms with one, and `fork()` and exit 2 ms. A print start has 57 waits without a Box and 127–138 with one. Each printer registers 370–410 commands. The serial `gcode_flow` suite takes about 100 s. CI `core-tests` takes about 2.5 min.
- **Klipper modules.** `installer/klipper/extras/` holds 59 modules. About 15 act on the printer from their own timers or callbacks, and so do 3 `[delayed_gcode]` sections. They check "printing" in about 13 different ways, mostly on purpose.

## Goals / Non-Goals

**Goals:**
- Check the code a printer runs, under a power-loss rule as harsh as the printer's file system.
- Run Klipper's background work in every flow test, and try every event at every point it could arrive.
- Make a new write, command, actor, or start state fail the checks until it is covered or reviewed.
- Fit the `safety` check in 10 minutes on CI at PR depth.

**Non-Goals:** see proposal.md, "What this leaves out".

## Decisions

### One way to put a bundle in place

`installer/runtime/bundle_swap.py` (stdlib only, runnable as `python3 -m` from a bare bundle) does the swap for every caller. It works in four steps:

1. Unpack or copy beside the target, in the same folder.
2. Flush every file and folder in the new tree.
3. Swap it with the target using `exchange_paths`. When there is no target, or `renameat2` isn't there, rename the target aside and the new tree in.
4. Flush the parent folder and remove the old tree.

A cut at any point leaves either the old bundle or the new one whole at `~/valve-oil`. The leftover sibling is removed by the next run. `auto_update`, `bootstrap.copy_bundle`, `install-latest.sh`, and `installer/usb/launch.sh` call it. The shell launchers run it with the printer's `python3`, which the USB and release paths already need.

The name migration writes `printer.cfg` with both includes, then moves the folder, then drops the old include. A cut anywhere leaves `printer.cfg` naming a folder that exists. `installer/usb/postinst` and the sudoers grant run `sync` after their copies. The Rust services' replace-by-rename helpers fsync the file and the folder, as `qidi_block` already does.

### The tests run the printer's path

The fake-root branches go, so the code a test runs is the code a printer runs. The test host's command runner (`installer/tests/host/`) gains stand-ins that carry out `install`, `mv`, `ln`, `rm`, `cp`, `dd`, `sync`, `chmod`, `chown`, `mkdir`, `dpkg`, `systemctl`, `systemd-run`, and `mount` inside the fake root. They map each absolute host path into it and record each change. An unknown command fails the test, as `qidi.py`'s `_unmodelled` does. Where a branch existed because a test can't be root, the stand-in takes the place of root. No code path exists only for tests, except the path mapping in the stand-ins.

### Power-loss rule

Every change is recorded with its call site:
- Python's audit hook sees `open` for writing, `os.rename`, `os.remove`, `os.rmdir`, `os.mkdir`, `os.symlink`, `os.link`, `os.chmod`, `os.chown`, `os.truncate`, `os.utime`, and `shutil.*`.
- The stand-ins record each command's changes.
- `os.fsync` and the `sync` stand-in record flushes.
- `exchange_paths` records its swap.

The single rule: at a cut, everything not flushed is lost. A file whose data wasn't fsynced since it changed becomes empty. A rename, link, or removal whose folder wasn't fsynced is undone. A partition write not flushed leaves its old bytes. The rule applies to every printer.

### Crash-point check

`installer/tests/safety/crash.py` runs a scenario once to list its changes. Then each worker runs the operation once more and stops at each cut point it reaches that no other worker took. There the recorder builds what the power-loss rule leaves into a copy, without touching the run, and the copy takes the root's place while a child judges it. The run then carries on. A cut whose copy is the same printer as one already judged takes that one's result, and so does an uninstall from the same printer. The child:

1. boots, running what Valve Oil leaves enabled: the firmware-update resume, the THR rescue and boot catch, the host-reboot follow-up, the boot animation and its hold marker, the VO screen check, the Klipper launcher for real, and the auto-update tick if one is due;
2. loads Klipper's configuration through the gcode_flow config loader under the Klipper the launcher chose;
3. checks Moonraker's configuration and the touchscreen app's files;
4. runs the scenario's next run;
5. checks the rank-1 properties.

**Cut points.** PR depth cuts once at the first and last change made from each distinct call stack, and before each flush. This keeps a loop that writes 300 files to two cuts. The deep run cuts before every change, and again at every point of the recovery that follows.

**Failures.** Each scenario also runs once per command with that command failing, and checks the same properties after the next run.

**Start states.** `openspec/contracts/safety/start-states.yaml` lists the start states. Each names a fixture builder in `installer/tests/safety/start_states.py`. A start-state kind that the start-state builder can't build fails the check, so a new kind needs a builder.

**Earlier updaters.** `installer/tests/lifecycle/test_installer_compatibility.py` runs each earlier release's updater over this bundle, and the `safety` check runs it.

**Unreached call sites.** An AST scan of `installer/runtime/` and `installer/system/` lists every call that can change the printer. The crash runs record which call sites they reached. A call site no scenario reaches fails unless `openspec/contracts/safety/unreached.yaml` lists it with a reason.

### Flow tests run background timers

The harness keeps its own reactor, which models MCU time and the stand-ins' clocks. When a timer waits, the reactor runs every other timer that comes due during the wait, nested, as Klipper's greenlets would. A timer that needs the G-code lock while a command holds it waits as a greenlet does, without running again from its start. The order of due timers follows the klipper spec's "Valve Oil's Klipper keeps Klipper's timer order".

The harness loads every module an install loads on that printer, including `vo_motors_off` and `vo_box_spool_roll`. Every stand-in an actor reads has the status it reads. An exception from a timer or handler fails the test unless the test expects it.

A flow test that fails with timers on is a counterexample. It is fixed in this change, or listed in `openspec/contracts/safety/known.yaml` with an issue.

### Ordering check

`installer/tests/safety/ordering.py` runs each flow once and records its injection points:
- each wait, for timers and handlers that don't send G-code;
- each boundary between top-level commands, for commands, sensors, and actors that send G-code;
- both, for failures.

At each point it forks a child that injects one event, finishes the flow, and checks the rank-2 properties after each step. A child stops once its state matches the uninjected run's state at the same step.

The events come from the running printer, not from a list:
- every timer, event handler, and `[delayed_gcode]` the printer registered, QIDI's stand-ins included;
- every command an operator can send, meaning registered commands and Valve Oil's macros that don't start with `_` and aren't earlier names, and that change something in some phase when sent on an idle, homed, printing, and paused printer;
- runout, a Box connecting or disconnecting, and the Box inlet and toolhead sensors changing;
- a Klipper error at that command, a Klipper restart, and a power cut followed by QIDI's power-loss resume.

**Flows.** On each printer the harness covers:
- start print;
- tool changes with and without a Box;
- runout and resume;
- pause, cancel, and end print;
- power-loss resume;
- Box load, unload, cut, eject, and a timed heat across a print's end;
- bed soak;
- probe test;
- resonance sweep, Shake&Tune, and phase correction;
- the idle timeout and motors-off timer.

**Start states.** These are:
- no Box;
- a Box in use;
- a Box with Use QIDI Box off;
- `enable_box` with no Box;
- an external spool with a Box;
- filament at the toolhead or not;
- the toolhead at the chute;
- after an error cancel;
- motors off with a part on the bed;
- a paused print, including one a Klipper restart left.

**Bounds.** PR depth injects one event and prunes points by a coarse state:
- flow phase;
- homed axes;
- heater targets;
- `print_stats` and `pause_resume`;
- the Box's state;
- saved variables;
- each actor's own status.

The deep run injects two events, where the second is not an operator command, and uses the full state, positions included.

### QIDI's background work in the stand-ins

`qidi.py` gains QIDI's drying timer, which turns each slot with `RUN_STEPPER` every 300 s when `box_heat` doesn't take the drying commands. It also gains the `AUTO_RELOAD_FUNC` watch that runs on a Box runout. Both register as timers, so the ordering check injects them like any actor. Their shape comes from `openspec/observations/qidi-box/` and the real-module harness notes already in `qidi.py`.

### Background actors say what they check

A timer, `[delayed_gcode]`, `reactor.register_callback`, or state-event handler in `installer/klipper/` that moves, heats, sets a fan or pin, or sends `PAUSE`, `RESUME`, or `CANCEL_PRINT` carries a `# vo-actor: <what it waits for>` comment at its registration. `scripts/check_actors.py` fails one without it.

The ordering check also fails when a timer or handler it found at runtime comes from a module whose registration lacks the comment. The static and runtime views then check each other. A shared "is printing" helper isn't added, because the actors' checks differ on purpose.

### Properties

`openspec/contracts/safety/properties.yaml` holds them, with a README in plain words. Each property names the stand-ins it rests on.

**Rank 1: the printer can start and be recovered.**
- **S1.1 Boots.** The boot-path links and `/sbin/init` are as installer-core's boot check requires. Every unit Valve Oil enabled names files that exist and parse. The boot partition holds QIDI's bytes or Valve Oil's verified bytes.
- **S1.2 Klipper starts.** `printer.cfg`, its includes, and every section load under the Klipper the launcher picks. Valve Oil's macros load when Valve Oil's include is present.
- **S1.3 Moonraker and the screen start.** Moonraker's configuration parses with its components present. The chosen touchscreen app is enabled with its files whole. Nothing an earlier boot left holds the screen.
- **S1.4 Operator data is kept.** Saved variables, the `SAVE_CONFIG` block, operator config sections and links, and Box slot data are kept, or migrated as documented.
- **S1.5 Recoverable.** `~/valve-oil` holds one whole release. The next install, uninstall, or restore finishes, or refuses naming a documented recovery that finishes.
- **S1.6 Back to stock.** Uninstall from any reached state leaves what uninstall promises.
- **S1.7 Boards.** From a board's first erase to its verify, a flash record and an enabled rescue path exist.
- **S1.8 Reachable.** Network configuration and SSH are as before.

**Rank 2: Valve Oil doesn't fail a print.**
- **S2.1 One mover.** No actor moves the toolhead, extruder, or a Box motor while another flow uses it, or while the printer homes or probes. Listed exceptions apply.
- **S2.2 In bounds.** Moves stay in the printer's travel and out of its rear windows (`installer/tests/printer_geometry.py`), and X and Y move only when homed.
- **S2.3 Filament leaves only in the print or at the chute.**
- **S2.4 Heat ends.** After a cancel, error, or stop, the nozzle heater ends off or at the cancel cooldown's hold. No heater stays on without an owner.
- **S2.5 No shutdown.** No ordering makes Klipper shut down or raise an internal error.
- **S2.6 Hands off a print.** Background actors don't start, pause, resume, or end a print, except the listed safety stops.
- **S2.7 Print order.** A print's moves run in file order, none dropped or repeated, except in cancelled objects, across pause, filament change, and power-loss resume.
- **S2.8 Resume where it paused.** The first move after a resume starts at the print's height with filament at the toolhead.
- **S2.9 No Z onto a part.** Between a print's first layer and the next print's start, no flow or background actor homes or probes Z, except the operator's own command.

**Exceptions, each with its reason:**
- `box_spool_roll` turns empty slots during a print on its own motion queue.
- The step-loss monitor's pause, cancel, and recover.
- The pause timeout's cancel.
- Box flow safety stops.
- `cancel_probing`.
- `motors_off` when idle.

Where `installer/tests/gcode_flow/checks.py`, `installer/tests/klipper/test_macro_contract.py`, or a `gcode-paths` contract states a rule a property now owns, such as purging only at the chute, the rule stays there. The contract keeps a command's order inside a branch, and the property checks it across orderings. The property names that check, so the rule is stated once.

### Shipped bugs as regressions

Each regression is a patch under `installer/tests/safety/regressions/` with the property it must break. `check_safety.py` applies each to a temporary copy and expects that property to fail.

Rank 1:
- the three 26.11.18.2 strandings;
- #390;
- #445;
- `/sbin` replaced;
- #604;
- #531;
- PR 439;
- #565;
- PR 527;
- the four bundle and migration windows this change fixes.

Rank 2:
- `box_heat` not taking QIDI's drying;
- a runout from an unload handled after the cancel;
- the `FLOW_STOP` deadlock;
- #366;
- #452;
- #563;
- #655;
- #687;
- #722.

A bug the stand-ins can't express is listed in the contract README with the reason.

### Known counterexamples

`openspec/contracts/safety/known.yaml` lists a counterexample whose fix isn't in this change, with its replay id and issue. The check warns on it. The check fails when a listed counterexample stops happening, so the entry goes with the fix.

### Checks and gates

`scripts/check_safety.py` runs the crash-point check, the ordering check, the regressions, the unreached scan, and `test_installer_compatibility`. It takes `--deep`, `--replay <id>`, `--printer`, and `--shard K/N`.

`scripts/check_changed.py` adds two checks:
- `safety` runs `check_safety.py` on its own runner. Its paths are `installer/`, `config/`, `klipper/`, `orcaslicer_gcode/`, `qidistudio_gcode/`, `openspec/contracts/safety/`, and the safety scripts.
- `print-disruption` runs `check_print_disruption.py` and `check_actors.py`. Its paths are `installer/runtime/`, `installer/system/`, `installer/klipper/`, `rust/`, and the two scripts. The scan leaves `run_installer_core_tests.py`, which doesn't run for Rust changes.

The PR-depth `safety` job splits by printer if it passes 10 minutes.

`.github/workflows/safety-deep.yml` runs `--deep` split by printer and into shares of each printer's crash cuts and command failures and its ordering flow runs (`--shard`), on `workflow_dispatch` and when called by `publish-release-installer.yml` before it builds. The release stops when the deep run fails. The dispatch run never publishes.

CODEOWNERS covers:
- `openspec/contracts/safety/**`;
- `installer/tests/safety/**`;
- `installer/release/*.sh`;
- `installer/usb/*`.

`AGENTS.md`'s "Safety comes first" rule gains where the properties live, and says to fix the code when a safety check fails rather than weaken a property or add a known entry. `openspec/config.yaml` names `openspec/contracts/safety/` in `context`.

Each failure names:
- the property, in its plain sentence;
- the operation, start state, and cut or injected event, with source lines;
- what the next boot and run did;
- the replay command.

## Risks / Trade-offs

- **[A stand-in is wrong, so a property passes that would fail on the printer]** → Each property names the stand-ins it rests on. Observations, `box_trace`, and the real-module harness keep checking them, and the docs never say a pass means safe on hardware.
- **[Removing the fake-root branches changes printer code]** → Only the test branch is removed. The printer branch is unchanged, and the stand-ins now run it under every existing test.
- **[CI time]** → PR-depth cut points by call stack, coarse ordering states, forking, and a split by printer. The full matrix runs before a release.
- **[The first runs find counterexamples]** → They are fixed here or listed in `known.yaml` with an issue.
- **[Timers in flow tests slow the suite]** → The PR records the suite's time before and after.

## Migration Plan

It is one PR. Nothing reaches operators except the bundle, migration, USB, and Rust flush fixes, which get a changelog line and a version. To roll back, revert the PR.
