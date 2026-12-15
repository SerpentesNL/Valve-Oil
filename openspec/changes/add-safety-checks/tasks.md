## 1. Fixes

- [ ] 1.1 Add `installer/runtime/bundle_swap.py` as in design.md. Use it from `auto_update`, `bootstrap.copy_bundle`, `installer/release/install-latest.sh`, and `installer/usb/launch.sh`. Remove a leftover sibling on the next run. Verify with tests that a cut at each step, losing what wasn't flushed, leaves one whole release in `~/valve-oil`, and that the update check and uninstall still run from it.
- [ ] 1.2 Make the name migration write both includes, move the folder, then drop the old include. Verify with a test that cuts between each step.
- [ ] 1.3 Flush `installer/usb/postinst`'s copies and the sudoers grant and clean-up rule. Verify with `installer/tests/usb_harness.py` tests that the flush follows each copy.
- [ ] 1.4 Make the Rust services' replace-by-rename helpers fsync the file and the folder. These are the settings, time zone, clock, job records, and SSH console files. Verify with `python3 scripts/check_vo_services.py`.

## 2. Tests run the printer's code

- [ ] 2.1 Give the test host stand-ins that carry out `install`, `mv`, `ln`, `rm`, `cp`, `dd`, `sync`, `chmod`, `chown`, `mkdir`, `dpkg`, `systemctl`, `systemd-run`, and `mount` inside the fake root, record each change, and fail on an unknown command.
- [ ] 2.2 Remove the fake-root branches from `installer/runtime/` and `installer/system/`, so tests run the printer's path. Verify with `python3 scripts/run_installer_core_tests.py`.

## 3. Crash-point check

- [ ] 3.1 Add `installer/tests/safety/` with the change recorder, the power-loss rule, and their unit tests.
- [ ] 3.2 Add the crash-point runner with the boot step, the next run, the rank-1 property checks, PR-depth and deep cut points, and command-failure runs. Verify on a Max 4 install from stock.
- [ ] 3.3 Add `openspec/contracts/safety/start-states.yaml` and its builders, and run every lifecycle operation on every printer from every start state. Verify that each operation, printer, and start state is in the run list.
- [ ] 3.4 Add the unreached call-site scan and `openspec/contracts/safety/unreached.yaml`. Verify that a scratch write added to `installer/runtime/runner.py` fails with its line.
- [ ] 3.5 Add the rank-1 regressions from design.md. Verify that each fails on its property and passes without it.

## 4. Flow tests run background timers

- [ ] 4.1 Make the gcode_flow reactor run timers that come due while one waits, nested, and let a timer wait on the G-code lock without running again from its start. Verify with a reactor test against `installer/tests/klipper/test_reactor_timers.py`'s order.
- [ ] 4.2 Load every module an install loads in the harness, give each stand-in the status an actor reads, and fail a test on a timer or handler exception it doesn't expect. Fix each flow test this fails, or list it in `known.yaml` with an issue. Verify with `python3 scripts/run_installer_core_tests.py`, and put the `gcode_flow` suite's time before and after in the PR description.
- [ ] 4.3 Add QIDI's drying timer and `AUTO_RELOAD_FUNC` watch to `qidi.py`. Verify with flow tests that the drying turns run only with `box_heat`'s takeover removed.

## 5. Ordering check

- [ ] 5.1 Add the ordering check to `installer/tests/safety/` with the flows, start states, events, bounds, and pruning in design.md. Verify on the Max 4's flows that every injection point is listed and each counterexample replays alone.
- [ ] 5.2 Add the rank-2 property checks. Verify that a scratch macro moving X during a probe fails S2.1 with its source line.
- [ ] 5.3 Run every flow on every printer the harness covers, and add the rank-2 regressions. Verify that each regression fails on its property.

## 6. Static checks

- [ ] 6.1 Extend `scripts/check_print_disruption.py` to `rust/vo-services/src/` and `rust/crates/`, matching `systemctl` passed through a variable and arguments in a separate list, with the exceptions in the script and their reasons. Verify that a scratch `systemctl restart klipper` without `ensure_no_print` fails with its line, and that the tree passes.
- [ ] 6.2 Add `scripts/check_actors.py` and a `# vo-actor:` line on each background actor in `installer/klipper/`. Verify that a scratch timer sending `G1` without the line fails and names the module.

## 7. Contract, gates, and docs

- [ ] 7.1 Write `openspec/contracts/safety/README.md`, `properties.yaml`, and `known.yaml`, with each regression the stand-ins can't express and why. Add the Safety section to `openspec/contracts/README.md`, and a section on adding a scenario, a start state, a stand-in, or a regression to `installer/tests/README.md`.
- [ ] 7.2 Add `scripts/check_safety.py` with `--deep`, `--replay`, and `--printer`, and the `safety` and `print-disruption` checks in `scripts/check_changed.py`. Give `safety` its own job in `check-changed.yml`. Verify with `python3 scripts/check_changed.py --plan` on a change under `rust/` and one under `installer/klipper/extras/`, and put the `safety` job's CI time in the PR description.
- [ ] 7.3 Add `.github/workflows/safety-deep.yml`, call it from `publish-release-installer.yml` before the build, and update CODEOWNERS, `AGENTS.md`, and `openspec/config.yaml` as in design.md.
- [ ] 7.4 Bump the version and add the CHANGELOG.md line for the bundle, migration, USB, and Rust flush fixes.
- [ ] 7.5 Sync the specs, archive the change, and run `python3 scripts/check_changed.py`.
