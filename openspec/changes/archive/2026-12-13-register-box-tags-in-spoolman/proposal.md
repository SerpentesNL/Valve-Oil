# Register QIDI Box tags in Spoolman

## Why

A connected printer with a working Box reader and empty Spoolman inventory shows neither readers nor spools. The lookup from [#679](https://github.com/thelegendtubaguy/Valve-Oil/issues/679) only finds existing links. Operators have to enter data the Box already read.

## What Changes

- Report accepted slot reads to Spoolman and use its answer for slot selection.
- Let operators opt into creating spools from decoded labels, supplying only missing information. Keep existing links, usage and the manual picker.
- Leave tag programming, motion, stock readers and print control alone. They do not need to change to share an accepted read.

## Capabilities

### New Capabilities

### Modified Capabilities

- `qidi-box-heat-and-spools`: Reader reporting and registration of new Box tags.

## Impact

The Box decoder, Klipper slot tracking and the guarded Moonraker patch share the existing Spoolman connection. No direct browser access or change to Spoolman is required.
