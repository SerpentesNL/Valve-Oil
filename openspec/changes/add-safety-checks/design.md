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
- Fix what the checks find, or list it in `known.yaml` for the maintainer.

**Non-Goals:** see proposal.md, "What this leaves out".

## Decisions

### One way to put a bundle in place

`installer/runtime/bundle_swap.py` (stdlib only, runnable as `python3 -I` from a bare bundle) does the swap for every caller. It works in four steps:

1. Move or copy the new tree beside the target, in the same folder.
2. Flush everything with one `sync`. Each fsync on the printer's ext4 forces a journal commit, and the bundle has about a thousand files.
3. Swap it with the target using `exchange_paths`. When there is no target, or `renameat2` isn't there, rename the target aside and the new tree in.
4. Flush the parent folder and remove the old tree.

A cut at any point leaves either the old bundle or the new one whole at `~/valve-oil`. The leftover sibling is removed by the next run. `auto_update`, `bootstrap.copy_bundle`, `install-latest.sh`, and `installer/usb/launch.sh` call it. The shell launchers run it with the printer's `python3`, which the USB and release paths already need.

The name migration writes `printer.cfg` with both includes, then moves the folder, then drops the old include. Klipper takes an include glob that matches no file, so the macros load from whichever folder is whole. `installer/usb/postinst` and the sudoers grant run `sync` after their copies. The Rust services' replace-by-rename helpers fsync the file and the folder, as `qidi_block` already does.

### What the checks found in the installer

Each fix is in the code with its test, cut or failed where the check found it.

- **Flushes.** Every guarded host patch, and every host file a rollback or uninstall puts back, is flushed before the journal moves on. The zram swap tree is flushed before its unit can name it. QIDI's update folder and Valve Oil's copy of it are flushed before they are renamed into place.
- **The host journal.** It names every change an install made until the installed state that records them is saved. A cut before then rolls the whole install's host changes back at the next run, and one after it only clears the journal. Removing earlier releases' folders waits until the state is saved.
- **One touchscreen app.** The VO screen counts as installed only once its unit is enabled. Each enable and disable is flushed in an order that leaves exactly one app at any cut.
- **Restore.** It swaps the config folder in with one exchange. Where the kernel can't exchange, the two renames go without a flush between, and the next restore puts a lost folder back.
- **Finishing a stopped run.** A rollback finds a file already back at what an earlier change of it found and undoes that change with it. A content file that still records an earlier name counts as an earlier name, so the next run finishes the rename.

### Saved variables

Klipper's `SAVE_VARIABLE`, QIDI's included, rewrites `saved_variables.cfg` in place without fsync. Before the installer saves through it, it keeps the file as it is and the values it saves, flushed, in `~/printer_data/.vo_saved_variables_before_save.json`. The copy goes once the file is flushed after the save. The next install, update, or uninstall that finds the copy and a file missing any of its variables writes the file again with all of them, flushed, and restarts Klipper so it loads them. It doesn't restart Klipper during a print, and keeps the copy for a later run instead. Valve Oil's own fast `SAVE_VARIABLE` flushes its replacement before it renames it into place.

### Uninstall without an installed state

Restore keeps the record of Valve Oil's host changes, with the config patches, in `~/printer_data/.vo_system_ledger.json` beside the config folder. When uninstall finds no installed state, as after a restore of a backup from before the install or a power cut once an uninstall removed it, it runs host-only. It undoes the host changes that record names, the config patches still in place, and Valve Oil's modules that no config section names, asking the same questions as a whole uninstall. A failed command early in uninstall puts the modules back with the config, so Klipper still starts.

### The tests run the printer's path

The fake-root branches go, so the code a test runs is the code a printer runs. The test host's command runner (`installer/tests/host/`) gains stand-ins that carry out `install`, `mv`, `ln`, `rm`, `cp`, `dd`, `sync`, `chmod`, `chown`, `mkdir`, `dpkg`, `systemctl`, `systemd-run`, and `mount` inside the fake root. They map each absolute host path into it and record each change. `sudo` and `su` check the passwords the start state set. An unknown command fails the test, as `qidi.py`'s `_unmodelled` does. Where a branch existed because a test can't be root, the stand-in takes the place of root. No code path exists only for tests, except the path mapping in the stand-ins.

### Power-loss rule

Every change is recorded with its call site:
- Python's audit hook sees `open` for writing, `os.rename`, `os.remove`, `os.rmdir`, `os.mkdir`, `os.symlink`, `os.link`, `os.chmod`, `os.chown`, `os.truncate`, `os.utime`, and `shutil.*`.
- The stand-ins record each command's changes.
- `os.fsync` and the `sync` stand-in record flushes.
- `exchange_paths` records its swap.

One rule holds at a cut. Everything not flushed is lost. A file whose data wasn't fsynced since it changed becomes empty. A rename, link, or removal whose folder wasn't fsynced is undone. A partition write not flushed leaves its old bytes. The rule applies to every printer. The recorder makes no flush of its own, since the cut copy decides what a flush kept.

### Crash-point check

`installer/tests/safety/crash.py` runs each scenario once without a cut, in a child, through its boot, its next run, and an uninstall. That run lists the changes and commands, and must itself hold every property. Then each worker runs the operation once and stops at each cut point it reaches that no other worker took. There the recorder builds what the power-loss rule leaves into a copy, without touching the run, and the copy takes the root's place while a child judges it. The run then carries on to its next cut. A cut whose copy is the same printer as one already judged takes that one's result, and so do a failed command that left the same printer and an uninstall from the same printer. The child:

1. boots, running what Valve Oil leaves enabled: the firmware-update resume, the THR rescue and boot catch, the host-reboot follow-up, the boot animation and its hold marker, the VO screen check, the Klipper launcher for real, and the auto-update tick if one is due;
2. loads Klipper's configuration through the gcode_flow config loader under the Klipper the launcher chose;
3. checks Moonraker's configuration and the touchscreen app's files;
4. runs the scenario's next run, and when that run refuses, the recovery it names, which must be `./install.sh`, `./install.sh --uninstall`, or `./restore.sh`;
5. checks the rank-1 properties, then uninstalls and checks S1.6.

**Cut points.** PR depth cuts before the first and the last change made from each distinct installer call stack, and after the last change. A flush is a change, so this cuts before the first and last flush from each stack, and a loop that writes 300 files takes two cuts. The deep run cuts before every change. For each distinct recovery those cuts led to, it cuts again before the first and last change from each of the recovery's call stacks that no other recovery was cut at.

**Failures.** Each scenario also runs once per command with that command failing, the first and last from each call stack at PR depth, and checks the same properties after the next run. A command `sudo` refuses before it runs counts as the failed command.

**Back to stock.** S1.6 compares the printer after the uninstall with the start state's reference, the same printer had Valve Oil never been installed, or after a restore with the reference holding the restored backup's configuration. Uninstall may leave only what `UNINSTALL_KEEPS` in `installer/tests/safety/properties.py` lists with its documented reason, and Valve Oil's own settings in `saved_variables.cfg`.

**Operations and start states.** `openspec/contracts/safety/start-states.yaml` lists the operations and the eight start states, each start state naming its builder in `installer/tests/safety/start_states.py`. The operations are install, which is also a manual update from an installed state, the hourly update, Update now, uninstall, restore, the USB install from the launcher's unpack on, the name migration, and the QIDI firmware update. Every operation runs on every printer from every start state the printer has, except the pairs `scenarios.py` `NOT_RUN` lists with why an operator can't reach them. A start state the builders don't match fails the check, so a new one needs a builder. Each install, uninstall, and restore puts QIDI's update folder back first, as the command line does, and an install takes the touchscreen as the command line does.

**Earlier updaters.** `installer/tests/lifecycle/test_installer_compatibility.py` runs each earlier release's updater over this bundle, and the `safety` check runs it.

**Unreached call sites.** An AST scan of `installer/runtime/` and `installer/system/` lists every call that can change the printer. The crash runs record which call sites they reached. A call site no scenario reaches fails unless `openspec/contracts/safety/unreached.yaml` lists it with a reason, and a listed one that is reached fails too.

### Flow tests run background timers

The harness keeps its own reactor, which models MCU time and the stand-ins' clocks. Each timer callback runs in a greenlet, as in Klipper. When a timer waits, the reactor runs every other timer that comes due during the wait, nested. A timer that needs the G-code lock while a command holds it waits as a greenlet does, without running again from its start, and the lock goes to its first waiter when the holder lets go. The order of due timers follows the klipper spec's "Valve Oil's Klipper keeps Klipper's timer order", and `test_reactor.py` compares it with Klipper's reactor. A move or dwell waits while the queue runs more than 2.5 s ahead of the clock, as Klipper's toolhead does, so due timers run during a print.

The harness loads every module an install loads on that printer, including `vo_motors_off` and `vo_box_spool_roll`. It leaves out three that change the test process itself, `vo_klipper_health`, `vo_klipper_fixes`, and `vo_background_save_config`'s thread. Klipper's own `idle_timeout` replaces its stand-in. Every stand-in an actor reads has the status it reads. An exception from a timer or handler fails the test unless the test expects it.

A flow test that fails with timers on is a counterexample. It is fixed in this change, or listed in `openspec/contracts/safety/known.yaml` with an issue.

### Ordering check

The package `installer/tests/safety/ordering/` runs each flow twice in a parent. The first run records the coarse state at each boundary. The second runs the same way and records its injection points:
- each wait, for timers and handlers that don't send G-code;
- each boundary between top-level commands or print-file lines, for commands, sensors, and actors that send G-code;
- both, for failures.

At each point it forks a child per event that injects the event, finishes the flow, and checks the rank-2 properties after each step. A child stops with a pass once its coarse state at a boundary matches the uninjected run's at the same boundary and its event has finished. The coarse state holds the G-code coordinate frame, since G92 and relative moves change everything the print does after them.

The events come from the running printer, not from a list:
- every timer, event handler, and `[delayed_gcode]` the printer registered, QIDI's stand-ins included;
- every command an operator can send, sent through Klipper's `gcode/script` endpoint as Moonraker sends it. These are registered commands and Valve Oil's macros that don't start with `_` and aren't earlier names, and that change something when sent on an idle, homed, printing, or paused printer, or a paused Box flow. The list is kept under `build/safety-ordering/` by a hash of the code it depends on;
- runout, a Box connecting or disconnecting, and the Box inlet, hub, and toolhead sensors changing;
- a Klipper error at that command, a Klipper restart, and a power cut followed by QIDI's power-loss resume.

**Flows.** On each printer the harness covers:
- a whole print from each print start state;
- tool changes with and without a Box;
- a Box runout, an external-spool runout, and a hub runout with QIDI's auto reload;
- pause and resume, pause and cancel, and cancel;
- power-loss resume, and a resume after Klipper restarted with the print paused;
- Box load, unload, a caught unload, cut, eject, and the external spool's unload, cold and heated;
- a timed Box heat across a print's end;
- the idle timeout and motors-off timer;
- the probe test and the bed soak;
- on the Q2, its cold cut and the touchscreen's load.

The resonance sweep, Shake&Tune, and phase correction aren't run. They measure through the accelerometer or the closed-loop drivers' encoders, which the harness has no stand-ins for. `flows.py` `NOT_RUN` and the contract README's "Not covered" say so.

**Start states.** These are:
- no Box;
- a Box in use, with no filament, and with filament caught at the toolhead;
- a Box with Use QIDI Box off, and with QIDI's auto reload on;
- `enable_box` with no Box;
- an external spool with a Box;
- no filament at the toolhead;
- the toolhead at the chute;
- after an error cancel;
- motors off with a part on the bed, with and without a Box, and with the external spool.

**Bounds.** PR depth injects an event once for each context it meets, in any flow of the printer. The context is the print and pause state, homed axes, the command holding the G-code lock, the Box task's step, which heaters are on, and whether a part is on the bed, and for a timer or handler, the actor waiting at the point. The deep run injects every event at every point of every flow, one event per run, and uses the full state, positions included.

**Same result every run.** Each child is judged on its own run, as its replay is, so which child finishes first doesn't change a verdict. While the check runs a flow, `time.time()` is a fixed epoch plus the printer's simulated clock, and Python's random numbers are seeded the same in every run. The parent reads the print file's offset before each fork, and waits at each point until the children it forked there have their own copies of `printer_data`. A point on a line the print loop passes twice carries its count. A replay offers every event the point offers, as the deep run does, and the report goes by id.

### Operator commands during a print

The maintainer decided what the operator's commands may do during a print, and the safety README records it. While a print runs or is paused, `print_guard.py` refuses the operator's homing, probing, leveling, and QIDI's calibrations and screw moves, `SDCARD_RESET_FILE`, QIDI's `TRY_INTO_EXTRUDER`, `FILAMENT_IN_OUT_HOTEND`, and `TOOL_CHANGE_START`, and `RESUME_PRINT` with no filament at the toolhead. While a print runs it also refuses a park, `G27`, QIDI's nozzle cleaning and cut, `G91`, and a `G92` that sets X, Y, or Z. Paused, those still work, since `RESUME` goes back to the print and puts its frame back. A command counts as the operator's when it comes through Klipper's `gcode/script` endpoint, so the print file's commands and those a flow sends inside a command never pass through the guard. `box_flow_recovery.py` refuses a tool change the print file didn't send to a tool on no connected Box. Valve Oil's moves to the chute, its wipes, a cancel's park, and `RESUME` set absolute moves and print start's frame first. The ordering check judges the operator's commands that move the toolhead mid-print at both depths.

After a print has ended, removing the part before the operator's own command homes or probes Z is the operator's job, also a maintainer decision. `properties.yaml` records it as an S2.9 exception from the print's `PRINT_END`, or once no print is running or paused, until the next print starts. A flow or background actor that homes Z onto the part still breaks S2.9.

### QIDI's power-loss resume

`box_flow_recovery.py` holds the G-code lock while QIDI's resume homes, heats, and moves the toolhead back, so other commands wait as they wait between a print's lines. A pause or cancel that holds the lock while it waits for the print to stop gets the restore without it, so neither waits on the other. A restore that fails runs `on_error_gcode`. Once the record is past the file's first `SET_PRINT_STATS_INFO CURRENT_LAYER` line, the resume restarts no earlier than that line, so it doesn't home, probe, and prime again over the part. Otherwise it keeps QIDI's step back of 4 KiB before the recorded position. The record is taken while Klipper has seconds of moves queued ahead of the nozzle, so a restart at the recorded position would leave moves out (`openspec/observations/qidi-platform.md`, "The power-loss record and the restart point").

### QIDI's background work in the stand-ins

`qidi.py` gains QIDI's drying timer, which turns each slot with `RUN_STEPPER` every 300 s when `box_heat` doesn't take the drying commands. It also gains the `AUTO_RELOAD_FUNC` watch, which the hub button arms on a Box runout and which sends `AUTO_RELOAD_FUNC` once the print has used another 650 mm, or 550 mm on the Plus 5 and Smart 5. Both register as timers, so the ordering check injects them like any actor. Their shape comes from `openspec/observations/qidi-box/` and the real-module harness notes already in `qidi.py`.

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
- **S2.8 Resume where it paused.** The first move after a resume starts at the print's height with filament at the toolhead, judged once the print has laid plastic.
- **S2.9 No Z onto a part.** Between a print's first layer and the next print's start, no flow or background actor homes or probes Z, except the operator's own command.

**Exceptions, each with its reason:**
- `box_spool_roll` turns empty slots during a print on its own motion queue.
- The step-loss monitor's pause, cancel, and recover.
- The pause timeout's cancel.
- Box flow safety stops.
- `cancel_probing`.
- `motors_off` when idle.
- The operator's command homing Z after a print has ended.

Where `installer/tests/gcode_flow/checks.py`, `installer/tests/klipper/test_macro_contract.py`, or a `gcode-paths` contract states a rule a property now owns, such as purging only at the chute, the rule stays there. The contract keeps a command's order inside a branch, and the property checks it across orderings. The property names that check, so the rule is stated once.

### Shipped bugs as regressions

Each regression is a patch under `installer/tests/safety/regressions/` with the property it must break and the run that shows it. `check_safety.py` applies each to a temporary worktree and expects that property to fail. A rank-1 regression must also hold its property without its patch.

Rank 1, under `rank1/`:
- the three 26.11.18.2 strandings;
- #531;
- #565;
- #604;
- the bundle windows in the update and the USB launcher, and the migration window.

Rank 2, under `rank2/`:
- #174, the `FLOW_STOP` deadlock;
- #366;
- #563;
- #655;
- #722;
- `box_heat` not taking QIDI's drying;
- the power-loss restore without the G-code lock.

A bug the stand-ins can't express is listed in `NOT_EXPRESSIBLE` in `crash_regressions.py` or `ordering/regressions.py`, with the reason. For rank 1 these are `/sbin` replaced (PR #334), #390, #445, PR #439, PR #527, and the window in `bootstrap.copy_bundle`, and the contract README's "Not covered" lists them too. For rank 2 they are #228, #452, and #687.

### Known counterexamples

`openspec/contracts/safety/known.yaml` lists a counterexample whose fix isn't in this change, with its replay id and issue. The check warns on it. The check fails when a listed counterexample stops happening, so the entry goes with the fix. A shard doesn't report one as gone, since the case that shows it may be in another shard.

### Checks and where they run

`scripts/check_safety.py` runs the crash-point check, the ordering check, the regressions, the unreached scan, and `test_installer_compatibility`. It takes `--deep`, `--replay <id>`, `--printer`, `--only`, `--jobs`, `--shard K/N`, and `--gate`.

`scripts/check_changed.py` adds three checks:
- `safety` runs `check_safety.py`. Its paths are `installer/`, `klipper/`, `chelper/`, `config/`, `orcaslicer_gcode/`, `qidistudio_gcode/`, `openspec/contracts/safety/`, `scripts/check_safety.py`, and `scripts/check_actors.py`, leaving out Markdown.
- `print-disruption` runs `check_print_disruption.py`. Its paths are `installer/runtime/`, `installer/system/`, `rust/vo-services/src/`, `rust/crates/`, and the script. `run_installer_core_tests.py` no longer runs it, as it doesn't run for Rust changes.
- `actors` runs `check_actors.py`. Its paths are `installer/klipper/` and the script.

The `safety` check runs only on the contributor's machine, through `scripts/check_changed.py`. CI's `check-changed.yml` skips it. `.github/workflows/safety-deep.yml` runs `--deep` on `workflow_dispatch` only, the Max 4, Plus 5, and Smart 5 in six shards each and the Q2 in one job, and never publishes. No release waits on it. This is the maintainer's decision until the full matrix fits a CI job. A Max 4 deep ordering run forks about 275 000 children.

The goal of a PR-depth run in 10 minutes on CI, and then the CI job and the release gate, wait on speed work of their own. This change already makes the crash check judge every cut from one run of the operation and take an earlier result for an identical state, and forks ordering children for less, finding the paths each child copies once per point. Judging each ordering case on its own run, for the same result every run, cost about a tenth of a PR-depth run.

CODEOWNERS covers:
- `openspec/contracts/safety/**`;
- `installer/tests/safety/**`;
- `installer/release/*.sh`;
- `installer/usb/*`.

`AGENTS.md`'s "Safety comes first" rule names where the properties live, and says to fix the code when a safety check fails rather than weaken a property or add an exception or a known entry. `openspec/config.yaml` names `openspec/contracts/safety/` in `context`.

Each failure names:
- the property, in its plain sentence;
- the operation, start state, and cut or injected event, with source lines;
- what the next boot and run did;
- the replay command.

## Risks / Trade-offs

- **[A stand-in is wrong, so a property passes that would fail on the printer]** → Each property names the stand-ins it rests on. Observations, `box_trace`, and the real-module harness keep checking them, and the docs never say a pass means safe on hardware.
- **[Removing the fake-root branches changes printer code]** → Only the test branch is removed. The printer branch is unchanged, and the stand-ins now run it under every existing test.
- **[The check isn't in CI]** → A change that breaks a property can merge when its author skips the local run. `scripts/check_changed.py` runs it for every path it covers, and the maintainer runs the deep run by hand until the check fits a CI job.
- **[The first runs find counterexamples]** → They are fixed here or listed in `known.yaml` with an issue.
- **[Timers in flow tests slow the suite]** → Due timers run only at waits, and the toolhead waits only while its queue runs more than 2.5 s ahead of the clock, as Klipper's does.

## Migration Plan

It is one PR, released as 26.12.15.1. Operators get the fixes listed under `CHANGELOG.md`'s 26.12.15.1:
- the operator's homing, leveling, and toolhead moves refused during a print, and `SDCARD_RESET_FILE`, QIDI's `TRY_INTO_EXTRUDER`, `FILAMENT_IN_OUT_HOTEND`, and `TOOL_CHANGE_START`, a tool change to a tool on no connected Box, and `RESUME_PRINT` without filament;
- commands waiting for QIDI's power-loss resume to finish, the heaters off when it fails, and no start G-code again over the part;
- uninstall after a restore of a backup from before the install, or after a cut once uninstall removed its record;
- a stopped uninstall that leaves Klipper able to start, and the next run removing what it left;
- saved variables kept through a cut during a save;
- an update's rename of earlier names finished after a cut;
- a whole copy of Valve Oil, a whole config folder, and files that don't come back empty after a cut during an install, update, automatic update, or USB install;
- one touchscreen app after a cut;
- the Rust services' settings, time zone, clock, and job records on storage before they replace the old file;
- the part fan off after a cancel, and the exhaust fan off after its cooldown;
- QIDI's `WIPE_NOZZLE_DROP` and `TEST_STREAM_DELAY` clear of the rear, `Z_TILT_ADJUST` and `BED_MESH_CALIBRATE` leaving the chute straight forward, and a same-slot tool change left without its end ended;
- a bed soak that ends on a changed target turning off its other heaters.

To roll back, revert the PR.
