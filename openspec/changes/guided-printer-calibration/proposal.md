# Proposal

## Why

A Max 4 operator found only separate homing, mesh, leveling, and motion tools on Valve Oil UI's Tune page. After installation, the UI neither presents a full calibration path nor explains that Valve Oil's newly flashed toolhead needs input shaper calibration **before** bed leveling or printing. QIDI's combined `M4032` runs bed leveling first, so offering it unchanged would contradict Valve Oil's firmware guidance.

## What Changes

- Add a guided full-calibration entry on Valve Oil UI's Tune page and a Calibration tab in the VO touchscreen's Settings. Link web input-shaper warnings to Tune. Keep both main navigation menus unchanged.
- Lead through input shaper, phase correction where the printer supports it, a full bed mesh, and the print Z offset, one confirmed step at a time. Show what each step does and how long it takes, the active operation, its result, and any uncertain state following a connection loss or Klipper restart.
- Run input shaper with Shake&Tune, so Motion lists the run. Run Z tilt where the printer has it and a full mesh saved as `default`, without QIDI's `M4029`, which heats, cleans the nozzle and resets the print Z offset.
- Show the sweep's axis and frequency and each probed mesh point while they run. Keep the VO screen awake while a step it started runs.
- Keep the existing individual Bed, Probe, and Motion tools for repeat calibration and diagnosis.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `tuning`: A coherent post-install and later full-calibration path in Valve Oil UI and on the VO screen, with safe operation and a truthful result after restarts.
- `valve-oil-screen`: Standby waits while a calibration step started on the screen runs.

## Impact

Valve Oil UI's Tune screen, the VO touchscreen's Settings tab and its mockup, warning links, localization, tests, rebuilt screen program, and operator documentation. No QIDI stock macros or Klipper modules change. PID, probe diagnostics, and manual bed screw adjustments remain separate tools.
