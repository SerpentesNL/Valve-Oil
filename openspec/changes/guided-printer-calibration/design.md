# Design

## Context

Valve Oil's THR firmware changes accelerometer readings. `docs/firmware.md` and `docs/install.md` require input shaper before bed leveling after that flash. QIDI's stock `M4032` combines them in the reverse order, while its `M4029` includes nozzle cleaning, Z tilt, homing, a full mesh, Z-offset reset, and saving. The Max 4, Plus 5 and Smart 5 accept `M4029 R=0` to save without a restart; the Q2's `M4029` always restarts. `SHAPER_CALIBRATE` and `SAVE_CONFIG RESTART=0` work across the supported printers. The existing web Tune screen has only separate tools; the physical VO touchscreen has no Tune screen yet.

## Goals / Non-Goals

**Goals:** Use the installed firmware's commands, keep the full workflow on one browser screen, and avoid showing an unconfirmed step as finished.

**Non-Goals:** Rewrite QIDI's stock calibration routines; treat tuning PID, phase correction, manual screws, or probing diagnostics as mandatory.

## Decisions

1. Add a first `Full calibration` tab to Tune, beside the unchanged individual tools. The project's own post-flash input-shaper warnings link directly to it, including after installation. No separate onboarding settings or duplicate list on Home.
2. Both interfaces run `TURN_OFF_HEATERS\nG28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0` for input shaper. It follows the documented stock resonance procedure without QIDI's `M901` forced Klipper restart on Q2. Heater targets must be zero; a print or another G-code operation blocks dispatch. Full calibration always takes a fresh measurement.
3. Run QIDI's `M4029 R=0` full-bed macro rather than separately invoking `Z_TILT_ADJUST` and `BED_MESH_CALIBRATE`, which omit cleaning, temperature, homing, and offset reset. The Q2 ignores `R=0` and may disconnect on `SAVE_CONFIG`; a lost connection is never treated as success. The user must check saved mesh after a restart or ambiguous response. Do not retry automatically.
4. A single confirmation covers both operations. Wait for the matching shaper reply and saved settings with no shaper warning before starting bed leveling. Allow a short interval for subscriptions to catch up, never an indefinite queued start. Stop if the printer becomes unavailable or unsafe. The bed reply ends the run. There is no print or file selection.
5. Keep progress across page changes in each interface. Show preparation, the two stages, and a single start action. Switch to measured progress during the run, then a result with Done. Do not retain success across a reconnect. An interrupted save cannot be marked successful by a button.

6. Use existing G-code responses on the touchscreen for axis, sweep frequency and probe coordinates. Animate only short bursts between reports. Match coordinates to the configured grid, ignore tilt checks and duplicates, and keep the guide usable without recognizable reports. Draw the bed from the door with minimum Y at the bottom. Keep the screen awake while either routine runs and while waiting for the shaper save, independently of which tab is visible. Draw with the existing partial renderer. No new polling or changes to command dispatch.

## Risks / Trade-offs

- `M4029` resets a saved print offset and heats to its own defaults → Confirm its effect before running.
- Q2 restarts on `SAVE_CONFIG`, dropping a pending RPC → treat the outcome as unconfirmed rather than assume failure or success; show the mesh review.
- Other clients can command a printer at the same time → recheck state immediately before dispatch; printer-side macros remain authoritative. Do not invent a second printer lock in the browser.
- An aborted QIDI macro may leave heaters on or sensors disabled → show its error and the actual printer state; do not silently issue another command or claim cleanup.

## Migration Plan

The new web tab and touchscreen page are available after installation. There is no stored wizard state or migration; uninstall restores the earlier UI, and previously saved printer calibration is untouched until an operator explicitly starts calibration.
