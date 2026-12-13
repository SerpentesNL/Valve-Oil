# Proposal

## Why

A Max 4 operator found only separate homing, mesh, leveling, and motion tools on Valve Oil UI's Tune page. After installation, the UI neither presents a full calibration path nor explains that Valve Oil's newly flashed toolhead needs input shaper calibration **before** bed leveling or printing. QIDI's combined `M4032` runs bed leveling first, so offering it unchanged would contradict Valve Oil's firmware guidance.

## What Changes

- Add a guided full-calibration entry on Valve Oil UI's Tune page and a Calibration tab in the VO touchscreen's Settings. Link web input-shaper warnings to Tune. Keep both main navigation menus unchanged.
- Run input shaper and QIDI's complete bed-leveling routine from one confirmation. Show the steps, prerequisites, active operation, result, and any uncertain state following a connection loss or Klipper restart.
- Use supported printer commands. Confirm the full-bed routine's heat, movement, saved-Z-offset reset, and save before starting it.
- Keep the touchscreen awake during a run started there. Show the resonance sweep and measured bed points from the front of the printer without polling it.
- Keep the existing individual Bed, Probe, and Motion tools for repeat calibration and diagnosis.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `valve-oil-screen`: Keep the VO screen awake during full calibration started on the touchscreen.
- `tuning`: A coherent post-install and later full-calibration path in Valve Oil UI, with safe operation and a truthful result after restarts.

## Impact

Valve Oil UI's Tune screen, the VO touchscreen's Settings tab and its mockup, warning links, localization, tests, rebuilt screen program, and operator documentation. No QIDI stock macros or Klipper modules change. Optional PID, phase correction, probe diagnostics, and manual bed screw adjustments are not part of QIDI's combined printer calibration and remain separate tools.
