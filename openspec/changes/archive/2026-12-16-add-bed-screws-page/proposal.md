## Why

The maintainer asked for the bed screw check and Klipper's by-hand bed screw helper on the VO screen, where the operator stands while turning the screws. Valve Oil UI had both in Tune → Bed, but its results were small pills with Klipper's `01:15` notation and no picture of which way to turn. Its by-hand dialog never opened by itself on a printer, because Valve Oil UI didn't subscribe to Klipper's `bed_screws` object.

## What Changes

Settings → Calibration on the VO screen gets a Bed screws page, and Valve Oil UI's Tune → Bed → Bed leveling is redrawn to match. Both show the bed from above with a dial at each screw that shows how far to turn it and which way, the stage the check has reached, and the screw being probed. Both run the check as `G28`, `Z_TILT_ADJUST` where the printer has Z tilt, then `SCREWS_TILT_CALCULATE`, one after another, so they can say which stage runs. Level by hand homes first when the printer isn't homed. Klipper's by-hand helper started from anywhere opens the VO screen's page and wakes the screen.

## Capabilities

### Modified Capabilities

- `tuning`: Bed screws in Valve Oil UI and on the VO screen.
- `valve-oil-screen`: Klipper's by-hand helper wakes the VO screen.

## Impact

`VO_CORNER_BED_SCREW_CHECK` stays for the console. Neither UI sends it any more, since one macro can't report its stage, as Klipper's `z_tilt.applied` doesn't reset on homing. Printers without `[screws_tilt_adjust]` or `[bed_screws]` show only the tool they have, and the Smart 5, with neither, shows no Bed screws. QIDI's own screw names, such as the Max 4's "Last right", are shown as QIDI configures them.
