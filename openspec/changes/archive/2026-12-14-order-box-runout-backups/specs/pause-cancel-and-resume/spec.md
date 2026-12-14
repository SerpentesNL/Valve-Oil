## MODIFIED Requirements

### Requirement: Continue a Box runout without the operator
Without a saved order, `vo_box_runout_auto_continue` at `1` (default `0`) SHALL continue a Box runout that QIDI did not handle from the first offered slot of the same type in any color, as for a manual pick. It SHALL exclude the empty slot and external spool and suppress the pause alert on success. Valve Oil UI SHALL offer this setting under Settings → Printer with a Box.

#### Scenario: Runout to another color of the same type
- **WHEN** slot 1A with black PLA Matte runs out with the setting on, 1B holds white PLA Silk, and 1C holds PLA-CF
- **THEN** the print continues from 1B at its temperature, the tool uses 1B for the rest of the print, and no pause alert plays

#### Scenario: Several spools in turn
- **WHEN** 1A runs out and the print continues from 1B, and later 1B runs out while 1C holds PLA
- **THEN** the print continues from 1C

#### Scenario: Off
- **WHEN** a Box slot runs out without an order and with the setting unset
- **THEN** the print pauses for the operator as before

## ADDED Requirements

### Requirement: Choose Box backups in order
Between prints, Valve Oil UI and the VO screen SHALL let the operator save, clear and drag to reorder filled Box slots of the same known type regardless of brand or color. The order SHALL survive reconnects and restarts. Cancelling or disconnecting SHALL NOT submit or replay a save.

#### Scenario: Edit backups on the VO screen
- **WHEN** the operator opens Backups and changes the order
- **THEN** the sidebar and top bar remain visible and usable, and Back returns to the slots without saving

#### Scenario: Reorder or clear
- **WHEN** the operator drags 1B ahead of 1D and saves on one interface
- **THEN** the other shows 1B first, and clearing the list restores normal selection without changing global settings

#### Scenario: Invalid edit
- **WHEN** a print is running or paused, or a proposed backup is empty, the source itself, repeated, external or incompatible
- **THEN** the saved order stays unchanged and the printer does not start a load

### Requirement: Follow a Box backup order during a print
During a print, the order SHALL override both automatic settings for its source and for each backup the print moves on to. When the operator picks a spool after an ordered runout, the order SHALL carry on after the picked slot, and a pick that isn't in the order SHALL pause the print when it runs out. Each print SHALL start from the saved orders.

#### Scenario: Order across runouts
- **WHEN** the operator saves 1D followed by 1B for 1A, all PETG, and 1A runs out while 1C holds an identical spool
- **THEN** the print uses 1D first and then 1B if 1D runs out, even with both automatic settings on
- **AND** if 1B runs out, the print pauses for manual recovery instead of picking 1C

#### Scenario: The operator picks after an ordered runout
- **WHEN** 1A's order is 1B, 1C, then 1D, 1B fails to load, and the operator picks 1C
- **THEN** the print continues from 1D when 1C runs out
- **AND** had the operator picked a slot that isn't in the order, the print pauses when that slot runs out, even if QIDI's reload or the automatic continue could take another spool

#### Scenario: Changed or empty slots
- **WHEN** a listed slot no longer has filament of the same type at runout
- **THEN** the printer skips it before loading and pauses if none remain, without trying an unlisted slot or retrying a failed load
