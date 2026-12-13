## MODIFIED Requirements

### Requirement: Manual Box tag reads with filament loaded
Valve Oil UI and the VO screen SHALL offer to scan an unfed spool on a supported Box between prints without unloading another slot and SHALL explain when a fed slot needs an unload before a controller read.

#### Scenario: Another slot is loaded
- **WHEN** 1A is loaded and the operator confirms a scan of an unfed spool in 1B from the slot view or filament editor
- **THEN** only 1B turns for one bounded scan, without feeding filament or writing a tag
- **AND** if 1B has filament in its inlet instead, both views explain that the controller read needs 1A unloaded and send neither command

#### Scenario: The path clears
- **WHEN** the operator unloads the filament and the Box is idle with filament at the selected inlet
- **THEN** the explanation clears and the operator can request a read without an automatic retry

#### Scenario: A reader sees one or more tags
- **WHEN** a scan finishes
- **THEN** both interfaces distinguish the tags by short identifier, decoded filament and colors when known, and detection count, without choosing one
- **AND** only the tag the operator confirms for that slot counts as a read for Spoolman

#### Scenario: A scan cannot be used
- **WHEN** no tag is found, the operator dismisses the result, the scan fails or is replaced, the slot is fed, a print starts or pauses, the connection is lost or Klipper restarts
- **THEN** neither interface automatically repeats a scan or assigns a tag, and stale choices cannot be applied
