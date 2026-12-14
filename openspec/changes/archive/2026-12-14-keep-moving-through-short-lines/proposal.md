## Why

Issue #686: a Max 4 on 26.12.03.2 slipped X and Y twice in one print, at 09:54:55 on 2026-12-11 and a few seconds after a resume at 00:48 on 2026-12-12. Both times it was printing infill of 0.4 to 0.6 mm lines at F27000. Its `klippy.log` shows the same pattern before each slip, and again at a second resume at 00:51 that didn't slip. The planned moves stop growing while the print file's position and Klipper's CPU time keep climbing, the boards' lead falls to 0, and then 12 to 19.5 s of moves are planned at once.

Valve Oil's Klipper plans moves up to 2.5 s ahead and generates steps up to 2.2 s ahead. When step generation reaches the end of the planned moves, Klipper ends them with a stop and collects a new batch of 2.5 s of moves, timed at their commanded speed. Moves are otherwise planned 0.15 s at a time, timed the same way. In that infill the acceleration keeps the toolhead near 50 mm/s, so 0.15 s at commanded speed is about 115 lines. At 2.6 ms a line the Max 4 takes about 0.3 s to read them, as long as the 0.3 s between the two leads or longer. So the toolhead stopped in the middle of the infill, and the new batch took 4 to 5 s to read.

The logs establish the stops, not which steps reached the mainboard late. Two candidates fit. The steps at the end of the stopped motion could have gone out late, since on 26.12.03.2 the print file's reader held the main loop for up to 0.73 s at a time and those holds ended at about that motion's end. Or the restart's first steps could have, since generating up to 2 s of steps could take longer than the 0.25 s before they were due. Dev already shortens both, with the reader's 25 ms yield and a restart that sends its first 0.7 s of steps before generating the rest. The stops remain, and in replays dev's yield lets the runout check run partway through reading, so dev reaches them at a lower cost per line than 26.12.03.2.

## What Changes

- When step generation reaches the end of the planned moves, Valve Oil's Klipper first plans the moves the lookahead already holds whose speeds can't change, and ends the planned moves with a stop only if that leaves step generation at their end.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `klipper`: the step lead requirement gains a scenario for short lines the acceleration keeps slow.

## Impact

- `klipper/klippy/toolhead.py` `_handle_step_flush`.
- `installer/tests/klipper/test_step_underrun.py`.

Left out: sending a batch collected after a real runout sooner. In replays it ended the stop after a 1 s main-loop block. After a 1.8 s block it ended motion with a stop 7 times, and after a 2.5 s block 41 times, where dev and this change stop once.
