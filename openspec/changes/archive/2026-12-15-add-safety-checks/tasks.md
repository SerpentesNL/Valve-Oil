## 1. Fixes

- [x] 1.1 Add `installer/runtime/bundle_swap.py` as in design.md, flushing the new tree with one `sync`. Use it from `auto_update`, `bootstrap.copy_bundle`, `installer/release/install-latest.sh`, and `installer/usb/launch.sh`, and remove a leftover sibling on the next run. Verify with tests that a cut at each step, losing what wasn't flushed, leaves one whole release in `~/valve-oil`, and that the update check and uninstall still run from it.
- [x] 1.2 Make the name migration write both includes, move the folder, then drop the old include. Verify with a test that cuts between each step.
- [x] 1.3 Flush `installer/usb/postinst`'s copies and the sudoers grant and clean-up rule. Verify with `installer/tests/usb_harness.py` tests that the flush follows each copy.
- [x] 1.4 Make the Rust services' replace-by-rename helpers fsync the file and the folder. These are the settings, time zone, clock, job records, and SSH console files. Verify with `python3 scripts/check_vo_services.py`.
- [x] 1.5 Fix the power-cut and failed-command counterexamples the crash check found, as in design.md's "What the checks found in the installer", "Saved variables", and "Uninstall without an installed state", each with a test cut or failed where it was found.
- [x] 1.6 Guard the operator's commands during a print in `print_guard.py` and `box_flow_recovery.py`, and make Valve Oil's moves to the chute, wipes, cancel park, and resume put back absolute moves and print start's frame first, as in design.md's "Operator commands during a print". Verify with flow tests and the ordering check.
- [x] 1.7 Hold the G-code lock through QIDI's power-loss restore, run `on_error_gcode` when it fails, and restart no earlier than the first layer once the record is past it. Record what QIDI's power-loss record holds in `openspec/observations/qidi-platform.md`. Verify with `test_power_loss_resume.py` and the ordering check.
- [x] 1.8 Fix the other rank-2 counterexamples the ordering check found, the cancel's part fan, the end-of-print exhaust, QIDI's `WIPE_NOZZLE_DROP` and `TEST_STREAM_DELAY` from behind the bed, `Z_TILT_ADJUST` and `BED_MESH_CALIBRATE` from the chute, a same-slot tool change left without its end, and the bed soak's heaters after a changed target. Verify each with a flow test.

## 2. Tests run the printer's code

- [x] 2.1 Give the test host stand-ins that carry out `install`, `mv`, `ln`, `rm`, `cp`, `dd`, `sync`, `chmod`, `chown`, `mkdir`, `dpkg`, `systemctl`, `systemd-run`, and `mount` inside the fake root, record each change, check `sudo` and `su` passwords, and fail on an unknown command.
- [x] 2.2 Remove the fake-root branches from `installer/runtime/` and `installer/system/`, so tests run the printer's path. Verify with `python3 scripts/run_installer_core_tests.py`.

## 3. Crash-point check

- [x] 3.1 Add `installer/tests/safety/` with the change recorder, the power-loss rule, and their unit tests.
- [x] 3.2 Add the crash-point runner with the boot step, the next run and the recovery a refusal names, the uninstall S1.6 judges against the start state's reference, PR-depth and deep cut points, and command-failure runs. Judge every cut from one run of the operation, and take an earlier result for an identical state.
- [x] 3.3 Add `openspec/contracts/safety/start-states.yaml` with the operations and the eight start states and their builders, and run every lifecycle operation on every printer from every start state it can reach. Verify with a test that each operation, printer, and start state is in the run list.
- [x] 3.4 Add the unreached call-site scan and `openspec/contracts/safety/unreached.yaml`, with each unreached site's reason and the gate on. Verify that a scratch write added to `installer/runtime/runner.py` fails with its line.
- [x] 3.5 Add the rank-1 regressions from design.md, and list those the stand-ins can't express with the reason. Verify that each fails on its property and passes without it.

## 4. Flow tests run background timers

- [x] 4.1 Run the gcode_flow reactor's timers in greenlets, so timers that come due while one waits run nested, a timer waits on the G-code lock without running again from its start, and the lock goes to its first waiter. Make the toolhead wait for its queue as Klipper's does. Verify with `test_reactor.py` against Klipper's reactor.
- [x] 4.2 Load every module an install loads in the harness, give each stand-in the status an actor reads, and fail a test on a timer or handler exception it doesn't expect. Fix each flow test this fails. Verify with `python3 scripts/run_installer_core_tests.py`.
- [x] 4.3 Add QIDI's drying timer and `AUTO_RELOAD_FUNC` watch to `qidi.py`. Verify with flow tests that the drying turns run only with `box_heat`'s takeover removed.

## 5. Ordering check

- [x] 5.1 Add the ordering check as the package `installer/tests/safety/ordering/`, with the flows, start states, events, bounds, and same result every run in design.md, and its command line with `--replay`. Run the probe test and the bed soak, and list the resonance sweep, Shake&Tune, and phase correction as not run with the reason. Verify with `test_ordering.py` that a case's result matches its replay.
- [x] 5.2 Add the rank-2 property checks and the runtime actor check. Verify that a scratch macro moving X during a probe fails S2.1 with its source line.
- [x] 5.3 Run every flow on every printer the harness covers, add the rank-2 regressions, and list those the stand-ins can't express with the reason. Verify that each regression fails on its property.

## 6. Static checks

- [x] 6.1 Extend `scripts/check_print_disruption.py` to `rust/vo-services/src/` and `rust/crates/`, matching `systemctl` passed through a variable and arguments in a separate list, with the exceptions in the script and their reasons. Verify that a scratch `systemctl restart klipper` without `ensure_no_print` fails with its line, and that the tree passes.
- [x] 6.2 Add `scripts/check_actors.py` and a `# vo-actor:` line on each background actor in `installer/klipper/`. Verify that a scratch timer sending `G1` without the line fails and names the module.

## 7. Contract, gates, and docs

- [x] 7.1 Write `openspec/contracts/safety/README.md`, `properties.yaml`, and `known.yaml`, with the maintainer's decisions on operator commands and the shipped bugs no regression puts back. Add the Safety section to `openspec/contracts/README.md`, and a section on adding a scenario, a start state, a stand-in, or a regression to `installer/tests/README.md`.
- [x] 7.2 Add `scripts/check_safety.py` with `--deep`, `--replay`, `--printer`, `--only`, `--jobs`, `--shard`, and `--gate`, and the `safety`, `print-disruption`, and `actors` checks in `scripts/check_changed.py`. Skip `safety` in `check-changed.yml`, so it runs locally until it fits a CI job. Verify with `python3 scripts/check_changed.py --plan` on a change under `rust/` and one under `installer/klipper/extras/`.
- [x] 7.3 Add `.github/workflows/safety-deep.yml`, run by hand in shards, and update CODEOWNERS, `AGENTS.md`, and `openspec/config.yaml` as in design.md.
- [x] 7.4 Bump the version to 26.12.15.1, add the CHANGELOG.md lines for the fixes operators see, and update `docs/print-start.md`, `docs/fixes.md`, `docs/install.md`, `docs/troubleshooting.md`, and `docs/under-the-hood.md`.
- [x] 7.5 Sync the specs, archive the change, and run `python3 scripts/check_changed.py`.
