## ADDED Requirements

### Requirement: A tangled spool on Home
After QIDI's Box code pauses a print for a tangled spool, Valve Oil UI's runout choices SHALL say the Box couldn't feed the slot and that continuing unloads it first. The job card's Resume SHALL name the slot the print resumes from: the tangled slot once its filament is freed, or a slot loaded during the pause.

#### Scenario: A tangled spool
- **WHEN** QIDI's Box code pauses the print because 1A's spool won't turn
- **THEN** the runout screen says the Box couldn't feed 1A, lists the matching slots without 1A or the external spool, and says continuing unloads 1A first
- **AND** Resume says to free 1A's filament and that the print then carries on from it

#### Scenario: Another slot loaded during the pause
- **WHEN** the operator loads 1B from the Box card during the pause
- **THEN** Resume says the print carries on from 1B

## MODIFIED Requirements

### Requirement: Box slot actions fit where the filament is
VO UI's Box card SHALL show a Box slot's Unload and Eject while its filament is at the toolhead, its Load and Eject while its filament is at the slot, Cut only for the filament at the toolhead, and none of them for an empty slot. A Tangled slot SHALL show that it's Tangled, what to do, and Clear Tangled, and SHALL NOT show Load. With no Box, the external spool SHALL show Load or Unload as the toolhead's filament sensor reads, and both when the sensor reads nothing.

#### Scenario: Filament waiting at its slot
- **WHEN** an operator selects a slot whose filament is at the slot and not loaded
- **THEN** the card shows Load and Eject, and no Unload or Cut

#### Scenario: Filament at the toolhead
- **WHEN** an operator selects the slot whose filament is loaded to the toolhead
- **THEN** the card shows Unload, Eject, and Cut, and no Load

#### Scenario: A Tangled slot
- **WHEN** an operator selects a Tangled slot whose filament is at the slot
- **THEN** the card shows Tangled, Eject, and Clear Tangled, and no Load
- **AND** Clear Tangled clears the mark, and Load shows again
