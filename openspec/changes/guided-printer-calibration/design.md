# Design

## Context

Valve Oil's THR firmware changes accelerometer readings. `docs/firmware.md` and `docs/install.md` require input shaper before bed leveling after that flash. QIDI's stock `M4032` combines them in the reverse order, while its `M4029` includes nozzle cleaning, Z tilt, homing, a full mesh, Z-offset reset, and saving. The Max 4, Plus 5 and Smart 5 accept `M4029 R=0` to save without a restart; the Q2's `M4029` always restarts. `SHAPER_CALIBRATE` and `SAVE_CONFIG RESTART=0` work across the supported printers. The existing web Tune screen has only separate tools; the physical VO touchscreen has no Tune screen yet.

## Goals / Non-Goals

**Goals:** Use the installed firmware's commands, keep the full workflow on one browser screen, and avoid showing an unconfirmed step as finished.

**Non-Goals:** Rewrite QIDI's stock calibration routines; treat tuning PID, phase correction, manual screws, or probing diagnostics as mandatory.

## Decisions

1. Add a first `Full calibration` tab to Tune, beside the unchanged individual tools. The project's own post-flash input-shaper warnings link directly to it, including after installation. No separate onboarding settings or duplicate list on Home.
2. Both interfaces run `TURN_OFF_HEATERS\nG28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0` for input shaper. It follows the documented stock resonance procedure without QIDI's `M901` forced Klipper restart on Q2. Heater targets must be zero; a print or another G-code operation blocks dispatch. A printer with saved input shaper and no post-flash warning can use its existing result.
3. Run QIDI's `M4029 R=0` full-bed macro rather than separately invoking `Z_TILT_ADJUST` and `BED_MESH_CALIBRATE`, which omit cleaning, temperature, homing, and offset reset. The Q2 ignores `R=0` and may disconnect on `SAVE_CONFIG`; a lost connection is never treated as success. The user must check saved mesh after a restart or ambiguous response. Do not retry automatically.
4. Offer Files for a first-layer print, then link to the live print Z offset on Home or Print → Tune for a first-layer check, not `PROBE_CALIBRATE` or `Z_OFFSET_APPLY_PROBE`, which change the factory probe value rather than the print Z offset. The adjustment is persisted by the printer at the end of the print.
5. Keep in-progress state in the browser session across Tune-tab navigation, but do not persist a success claim across browser reloads or Klipper restarts. Determine whether shaper can be skipped from the printer's existing warnings and saved state. Expose ambiguous bed save state until the operator explicitly verifies the saved mesh.
6. Add a VO touchscreen calibration page following the project's approved-mockup convention and the same commands, order, safety and labels. Use Settings → Calibration, not another rail item. Keep the three steps visible, expand only the current one and put its short action beside it. Show preparation before the action, consequences at confirmation, and recovery only when needed. Offer file selection before printing and live Z adjustment during the print. Measure localized labels against their own controls, including the Settings tabs. Its state is driven by Moonraker and retained across touchscreen navigation; the page never asserts completion after an interrupted RPC.

## Risks / Trade-offs

- `M4029` resets a saved print offset and heats to its own defaults → Confirm its effect before running; put the print-offset step last.
- Q2 restarts on `SAVE_CONFIG`, dropping a pending RPC → treat the outcome as unconfirmed rather than assume failure or success; show the mesh review and require operator confirmation.
- Other clients can command a printer at the same time → recheck state immediately before dispatch; printer-side macros remain authoritative. Do not invent a second printer lock in the browser.
- An aborted QIDI macro may leave heaters on or sensors disabled → show its error and the actual printer state; do not silently issue another command or claim cleanup.

## Migration Plan

The new web tab and touchscreen page are available after installation. There is no stored wizard state or migration; uninstall restores the earlier UI, and previously saved printer calibration is untouched until an operator explicitly starts a step.
