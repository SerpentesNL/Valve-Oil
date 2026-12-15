# Proposal

## Why

Operators run the auxiliary fan by hand while the chamber heats before a print, because air moved across the hot bed warms the chamber sooner ([issue #710](https://github.com/thelegendtubaguy/valve-oil/issues/710), and [issue #500](https://github.com/thelegendtubaguy/valve-oil/issues/500) for presets). Print start leaves the fan off for the whole chamber wait, and the slicer packs can't change that without slicer G-code workarounds.

## What Changes

- While print start waits for the chamber, the auxiliary fan runs at a saved speed, 50% by default, then goes back to the speed it had. A fan already faster keeps its speed, a warm chamber leaves it alone, and 0 turns the behavior off.
- Valve Oil UI and the VO screen offer the speed in Settings → Printer as Off, 25, 50, 75, and 100%, on printers with a chamber heater and an auxiliary fan.
- The VO screen's Settings → Printer scrolls when its rows don't fit, as Settings → Screen does. The new row pushes Timelapse below the panel.

## Capabilities

### Modified Capabilities

- `print-start`: run the auxiliary fan during the chamber wait.
- `valve-oil-screen`: offer the speed on the touchscreen and scroll Settings → Printer.

## Impact

Valve Oil's chamber wait macros, both settings screens, the start-print contracts, docs, and tests change. The slicer packs, QIDI's `M191`, and the fan during the print itself are left alone. Orca's per-filament auxiliary fan setting still sets the fan once printing starts.
