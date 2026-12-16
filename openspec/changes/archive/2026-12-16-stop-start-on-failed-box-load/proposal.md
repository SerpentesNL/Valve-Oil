## Why

On a Q2, filament stuck in its tube and the Box load at print start ended with `QDE_004_006`. Print start went on to purge, heat, level, and mesh for 21 minutes with no filament, then paused at the prime line as if the print file had asked. QIDI's Box code only sends `PAUSE` when a load fails, and a pause stops the print file after the current line, which is all of print start's filament prep.

## What Changes

- Print start stops at a failed Box load, pauses, turns the nozzle off, and says what to check.
- Resume runs the prep again and carries the print on once it has finished. A retry that fails or errors can be tried again.
- The pause reason is the Box step `BOX_LOAD`.

## Capabilities

### Modified Capabilities

- `print-start`: a failed Box load stops the start, and resume retries it.
- `pause-cancel-and-resume`: the pause reason for a failed load at print start.

## Impact

Print start, resume, and cancel macros, the pause alert, the print start path contracts, and the QIDI Box guide. After `QDE_004_024`, QIDI takes the slot as loaded, so a resume doesn't load again and the operator fixes what the Box's error says.

Left out, since it is a separate problem at every pause. `M23` and other commands that pick a file drop a paused print and leave its heaters on.
