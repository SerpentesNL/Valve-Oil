## MODIFIED Requirements

### Requirement: Follow a Box backup order during a print
The order SHALL override both automatic settings for the source and each backup, whether the Box or the toolhead detects the runout first. When the operator picks a spool after an ordered runout, the order SHALL carry on after the picked slot, and a pick that isn't in the order SHALL pause the print when it runs out. Each print SHALL start from the saved orders.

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

#### Scenario: The USB Box detects the end of the spool first
- **WHEN** 1A runs out with 1D listed as its backup and both hold PETG under different profiles
- **THEN** the printer uses the filament still on its way to the toolhead and makes one attempt to load 1D when the toolhead runs out
- **AND** the print stays paused unless the Box reports 1D loaded and the toolhead detects filament

#### Scenario: The toolhead sensor is off
- **WHEN** the USB Box reports 1A empty with 1D listed as its backup and the toolhead filament sensor is off
- **THEN** the print pauses as a Box runout and continues from 1D
