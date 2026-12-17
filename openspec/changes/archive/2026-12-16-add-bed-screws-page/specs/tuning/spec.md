## ADDED Requirements

### Requirement: Bed screw check in both UIs
Between prints, on printers with `[screws_tilt_adjust]`, Valve Oil UI's Tune → Bed and the VO screen's Settings → Calibration SHALL offer the bed screw check: home, Z tilt where the printer has it, then `SCREWS_TILT_CALCULATE`. Both SHALL show the bed from above, the stage running, and the screw being probed. Results SHALL show each screw's turn and direction, its height against the base screw, and whether it is level, within 6 minutes of a turn.

#### Scenario: Screws to turn
- **WHEN** the check finishes with screws more than 6 minutes of a turn from the base screw
- **THEN** both UIs show how many screws to turn, a dial at each one with its turn and direction, and the largest height difference from the base screw

#### Scenario: Level bed
- **WHEN** every screw is within 6 minutes of a turn
- **THEN** both UIs say the bed is level

#### Scenario: Checking again after turning screws
- **WHEN** the printer is still homed after a check
- **THEN** both UIs offer the check again without homing or Z tilt

#### Scenario: A command fails or the connection drops
- **WHEN** Klipper refuses one of the check's commands, or the connection drops while one runs
- **THEN** the check stops there, the next command isn't sent, and both UIs say why rather than showing it done

#### Scenario: During a print
- **WHEN** a print runs or is paused
- **THEN** neither UI offers the check

### Requirement: Level by hand in both UIs
Between prints, on printers with `[bed_screws]`, both UIs SHALL offer Level by hand, which homes first when the printer isn't homed and then runs `BED_SCREWS_ADJUST`. While Klipper's helper waits at a screw, both SHALL show the bed from above with that screw, the screws accepted, and Accept, Adjusted, and Abort. Printers without `[screws_tilt_adjust]` or `[bed_screws]` SHALL show only the tool they have, and a printer with neither SHALL show no bed screws.

#### Scenario: Helper started from the console
- **WHEN** `BED_SCREWS_ADJUST` starts from the console, a macro, or another client
- **THEN** the VO screen opens its Bed screws page at the screw the nozzle waits at, and Valve Oil UI opens its helper dialog where its setting asks it to

#### Scenario: Printer with neither
- **WHEN** the printer has neither `[screws_tilt_adjust]` nor `[bed_screws]`
- **THEN** Valve Oil UI's Tune → Bed and the VO screen's Settings → Calibration show no bed screws
