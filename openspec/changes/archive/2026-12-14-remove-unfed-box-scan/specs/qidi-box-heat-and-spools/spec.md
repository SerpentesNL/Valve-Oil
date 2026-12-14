## MODIFIED Requirements

### Requirement: Manual Box tag reads with filament loaded
Valve Oil UI and the VO screen SHALL offer a manual tag read only for a Box slot with filament at its inlet and SHALL explain when the Box controller needs filament unloaded first.

#### Scenario: No filament at the inlet
- **WHEN** the operator selects a slot with no filament at its inlet
- **THEN** neither interface offers a read, turns the spool to find a tag or lets the operator assign a nearby tag to the slot

#### Scenario: Another slot is loaded
- **WHEN** 1A is loaded and the operator selects 1B with filament at its inlet or edits its filament between prints
- **THEN** both views say to unload 1A before reading the tag and send neither a read nor an unload command

#### Scenario: The external spool is loaded
- **WHEN** the external spool is loaded between prints and a Box slot has filament at its inlet
- **THEN** both interfaces offer a controller read with the hub clear and withhold it if the hub detects filament

#### Scenario: The path clears
- **WHEN** the operator unloads the filament and the Box is idle with filament at the selected inlet
- **THEN** the explanation clears and the operator can request a read without an automatic retry
