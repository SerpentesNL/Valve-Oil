# Proposal

## Why

A Max 4 operator could not tell whether the touchscreen had registered a tap after slot 1D ran out. On the Russian screen the busy label with its icon needs about 174 logical pixels in a 131-pixel button. The loader is a still icon and the selected source fades with the other choices.

## What Changes

- Show up to four Box slots per page with the recommended spool first. Keep external loading and retry separate.
- Separate the choice of a replacement spool from the wait for the printer. Give the selected source and current operation the full width of the runout card.
- Show a response on the first frame after a tap, distinguish a pending request from reported work and surface a failed or unconfirmed attempt without an automatic retry.
- Keep the temperature controls, Tune and Cancel available under their existing conditions. Keep the existing runout commands, source eligibility and recovery rules. The report concerns feedback, not a change to filament handling.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `valve-oil-screen`: Runout choices on the touchscreen.

## Impact

Only the native touchscreen runout view, its pending state, visible redraws, tests and operator documentation. No web dashboard, printer configuration, Klipper command or API changes.
