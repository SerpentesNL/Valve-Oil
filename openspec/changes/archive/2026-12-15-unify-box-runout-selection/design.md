## Context

QIDI's USB Box code starts watching the loaded slot when the hub sensor clears mid-print with `auto_reload_detect` on, and after another 650 mm of extrusion (550 mm on the Plus 5 and Smart 5) sends `AUTO_RELOAD_FUNC`. That pauses, purges the rest at the chute until the toolhead sensor clears, and loads the slot its own pick chooses, which needs the same filament and color. The inlet emptying only counts the runout. With `auto_reload_detect` on, QIDI's tool change after the loaded slot ran out purges the rest at the chute and then stops on an `AttributeError`; with it off, the tool change tries to pull the tail back, which nothing can, and fails. (Real-module harness, 2026-12-14, all four printers.)

## Decisions

- The toolhead sensor takes every Box slot runout. Valve Oil replaces `AUTO_RELOAD_FUNC` with a command that does nothing, so the print uses the filament in the tube and `VO_FILAMENT_SENSOR_RUNOUT` pauses and continues from the backup order or `vo_box_runout`. With the sensor off nothing pauses, as the operator chose.
- Keep `auto_reload_detect` on with a USB Box for the tool-change purge, and keep the existing guard that pauses on QIDI's bug, now moving the slot's tools to the pick.
- Save `vo_box_runout` from the settings it replaces on Klipper's first start.

## Risks

An operator who turns QIDI's automatic reload off in Fluidd or QIDI's touchscreen app loses the tool-change purge until Klipper next starts, and that tool change fails and pauses as on stock.
