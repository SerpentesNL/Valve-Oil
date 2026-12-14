## MODIFIED Requirements

### Requirement: Follow a Box backup order during a print
The order SHALL override the runout setting for the source and each backup, whether the Box or the toolhead detects the runout first. When the operator picks a spool after an ordered runout, the order SHALL carry on after the picked slot, and a pick that isn't in the order SHALL pause the print when it runs out. Each print SHALL start from the saved orders.

#### Scenario: Order across runouts
- **WHEN** the operator saves 1D followed by 1B for 1A, all PETG, and 1A runs out while 1C holds an identical spool
- **THEN** the print uses 1D first and then 1B if 1D runs out, whatever the runout setting
- **AND** if 1B runs out, the print pauses for manual recovery instead of picking 1C

#### Scenario: The operator picks after an ordered runout
- **WHEN** 1A's order is 1B, 1C, then 1D, 1B fails to load, and the operator picks 1C
- **THEN** the print continues from 1D when 1C runs out
- **AND** had the operator picked a slot that isn't in the order, the print pauses when that slot runs out, even if the runout setting could take another spool

#### Scenario: Changed or empty slots
- **WHEN** a listed slot no longer has filament of the same type at runout
- **THEN** the printer skips it before loading and pauses if none remain, without trying an unlisted slot or retrying a failed load

#### Scenario: The USB Box detects the end of the spool first
- **WHEN** 1A's tail passes the USB Box's hub with 1D listed as its backup and both hold PETG under different profiles
- **THEN** the print uses the rest of 1A's filament and continues from 1D once the toolhead sensor runs out

### Requirement: Pause alert
When a print pauses without the operator asking, Valve Oil configuration SHALL play the call of the tune in `vo_load_alert_tune` on the beeper and breathe the RGB light amber when `vo_load_alert_light` is on, once the pause settles (no command running for 1 s), again 20 s later, then every 45 s until 5 minutes on. The alert SHALL end quietly when the print resumes or is cancelled.

#### Scenario: External spool runout
- **WHEN** the toolhead sensor runs out while printing from the external spool and the print pauses
- **THEN** the tune plays and the light breathes amber, and the reason is `external_runout`

#### Scenario: A runout continues by itself
- **WHEN** a Box slot runs out, the print pauses, and the printer loads another slot and resumes without the operator
- **THEN** no tune plays and no reason is reported

#### Scenario: The operator pauses
- **WHEN** the operator presses Pause in Valve Oil UI, the VO screen, or Fluidd
- **THEN** no tune plays and no reason is reported

#### Scenario: Resumed before the reminders end
- **WHEN** the print resumes 30 s after an alerting pause
- **THEN** no further call plays and the light goes back to what `VO_LIGHT_EFFECT` last set

#### Scenario: Loading during the pause
- **WHEN** an external spool load waits for filament while the print is paused on a runout
- **THEN** the load alert's call and answer play, and the pause alert plays nothing meanwhile

#### Scenario: Tune off
- **WHEN** `vo_load_alert_tune` is `off`
- **THEN** a pause plays nothing, and the light still breathes when `vo_load_alert_light` is on

### Requirement: Continue a Box runout without the operator
Without a saved order, `vo_box_runout` SHALL decide a Box slot runout: `pause` pauses, `type` continues from the first offered slot of the same type in any color, and `type_color` from the first of the same type and color, a slot with the same filament, vendor, and color first. It SHALL skip the empty slot and the external spool and suppress the pause alert on success. Valve Oil UI and the VO screen SHALL offer it in Settings → Printer with a Box.

#### Scenario: Same type in another color
- **WHEN** slot 1A with black PLA Matte runs out with `type`, 1B holds white PLA Silk, and 1C holds PLA-CF
- **THEN** the print continues from 1B at its temperature, the tool uses 1B for the rest of the print, and no pause alert plays

#### Scenario: Same type and color
- **WHEN** slot 1A with black PLA Matte runs out with `type_color`, 1B holds white PLA Silk, and 1C holds black PLA Basic
- **THEN** the print continues from 1C

#### Scenario: Several spools in turn
- **WHEN** 1A runs out and the print continues from 1B, and later 1B runs out while 1C holds PLA
- **THEN** the print continues from 1C

## ADDED Requirements

### Requirement: A Box runout waits for the toolhead sensor
With a USB Box, Valve Oil SHALL ignore QIDI's distance-based runout (`AUTO_RELOAD_FUNC`), so a print uses the filament in the tube and the toolhead sensor takes the runout. It SHALL keep QIDI's `auto_reload_detect` on, so a tool change after a slot runs out purges the rest at the chute. Until saved, `vo_box_runout` SHALL follow the settings it replaced (`vo_box_runout_auto_continue` on is `type`, `auto_reload_detect` on is `type_color`, else `pause`), and Klipper's first start SHALL save it.

#### Scenario: Pause
- **WHEN** a Box slot's tail passes the hub without an order with `pause`
- **THEN** the print carries on without a purge and pauses for the operator when the toolhead sensor runs out, with the pause alert and the slots offered

#### Scenario: The toolhead sensor is off
- **WHEN** a Box slot runs out with the toolhead filament sensor turned off
- **THEN** the print carries on without pausing

#### Scenario: Updating from QIDI's reload
- **WHEN** Klipper starts with `auto_reload_detect` on and `vo_box_runout` unsaved
- **THEN** `vo_box_runout` is saved as `type_color` and `auto_reload_detect` stays on
