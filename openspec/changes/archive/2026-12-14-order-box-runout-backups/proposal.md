# Proposal

## Why

An operator with Generic PETG in 1A and Elegoo PETG in 1D sees no matching backup. QIDI groups identical filaments by color. Valve Oil can use the same type in another color, but it chooses the slot. Neither lets the operator use 1D before 1B or save a spool for a different print.

## What Changes

- Choose one or more filled Box slots of the same filament type for a source slot in Valve Oil UI or on the VO screen. Drag to set the order. The VO screen keeps the sidebar and top bar available while editing.
- Follow that order across successive runouts. Skip unavailable slots before loading and pause if none remain or a load fails.
- Keep existing automatic selection for slots without an order. Leave manual recovery, external spools, filament profiles, RFID and spool tracking alone. None specifies the order of replacement slots.

## Capabilities

### Modified Capabilities

- `pause-cancel-and-resume`: save an ordered list and use it after a Box runout.
- `qidi-box-filament`: protect the selected backups while the print might need them.

## Impact

The existing runout macro, Klipper continuation and spare slot checks, both Box interfaces, their tests and operator guides change. No slicer changes or new services.
