## ADDED Requirements

### Requirement: Background actions wait for what the printer is doing
A Valve Oil timer, delayed command, or event handler that moves, heats, sets a fan, or acts on a print SHALL check the printer's state when it runs, not when it was scheduled. It SHALL leave a print, a probe, a home, and another flow's motors alone, except the listed safety stops.

#### Scenario: Background work comes due during homing or probing
- **WHEN** a background action comes due while the printer homes or probes
- **THEN** it doesn't move the toolhead or a motor the probe uses, and Klipper doesn't shut down

#### Scenario: Background work comes due during a print
- **WHEN** a background action comes due while a print is running, paused, or ending, or during a Box flow
- **THEN** it doesn't start, pause, resume, or end the print, or move what the print or flow is using, except the step-loss monitor's stops, the pause timeout's cancel, Box flow safety stops, and `box_spool_roll` turning empty slots on their own queue

#### Scenario: Between prints and after a restart
- **WHEN** a background action comes due after a print ends with the part on the bed, or after Klipper restarts with a print paused
- **THEN** it doesn't home or probe Z, and a resume starts at the print's height with filament at the toolhead
