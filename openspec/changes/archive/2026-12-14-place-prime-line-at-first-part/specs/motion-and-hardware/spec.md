## MODIFIED Requirements

### Requirement: Smart 5 motion follows its own hardware
On the Smart 5, Valve Oil's macros SHALL use the Smart 5's homing sequence, positions, cutter, wiper, scrape, and waste-chute coordinates under the same macro names as on the other printers, and SHALL issue no TMC driver or QIDI closed-loop driver command.

#### Scenario: Smart 5 homing uses QIDI's touches without staging moves
- **WHEN** X or Y homes on a Smart 5
- **THEN** X and Y don't move before they home, and a full or X/Y home touches Y, X, Y, and X, as on every printer
- **AND** each axis's first touch is QIDI's single touch at QIDI's homing current and its second QIDI's checked second homing, and each backs off 20 mm
- **AND** no `SET_TMC_CURRENT`, closed-loop homing mode, or enforce-mode command is sent

#### Scenario: Smart 5 nozzle moves stay within its travel
- **WHEN** Valve Oil's cut, wipe, chute, scrape, park, or print-start moves run on a Smart 5
- **THEN** they use the Smart 5's coordinates, all inside its configured X −2–185 and Y −4–200 travel

#### Scenario: Smart 5 rear moves stay inside its chute window
- **WHEN** a Valve Oil macro or a project Smart 5 slicer pack moves the toolhead behind Y 180 on a Smart 5
- **THEN** the toolhead stays between X 66 and X 100 for the whole move, including where it crosses Y 180
- **AND** a move from behind Y 180 onto the bed comes straight forward to Y 180 first, including the travel after a filament change, pause, or cancelled part, and before probing

#### Scenario: Smart 5 leaves the chute after a finished load, unload, eject, cancel, or print end
- **WHEN** a QIDI Box or external spool load, unload, or eject finishes at the waste chute between prints, from Valve Oil UI, the VO screen, QIDI's touchscreen, or the console, or `CANCEL_PRINT` parks at the chute, or a print ends with Valve Oil's end G-code
- **THEN** the toolhead then comes straight forward along Y, keeping X, to Y 169, clear of the rear window
- **AND** a filament change or unload during a print that goes on printing, a flow that pauses for the operator or is stopped, and QIDI's touchscreen load waiting for filament stay at the chute

#### Scenario: Smart 5 rear-bed scrape follows the probed strip height
- **WHEN** Valve Oil's print start scrapes the nozzle behind the bed on a Smart 5
- **THEN** it probes the strip once and scrapes 0.1 mm above the probed height, as QIDI's Smart 5 nozzle clean does

#### Scenario: Smart 5 top speed and probing travel are 350 mm/s and homing values stay at QIDI's
- **WHEN** install or update runs on a Smart 5
- **THEN** `max_velocity` at QIDI's 400 and bed mesh `speed` at QIDI's 150, or either above 350, including an operator's own value, become 350, and a lower one is kept
- **AND** uninstall puts back the values it changed, while they are still 350
- **AND** X/Y homing speeds and retract distances, and Z homing retract keep the Smart 5's own values

#### Scenario: Smart 5 slicer start keeps the prime line clear of the cutter
- **WHEN** a print sliced with the project's Smart 5 OrcaSlicer or QIDI Studio pack starts
- **THEN** its start path follows the Smart 5 start-print contract, with no chamber command, and the prime line stays at or left of X 160 whichever way it runs
