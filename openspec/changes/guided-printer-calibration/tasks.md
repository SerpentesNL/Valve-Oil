# Tasks

## 1. Full-calibration path

- [x] 1.1 Add a first Tune tab for a single run of input shaper and full bed leveling, with per-printer availability; verify tab routing and order in tests.
- [x] 1.2 Run and track each printer command only while it is safe, confirm bed routine side effects, and handle errors and restart without claiming success; verify with state tests and fake Moonraker.
- [x] 1.3 Add English, Russian, and Spanish messages and document the full path and initial-install entry in docs/valve-oil-ui.md; verify translation checks.

## 2. Entry after installation

- [x] 2.1 Link the toolhead-firmware and missing-input-shaper warnings to the guided path; verify the warnings route and do not route unrelated warnings.
- [x] 2.2 Describe the new path and its Z-offset reset in CHANGELOG.md; verify project changelog checks.

## 3. VO touchscreen

- [x] 3.1 Mock up and add the full-calibration touchscreen page to the existing navigation, with the same step order and safe action boundaries; verify localized 800×480 and 480×272 fixtures.
- [x] 3.2 Implement Moonraker-backed command progress, failed and interrupted saves, and completion after bed leveling; verify VO screen and command-contract tests.
- [x] 3.3 Document the touchscreen path in docs/vo-screen.md and rebuild the committed VO services program; verify the reproducible build.

## 4. Integration

- [x] 4.1 Run the changed-path project checks and the web build, and inspect the new flow at desktop and mobile widths with the fake printer.

## 5. Calibration usability and command lifecycle

- [x] 5.1 Move VO calibration into Settings and remove the extra rail item, including in the mockup and operator instructions.
- [x] 5.2 Use one confirmation for both stages on both surfaces. Check localized controls and dialogs at both panel sizes, including a saved shaper and the completion screen.
- [x] 5.3 Recheck prerequisites on confirmation, separate failures from unknown results, and test navigation, stale replies and disconnects.
- [x] 5.4 Exercise the revised browser flow with fake Moonraker, render the panels, rebuild the program and run the changed-path checks.
- [x] 5.5 Check the automatic handoff, failure and interruption, and verify that the run ends at the bed save on both interfaces.

## 6. Touchscreen measurement animation

- [x] 6.1 Drive the head, waves and mesh from printer reports. Check repeated samples, unrelated probes and missing events.
- [x] 6.2 Check redraw area and cadence on both panel sizes, including navigation, standby and stopped measurements. Rebuild the ARM program.
- [x] 6.3 Check the animation and screen load during a supervised Max 4 run.
- [x] 6.4 Check the front row against reported coordinates and prevent automatic standby through both stages and saving. Verify the idle timeout resumes after calibration.

## Workflow follow-up

- The tuning spec has been synced. Archive the change after the PR is merged.
