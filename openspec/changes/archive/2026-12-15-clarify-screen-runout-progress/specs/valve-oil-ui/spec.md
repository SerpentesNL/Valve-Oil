# Spec Delta

## MODIFIED Requirements

### Requirement: Runout choices on Home
Valve Oil UI's Home SHALL list the sources a runout can continue from, as `VO_RUNOUT_CONTINUE` accepts them: the matching Box slots, the one the runout setting would pick first and marked Suggested, and the external spool after a Box slot runout. It SHALL show for an external spool runout when a Box is connected, and say before a Box slot is chosen that it loads through the hub.

#### Scenario: External runout with a Box
- **WHEN** the external spool runs out with a Box connected
- **THEN** the runout screen lists the matching Box slots instead of the pause card

#### Scenario: Resume after a Box slot runout
- **WHEN** a Box slot runs out
- **THEN** the job card's Resume, which tries that slot again, shows only while the slot has filament at its inlet and isn't already offered as a new spool
- **AND** each choice's text wraps inside its button
