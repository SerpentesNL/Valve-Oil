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

- **Fixes.** Each place that puts a bundle in `~/valve-oil` (auto-update, Update now, `install-latest.sh`, the USB launcher, `bootstrap.copy_bundle`) unpacks beside the old one, flushes it, swaps it in with one exchange, and flushes the folder. The shell launchers call that same Python step. The name migration writes the new include before it moves the folder. The USB hand-off flushes what it copies and the sudoers clean-up rule. The Rust services flush the files they replace that a service reads when it starts.
- **Tests run the printer's code.** The installer's fake-root branches go. The tests' stand-ins for `sudo`, `install`, `mv`, `ln`, `rm`, `cp`, `dd`, `sync`, `dpkg`, and `systemctl` carry the command out inside the fake root and record what it changed.
- **Power cuts lose what wasn't flushed.** A crash-point check runs each lifecycle operation, cuts power before each change it makes, drops everything not yet on disk, boots the fake printer, runs the next run, and checks the rank-1 properties. It covers install, update, auto-update, Update now, the USB install, restore, uninstall, the name migration, and the QIDI firmware update. It also runs each operation once with each command failing.
- **Start states operators reach.** These are stock, this release, a tltg-era install, a QIDI update over Valve Oil, an operator's link in the config folder, an earlier USB drive after a QIDI update, a changed `qidi` password, and a printer that refuses `sudo` (the Q2). Earlier releases' updaters run over this bundle, through `test_installer_compatibility`, in the same check.
- **Flow tests run background timers.** The harness runs a timer that comes due while another one waits, as Klipper does, and loads every module an install loads. A harness error a test doesn't expect fails the test.
- **Ordering check.** It runs the print, Box, and calibration flows on each printer from the start states operators begin them in. At each point where something could arrive on the printer, it injects one event and checks the rank-2 properties. The event can be a timer or handler the printer registered, an operator command, a sensor, or a failure. QIDI's own background work goes into `qidi.py`'s stand-ins, so the check can reorder it.
- **Background actors say what they check.** Each timer, delayed G-code, or callback that moves, heats, or acts on a print carries a `# vo-actor:` line saying what it waits for. A static check fails one without it.
- **The print-disruption scan covers Rust.** `scripts/check_print_disruption.py` scans `rust/vo-services/src/` and `rust/crates/` with the same rule.
- **Properties and gates.** `openspec/contracts/safety/` holds the properties and the start states. It also lists counterexamples whose fixes are still landing, and call sites no scenario reaches, with reasons. `scripts/check_safety.py` runs as a `safety` check chosen by path. Shipped bugs are put back one at a time and must fail it. A deeper run happens before a release publishes and by hand.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `installer-core`: a power cut at any point of a lifecycle operation leaves the printer able to start, update, and uninstall, and the installed bundle is always one whole release.
- `klipper`: Valve Oil's background actions wait for what the printer is doing.

## What this leaves out

- **Host stalls and timing**, such as a slow main loop or a full Box move queue (#648, #714, #718). They aren't orderings.
- **QIDI behavior the stand-ins get wrong** (#663). The real-module harness that checks the stand-ins needs QIDI's binaries and stays off CI. Each behavior it finds goes into `qidi.py` with a test.
- **QIDI's Klipper.** The harness runs Valve Oil's Klipper, the default.
- **A crash-point framework for Rust.** The Rust services' host writes are atomic and are reviewed in their changes. This change flushes the ones that lacked it.
- **Properties outside the two ranks**, such as the part fan (#674) or Z offset drift (#575). Their flow tests stay.
- **Required status checks** on the ruleset. That is the maintainer's setting, and the PR description asks for it.

## Impact

- Operators get the bundle and migration fixes, with a changelog line.
- `installer/runtime/` and `installer/system/` lose their fake-root branches. `installer/usb/launch.sh` and `installer/release/install-latest.sh` call Python for the swap. `rust/vo-services/` and `rust/crates/vo-common/` flush the files they replace.
- New `openspec/contracts/safety/`, `installer/tests/safety/`, `scripts/check_safety.py`, and `scripts/check_actors.py`. `installer/tests/gcode_flow/` gains timers, an injection hook, and QIDI's background work in `qidi.py`.
- `scripts/check_changed.py`, `.github/workflows/`, `.github/CODEOWNERS`, `AGENTS.md`, `openspec/config.yaml`, `openspec/contracts/README.md`, and `installer/tests/README.md`.
