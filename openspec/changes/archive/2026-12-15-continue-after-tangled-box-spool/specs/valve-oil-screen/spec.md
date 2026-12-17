## ADDED Requirements

### Requirement: A tangled spool on the touchscreen
The VO screen's runout screen SHALL say after a tangled spool what Valve Oil UI says and offer the same slots, and its Resume SHALL name the slot the print resumes from as Valve Oil UI does. Its Box slots SHALL show Tangled, offer Clear Tangled through VO UI's command, and not show Load for a Tangled slot.

#### Scenario: A tangled spool on the touchscreen
- **WHEN** QIDI's Box code pauses the print because 1A's spool won't turn
- **THEN** the runout screen says the Box couldn't feed 1A, lists the same slots as VO UI, and says continuing unloads 1A first

#### Scenario: A Tangled slot on the touchscreen
- **WHEN** an operator opens a Tangled slot
- **THEN** the VO screen shows Tangled and Clear Tangled and no Load, as VO UI does
