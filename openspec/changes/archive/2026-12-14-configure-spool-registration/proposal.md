## Why

[The Box review](https://github.com/thelegendtubaguy/Valve-Oil/pull/706#issuecomment-7682598611) found that loading the external spool hides Read tag even with an empty Box hub. Creating spools from tags also requires console commands, including a separate reply for each missing weight.

## What Changes

- Offer controller reads when the external spool is loaded and the hub is clear.
- Let operators turn on creation and set a starting weight in either spool picker. Leave unweighed tags for manual choice.
- Recognize released Moonraker patches, not an intermediate relay that never shipped.

## Capabilities

### Modified Capabilities

- `qidi-box-heat-and-spools`: Box tag reads and automatic registration in Spoolman.

## Impact

Klipper, Moonraker, Valve Oil UI and the VO screen share the setting. The controller still handles fed slots. Unfed scans still require confirmation because a reader covers two slots.
