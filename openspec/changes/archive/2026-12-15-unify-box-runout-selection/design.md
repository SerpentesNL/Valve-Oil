## Context

The USB Box can request `AUTO_RELOAD_FUNC SLOT=slot0` while the toolhead still has filament. QIDI would pause, purge the tail and search for a matching spool. The toolhead macro already respects Backups, but it can run too late to prevent that search. `auto_reloading_failed` alone cannot distinguish a search failure from a failed feed.

## Decisions

- Valve Oil takes over `AUTO_RELOAD_FUNC` and lets the toolhead report the actual runout, with or without an order, so `VO_FILAMENT_SENSOR_RUNOUT` applies the order and QIDI's reload setting the same way on every Box. If the toolhead already reads empty, run that macro under the G-code lock. With the toolhead sensor off, pause as a Box runout, or run QIDI's handler as on stock when its reload is on and the slot has no order.
- Tie the queued choice to one pause, tool and source slot. Never retry a failed reload. Use QIDI's normal load, checking the reported slot and toolhead before `RESUME_PRINT` returns to the part. Keep the existing rollback and manual choices.

## Risks

An early notice is not proof that the tail has cleared. If the toolhead sensor cannot report the runout, pause rather than print without a sensor. The USB command belongs to the slot steppers. The RS-485 adapter has no such command or inlet data for choosing these backups.
