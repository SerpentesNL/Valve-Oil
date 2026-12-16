## Why

A Plus 5 operator's PETG spool stopped turning when a filament cutter caught in its side (support bundle, 2026-12-15). QIDI's USB Box code paused the print with `QDE_004_013 Detected wrapping filament`. Valve Oil reported it as a pause by the print and offered no other slot, although the slot had PETG backups and the runout setting was Same type. The operator loaded 1C from the Box card and resumed, and QIDI's resume unloaded 1C and loaded the stuck 1B again, because the print's tool still mapped to 1B. The print wrapped again a minute later, and the second pause went the same way.

## What Changes

- QIDI's wrap pause counts as a runout of the tool's slot, named as a tangled spool. The slot's backup order or the runout setting continues the print by itself, and the operator can pick a slot, as after a runout. Continuing first unloads the tangled slot and goes on only when the toolhead and hub sensors then read clear.
- The slot is marked Tangled until the operator clears it or resumes from it. A Tangled slot isn't offered, picked, or loaded, and still ejects.
- A Box load during any paused print moves the running tool to the loaded slot, so the resume carries on from it.
- Valve Oil UI and the VO screen name the tangle on the runout card, show and clear the Tangled mark, and say which slot Resume carries on from.

## Capabilities

### Modified Capabilities

- `pause-cancel-and-resume`: the tangle pause, the Tangled mark, a Box load during a pause, and the `tangled` pause reason.
- `valve-oil-ui` and `valve-oil-screen`: the tangle on the runout card, the Resume text, and the Tangled slot.

## Impact

Klipper's runout continue and pause alert, the flow harness's stand-in for QIDI's wrap handling, Valve Oil UI, the VO screen, the QIDI Box guide, the settings page, troubleshooting, and the changelog.

It leaves out:
- The external spool as a choice after a tangle. Its load needs the toolhead clear, and the tangled slot's filament is still there.
- Print start with a tool mapped to a Tangled slot. The Box card shows the mark, and the slicer's mapping stays the operator's choice.
- The RS-485 Box, whose own wrap handling recovers by itself inside QIDI's code. No RS-485 Box has been seen in the field.
- A wrap QIDI reports while the print is already paused. QIDI pauses nothing then, so nothing is marked.
