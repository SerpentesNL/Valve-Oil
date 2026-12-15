# Proposal

## Why

The spool picker shows a three-pixel bar beside the rows even though Files and Settings scroll without one. Brand, Filament and Backups draw their own bars too.

## What Changes

Use the same touch scrolling rules across the VO screen. Keep the order handles in Backups and the fades on lists that scroll a row at a time.

## Capabilities

### Modified Capabilities

- `valve-oil-screen`: Scroll lists by touch without a scrollbar and keep hidden rows out of reach.

## Impact

Only the native touchscreen handles these gestures. Browser scrolling, printer commands and spool assignments stay unchanged.
