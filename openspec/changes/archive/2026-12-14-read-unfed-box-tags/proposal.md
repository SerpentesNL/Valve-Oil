## Why

A Max 4 refused to read 1B while 1A was loaded. Ejecting 1B also removed the read action. A direct scan with the spool on the rollers found two tags without feeding filament.

## What Changes

Offer a scan of an unfed spool in the slot view and filament editor. Ask before turning it, then let the operator choose which tag belongs there. Keep fed-slot reads, automatic detection and tag writing unchanged.

## Capabilities

### Modified Capabilities

- `qidi-box-heat-and-spools`: Allow a manual read on empty rollers without unloading another slot.

## Impact

The Klipper Box reader and both Valve Oil interfaces use the existing slot read and Spoolman handling. No Box firmware or inventory settings change.
