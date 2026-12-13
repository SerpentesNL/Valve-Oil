# Tasks

## 1. Full-calibration path

- [x] 1.1 Add a first Tune tab for input shaper, phase correction where supported, a full bed mesh, and print Z offset, with per-printer availability; verify tab routing and order in tests.
- [x] 1.2 Run each step only while it is safe, home first, confirm each step, and handle errors and restarts without claiming success; verify with state tests and fake Moonraker.
- [x] 1.3 Add English, Russian, and Spanish messages and document the path in docs/valve-oil-ui.md; verify translation checks.

## 2. Entry after installation

- [x] 2.1 Link the toolhead-firmware and missing-input-shaper warnings to the guided path; verify the warnings route and do not route unrelated warnings.
- [x] 2.2 Describe the path in CHANGELOG.md and the install and firmware docs; verify project changelog and docs checks.

## 3. VO touchscreen

- [x] 3.1 Add the calibration page in Settings, with the same steps and safe action boundaries; verify localized 800×480 and 480×272 fixtures.
- [x] 3.2 Implement Moonraker-backed command progress, failed and interrupted saves, and routing to existing print Z-offset controls; verify VO screen and command-contract tests.
- [x] 3.3 Draw the sweep and probed points, keep the screen awake during a step, and check redraw area and cadence on both panel sizes.
- [x] 3.4 Document the touchscreen path in docs/vo-screen.md and rebuild the committed VO services program; verify the reproducible build.

## 4. Integration

- [x] 4.1 Run the changed-path project checks and the web build, and inspect the flow at desktop and mobile widths with the fake printer.

## Workflow follow-up

- The tuning and valve-oil-screen specs have been synced. Archive the change after the PR is merged.
