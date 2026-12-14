## Context

QIDI's USB Box code starts watching the loaded slot when the hub sensor clears mid-print with `auto_reload_detect` on, and after another 650 mm of extrusion (550 mm on the Plus 5 and Smart 5) sends `AUTO_RELOAD_FUNC`. That pauses, purges the tail at the chute until the toolhead sensor clears, and calls the runout slot's `switch_next_slot()`. A slot number resumes through QIDI's resume, which loads the tool's slot; -1 ends with `auto_reloading_failed`, still paused. QIDI's toolhead runout G-code calls the same method. The inlet emptying only counts the runout. Once the tail is past the hub nothing can pull it back to the Box, so it has to be purged. (Real-module harness, 2026-12-14, all four printers.)

## Decisions

- Replace `switch_next_slot` on each Box slot object with Valve Oil's pick, the backup order and then `vo_box_runout`, which also maps every tool on the empty slot to the pick, since QIDI's pick remaps them and its resume loads the tool's slot. QIDI keeps doing the purge, the load, and the tangle detection its loads arm.
- Keep `auto_reload_detect` on so the tail is always purged before the pick. `pause` answers -1, which purges and pauses.
- Leave the toolhead runout to `VO_FILAMENT_SENSOR_RUNOUT` and the automatic continue, which uses the same pick.
- Keep the guard on QIDI's tool change bug as a pause, as the purge has run but the tool change hasn't, and apply the pick to the slot's tools there.
- Save `vo_box_runout` from the settings it replaces on Klipper's first start.

## Risks

The pick runs inside QIDI's code. An exception in it answers -1, which pauses. A QIDI firmware that renames `switch_next_slot` falls back to QIDI's own pick.
