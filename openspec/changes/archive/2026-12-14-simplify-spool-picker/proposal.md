## Why

The VO screen for an empty Box slot showed both No spool and No spools found. Sorting and the printer's starting weight looked like two ways to narrow an empty list. Valve Oil UI chose and cleared a spool differently from the VO screen and had no next step when the list was empty or failed.

## What Changes

Keep RFID settings together and show the next useful action when there are no rows. Keep the slot decision outside the scrolling list. Valve Oil UI's Spool selection gives the slot a spool with one click, clears it with the same action as the VO screen, and shows the same states and words.

## Capabilities

### Modified Capabilities

- `qidi-box-heat-and-spools`: Show why either UI has no spools to choose from, and choose or clear a spool the same way in both.

## Impact

The VO screen, Valve Oil UI's Spool selection, the mockups and the operator guides change. The browser has more room, so its RFID settings stay at the top of the dialog. Both interfaces continue to use the same registration and assignment commands.
