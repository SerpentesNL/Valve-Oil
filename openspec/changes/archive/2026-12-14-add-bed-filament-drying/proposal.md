# Proposal

## Why

Operators dry filament on the heated bed with QIDI's touchscreen, but Valve Oil UI and the VO screen have no way to do it ([issue #704](https://github.com/thelegendtubaguy/valve-oil/issues/704)). An operator who has moved to the VO screen has lost a stock feature. QIDI's `prepare_filament_dry` macro moves the bed down and the toolhead out of the way first. Valve Oil's filament library (`add-valve-oil-filament-library`, which this change follows) gives every filament a bed drying temperature and time.

## What Changes

- A bed dry, between prints, from Valve Oil UI's Home and the VO screen's Home. The operator picks a filament, which fills in its drying temperature and time, and can change either before starting. The time is at most 24 hours.
- Before heating, the dry homes what isn't homed, lowers the bed almost to the bottom, and parks the toolhead just in front of the waste chute. Then the operator puts the spools on the bed.
- The dry heats the bed to the drying temperature and the chamber to the same temperature, held within the chamber heater's limit. It runs the auxiliary fan at the saved chamber-heat speed and keeps the exhaust off. On a printer without a chamber heater or an auxiliary fan, it heats only what the printer has.
- The heat ends when the time runs out, when the operator stops the dry, or when the bed is turned off. Klipper's 12-hour idle timeout doesn't end it. A Klipper restart or power cut ends it, and nothing heats again until the operator starts another.
- While the bed dries, print starts and homing are refused with a message saying a dry is running, because spools sit on the bed.
- Home shows the dry's time left and a Stop.

## Capabilities

### Modified Capabilities

- `print-start`: dry filament on the bed, refuse print starts and homing during a dry, and hold the dry's chamber within the printer's cap.
- `valve-oil-ui`: start, follow, and stop a bed dry from Valve Oil UI and the VO screen.

## Impact

This adds a Klipper module for the timed dry and a print guard check. It adds a Dry action on both Homes, translations, docs, and tests. The drying values and their editing come from the filament library change. Box drying, QIDI's own touchscreen drying, and `drying.conf` are left alone.

A plain `G1 Z` from the console isn't refused during a dry. Both Homes hide Move while the bed dries, and refusing every move would also block the dry's own moves and the operator's way out.
