## Why

A Max 4 paused with `QDE_004_022` after 1A ran out. The operator had saved 1D as its backup and could continue from it by hand. Both held PETG. The Box started its own search before the toolhead runout macro could apply the order.

## What Changes

- Use the same backup order whether the Box or the toolhead detects the runout first.
- Give one pause one automatic attempt. Keep the remaining order with the tool and leave a failed load for the operator.
- Keep the existing settings and manual choices. Neither the slicer nor a connected screen should have to manage a change of spool.

## Capabilities

### Modified Capabilities

- `pause-cancel-and-resume` — a Box runout cannot bypass the saved order.

## Impact

Klipper runout handling, the filament path contract and the QIDI Box guide. No change to saved profiles or vendor files.
