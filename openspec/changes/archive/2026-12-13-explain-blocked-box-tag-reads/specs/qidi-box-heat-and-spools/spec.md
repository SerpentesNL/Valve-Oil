## ADDED Requirements

### Requirement: Manual Box tag reads with filament loaded
Valve Oil UI and the VO screen SHALL explain when the Box controller needs filament unloaded before a manual tag read.

#### Scenario: Another slot is loaded
- **WHEN** 1A is loaded and the operator selects 1B or edits its filament between prints
- **THEN** both views say to unload 1A before reading the tag and neither sends a read or unload command on a read attempt

#### Scenario: The path clears
- **WHEN** the operator unloads the filament and the Box is idle with filament at the selected inlet
- **THEN** the explanation clears and the operator can request a read without an automatic retry
