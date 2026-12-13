# Design

## Context

Valve Oil's THR firmware changes accelerometer readings. `docs/firmware.md` and `docs/install.md` require input shaper before bed leveling after that flash. QIDI's stock `M4032` combines them in the reverse order, and its `M4029` heats, cleans the nozzle, levels, meshes, resets the print Z offset and saves. Shake&Tune's `AXES_SHAPER_CALIBRATION`, `VO_PHASE_CORRECTION_CALIBRATE`, `Z_TILT_ADJUST`, `BED_MESH_CALIBRATE` and `SAVE_CONFIG RESTART=0` work on the supported printers with Valve Oil installed.

## Goals / Non-Goals

**Goals:** Use Valve Oil's own calibration commands, keep the full workflow on one browser screen and one touchscreen tab, and avoid showing an unconfirmed step as finished.

**Non-Goals:** Rewrite QIDI's stock calibration routines; treat PID, manual screws, or probing diagnostics as part of the path.

## Decisions

1. Add a first `Full calibration` tab to Tune, beside the unchanged individual tools, with the camera beside it. The post-flash input-shaper warnings link directly to it. No separate onboarding settings or duplicate list on Home.
2. Each step homes first with its own `G28`, so Tune's header shows the home, then sends its command. Steps run one at a time, each after its own confirmation.
3. Input shaper sends `AXES_SHAPER_CALIBRATION AXIS=ALL`, as Motion's Calibrate does. Shake&Tune uses and saves each axis's low vibrations shaper without restarting Klipper, and Motion lists the run. Heater targets must be zero.
4. Phase correction sends `VO_PHASE_CORRECTION_CALIBRATE` where Valve Oil's Klipper has it and the drivers support it, and shows while a motor is uncorrected or its setup changed.
5. The bed step sends `Z_TILT_ADJUST` and `G28 Z` where the printer has `[z_tilt]`, then Klipper's own full mesh with `PROFILE=default` and `SAVE_CONFIG RESTART=0`. QIDI's adaptive `BED_MESH_CALIBRATE` wrapper is bypassed through `_BED_MESH_CALIBRATE`. `M4029` is never used, so the print Z offset stays as the operator set it.
6. A saved shaper with no warning, motors that need no correction, and a saved `default` mesh count as done. A mesh the page started but couldn't confirm asks the operator to check it first.
7. The last step links to the live print Z offset on Home or Print → Tune, not `PROBE_CALIBRATE` or `Z_OFFSET_APPLY_PROBE`, which change the factory probe value. The printer keeps the adjustment when the print ends.
8. Progress lives in the browser session across Tune-tab navigation and in the touchscreen across its tabs, but no success claim survives a reload, a restart or an interrupted reply.
9. Both interfaces follow console lines while a step runs. Shake&Tune's `Measuring X...` names the axis, `Testing frequency N Hz` gives the frequency, and `Analyzing the measurements...` ends the sweep. Each `probe at x,y` on the mesh grid marks a point, from the grid's first corner, so Z tilt's probes don't count. The touchscreen draws a shaking head or the bed from the front, animating only while shown and only after a fresh report.
10. A calibration step started on the touchscreen keeps it out of standby until the step ends.

## Risks / Trade-offs

- A mesh taken cold differs slightly from one at printing temperature → the print-start mesh still runs as before; this mesh is the saved full reference.
- `SAVE_CONFIG` can drop a pending reply → treat the outcome as unconfirmed, show the mesh review and require the operator's check.
- Other clients can command a printer at the same time → recheck state immediately before dispatch; printer-side macros remain authoritative.

## Migration Plan

The new web tab and touchscreen page are available after installation. There is no stored wizard state; uninstall restores the earlier UI, and saved printer calibration is untouched until an operator starts a step.
