## Why

The maintainer ranks the risks in this order:

1. never leave a printer that can't start or can't be recovered;
2. never fail a print;
3. everything else, such as the UI.

The maintainer waived "fix a problem someone has seen" for this change. Its checks are meant to stop the next failure, not one already reported. The evidence that the failures keep coming is still below.

**Rank 1.** Of 17 install, update, and recovery bugs fixed between 2026-11-13 and 2026-12-12, 3 came from an interrupted run (#342, #390, #604) and about 8 from the state a printer was in before a run (#439, #445, #531, PR 534, #565, PR 610, and others). The rest were:

- an earlier release's updater reading a newer release (PR 521, then 4e529ebc, four days apart);
- a changed `qidi` password (#357, 13cf3445, PR 646);
- a command that failed partway (PR 527).

About 39 000 lines landed in `installer/runtime/` and `installer/system/` since 2026-11-01, so new write sites keep arriving.

A review of today's code found four windows where a power cut strands the printer:

- Auto-update and Update now unpack a release and swap it into `~/valve-oil` without flushing it (`auto_update.py`, `qidi_package.exchange_paths`). A cut in the next ~30 s can leave empty files. An empty `auto-update.sh` exits 0, so updates stop silently. Install, uninstall, and Update now from Valve Oil UI also run from that folder and fail, and only a USB or SSH install recovers the printer.
- The USB launcher removes `~/valve-oil` and moves the new one in, with no `sync` (`installer/usb/launch.sh`).
- `bootstrap.copy_bundle` renames twice with no flush.
- The name migration moves `tltg-optimized-macros/` before it rewrites `printer.cfg`'s include. A cut between the two boots Klipper without Valve Oil's macros.

Today's power-cut test (`installer/tests/lifecycle/test_power_cut_recovery.py`) ends the process with `os._exit`, which keeps every write the kernel hadn't flushed. It can't find any of these. The installer also takes a different path under the tests' fake root than on a printer in about 50 places, including the `/sbin` repair. Under test it writes from Python. On a printer it runs `sudo install`, `mv`, `ln`, and `dd`, which the fakes don't carry out. So the tests check code a printer never runs.

**Rank 2.** A bug that reaches a print shipped about every day or two in the same weeks, mostly in Box flows. Of 24 fixed, 10 came from the state a flow started in and 4 from the order things happened. Examples:

- QIDI's drying turned the Box motors during a probe (#381, #443).
- A spare slot filled mid-print drained the toolhead queue (#687).
- `AUTO_RELOAD_FUNC` ran before the toolhead runout read the backup order (#722).
- Unload after a print homed Z onto the part (#563).
- `enable_box` with no Box paused the print (#464).

The G-code flow harness runs Valve Oil's real macros, but its reactor runs no timer while another one waits. A print from the SD card runs inside one timer, so no background actor ever runs during a print in a flow test. On dev at 59925c84, an Orca print start skipped 55–150 due timers. `vo_motors_off` and `vo_box_spool_roll` aren't loaded at all, and the Max 4's closed-loop watch fails on every tick because a stand-in lacks `get_status`. The errors are only logged.

The Rust services also promise, in installer-core's "Nothing Valve Oil runs ends a print", that `scripts/check_print_disruption.py` checks them. It scans only Python.

## What Changes

- **Bundle and migration fixes.** Each place that puts a bundle in `~/valve-oil` (auto-update, Update now, `install-latest.sh`, the USB launcher, `bootstrap.copy_bundle`) unpacks beside the old one, flushes it with one sync, swaps it in with one exchange, and flushes the folder. The shell launchers call that same Python step. The name migration includes both macro folders while it moves them. The USB hand-off flushes what it copies and the sudoers clean-up rule.
- **Power-cut fixes the checks found.** Every host file a guarded patch, a rollback, or an uninstall writes or puts back is flushed before the next step. The host journal names every change an install made until the installed state that records them is saved. Enabling and disabling the VO screen is flushed, so a power cut leaves one touchscreen app. QIDI's update folder is flushed before it is renamed into place. A restore swaps the config folder in with one exchange. Valve Oil's fast `SAVE_VARIABLE` flushes before it renames, and before Klipper's own save the installer keeps a flushed copy of the variables that the next run puts back. A cut while an update renames earlier paths, or while a rollback runs, is finished by the next run. The Rust services flush the settings, time zone, clock, job records, and SSH console files they replace.
- **Uninstall without an installed state.** Restore keeps the record of Valve Oil's host changes beside the config folder. After a restore of a backup from before the install, or a power cut once uninstall removed the installed state, uninstall undoes the host changes that record names instead of saying `Nothing to uninstall.` A stopped uninstall no longer leaves Klipper unable to start, and the next run removes what it left.
- **Operator commands during a print.** While a print runs or is paused, the printer refuses the operator's homing, probing, leveling, and QIDI's calibrations, and while it runs also a park, nozzle cleaning, a cut, `G91`, and a `G92` that sets X, Y, or Z. It refuses `SDCARD_RESET_FILE`, QIDI's `TRY_INTO_EXTRUDER`, `FILAMENT_IN_OUT_HOTEND`, and `TOOL_CHANGE_START`, a tool change to a tool on no connected Box, and `RESUME_PRINT` with no filament at the toolhead. Valve Oil's moves to the chute, its wipes, a cancel's park, and a resume put back absolute moves and print start's frame first. A QIDI same-slot tool change left without its end is ended at the next print start or cancel.
- **QIDI's power-loss resume.** Valve Oil holds the G-code lock while the resume restores the printer, runs `on_error_gcode` when the restore fails, and restarts no earlier than the first layer once the record is past it.
- **Other fixes the ordering check found.** QIDI's `WIPE_NOZZLE_DROP` moves to the chute first, and `TEST_STREAM_DELAY` comes forward of the rear windows first. The cancel's part fan and the end-of-print exhaust read the printer when their timers run. A bed soak that ends because a target changed turns off the other heaters it turned on.
- **Tests run the printer's code.** The installer's fake-root branches go. The tests' stand-ins for `sudo`, `install`, `mv`, `ln`, `rm`, `cp`, `dd`, `sync`, `dpkg`, and `systemctl` carry the command out inside the fake root and record what it changed.
- **Power cuts lose what wasn't flushed.** A crash-point check runs each lifecycle operation on each printer from each start state, cuts power before each change it makes, drops everything not yet on disk, boots the fake printer, runs the next run, and checks the rank-1 properties. The operations are install, which is also a manual update, the hourly update, Update now, uninstall, restore, the USB install, the name migration, and the QIDI firmware update. It also runs each operation once with each command failing, and runs an uninstall after each case to compare the printer with the same printer had Valve Oil never been installed.
- **Start states operators reach.** There are eight. They are stock, this release, a tltg-era install, a QIDI update over Valve Oil, an earlier USB drive after a QIDI update, an operator's link in the config folder, a changed `qidi` password, and a Q2 that refuses `sudo` to `qidi`. Earlier releases' updaters run over this bundle, through `test_installer_compatibility`, in the same check.
- **Flow tests run background timers.** The harness runs a timer that comes due while another one waits, as Klipper does, hands the G-code lock to its first waiter, and loads every module an install loads. A harness error a test doesn't expect fails the test.
- **Ordering check.** It runs the print, Box, and calibration flows on each printer from the start states operators begin them in. At each point where something could arrive on the printer, it injects one event and checks the rank-2 properties. The event can be a timer or handler the printer registered, an operator command sent as Moonraker sends it, a sensor, or a failure. QIDI's own background work goes into `qidi.py`'s stand-ins, so the check can reorder it. A case's result is the same in a full run and in its replay.
- **Background actors say what they check.** Each timer, delayed G-code, or callback that moves, heats, or acts on a print carries a `# vo-actor:` line saying what it waits for. A static check fails one without it.
- **The print-disruption scan covers Rust.** `scripts/check_print_disruption.py` scans `rust/vo-services/src/` and `rust/crates/` with the same rule.
- **Properties and where the check runs.** `openspec/contracts/safety/` holds the properties, the start states and operations, the reviewed list of unreached call sites, and the counterexamples whose fixes are still landing. `scripts/check_safety.py` runs as the `safety` check in `scripts/check_changed.py` on the contributor's machine, and `.github/workflows/safety-deep.yml` runs the deep run when started by hand. CI skips it and no release waits on it until the full matrix fits a CI job. Shipped bugs are put back one at a time and must fail it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `installer-core`: a power cut at any point of a lifecycle operation leaves the printer able to start, update, and uninstall, and the installed bundle is always one whole release.
- `klipper`: Valve Oil's background actions wait for what the printer is doing.
- `pause-cancel-and-resume`: QIDI's power-loss resume holds other commands off while it restores and doesn't run the start G-code over the part. `RESUME_PRINT` waits for filament, and `SDCARD_RESET_FILE` can't end a print.
- `qidi-box-filament`: the operator's tool change to a tool on no connected Box and the operator's `TOOL_CHANGE_START` are refused during a print, and a tool change left without its end is ended.
- `motion-and-hardware`: QIDI's chute wipe and stream delay sweep start clear of the rear.
- `bed-probe-and-diagnostics`: a bed soak that something else takes over turns off the other heaters it turned on.

## What this leaves out

- **Host stalls and timing**, such as a slow main loop or a full Box move queue (#648, #714, #718). They aren't orderings.
- **QIDI behavior the stand-ins get wrong** (#663). The real-module harness that checks the stand-ins needs QIDI's binaries and stays off CI. Each behavior it finds goes into `qidi.py` with a test.
- **QIDI's Klipper.** The harness runs Valve Oil's Klipper, the default.
- **A crash-point framework for Rust.** The Rust services' host writes are atomic and are reviewed in their changes. This change flushes the ones that lacked it.
- **The resonance sweep, Shake&Tune, and phase correction.** They measure through the accelerometer or the closed-loop drivers' encoders, which the harness has no stand-ins for.
- **Shipped bugs the stand-ins can't express.** The contract README and the regression modules list them with the reason.
- **Properties outside the two ranks**, such as the part fan (#674) or Z offset drift (#575). Their flow tests stay.
- **The safety check in CI and before a release.** The full matrix doesn't fit a CI job yet, so it runs locally and by hand until it does. That speed work is its own change.

## Impact

- Operators get the fixes above, listed in `CHANGELOG.md` under 26.12.15.1, with `docs/print-start.md`, `docs/fixes.md`, `docs/install.md`, `docs/troubleshooting.md`, and `docs/under-the-hood.md` updated.
- `installer/runtime/` and `installer/system/` lose their fake-root branches, and gain `bundle_swap.py`, the flushes, the saved-variable copy, and uninstall's run from the kept host record. `installer/usb/launch.sh`, `installer/usb/postinst`, and `installer/release/install-latest.sh` call Python for the swap and flush their copies. `rust/vo-services/` and `rust/crates/vo-common/` flush the files they replace.
- `installer/klipper/` gains the `# vo-actor:` lines and the operator-command guard in `print_guard.py`, and changes `box_flow_recovery.py`'s power-loss resume and tool change, `bed_soak.py`, and the motion, cancel, cooling, and filament macros. `installer/package.yaml` patches QIDI's `TEST_STREAM_DELAY` on every firmware.
- New `openspec/contracts/safety/`, `installer/tests/safety/`, `scripts/check_safety.py`, `scripts/check_actors.py`, and `.github/workflows/safety-deep.yml`. `installer/tests/gcode_flow/` gains greenlet timers, an injection hook, and QIDI's background work in `qidi.py`, and `installer/tests/host/` gains the root command stand-ins.
- `scripts/check_changed.py`, `scripts/check_print_disruption.py`, `scripts/run_installer_core_tests.py`, `.github/workflows/check-changed.yml`, `.github/CODEOWNERS`, `AGENTS.md`, `openspec/config.yaml`, `openspec/contracts/README.md`, `openspec/contracts/gcode-paths/`, `openspec/observations/qidi-platform.md`, and `installer/tests/README.md`.
- The specs `installer-core`, `klipper`, `pause-cancel-and-resume`, `qidi-box-filament`, `motion-and-hardware`, and `bed-probe-and-diagnostics`.
