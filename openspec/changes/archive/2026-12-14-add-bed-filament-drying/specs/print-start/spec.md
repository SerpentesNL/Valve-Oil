## ADDED Requirements

### Requirement: Filament drying on the bed
Between prints, Valve Oil configuration SHALL dry filament on the bed at a temperature from 40 to 100 °C for 1 to 24 hours. It SHALL home what isn't homed, move the bed almost to the bottom and the toolhead just in front of the waste chute, then heat the bed and, where the printer has one, the chamber to the drying temperature. It SHALL hold the bed at least 3 °C below the bed heater's `max_temp`. The printer's status SHALL report the dry's temperature and when it ends.

#### Scenario: A dry started
- **WHEN** an operator starts a 70 °C dry for 12 hours on a Max 4 with X and Y homed and Z unhomed
- **THEN** the printer homes Z, lowers the bed almost to the bottom, parks the toolhead just in front of the waste chute, heats the bed to 70 °C and the chamber to 65 °C, and reports that the dry ends 12 hours later

#### Scenario: Asked for more than 24 hours or outside 40 to 100 °C
- **WHEN** a dry is asked for 30 hours, or at 120 °C
- **THEN** the dry doesn't start, nothing moves or heats, and the console says the allowed range

#### Scenario: During a print
- **WHEN** a dry is asked for while a print is printing or paused, or while Valve Oil's installer runs
- **THEN** the dry doesn't start, nothing moves or heats, and the console says why

#### Scenario: A printer without a chamber heater
- **WHEN** a dry starts on a Smart 5
- **THEN** only the bed heats, and the exhaust fan stays off

#### Scenario: A dry hotter than the bed allows
- **WHEN** a 90 °C dry starts on a Smart 5, whose bed heater's `max_temp` is 85 °C
- **THEN** the bed heats to 82 °C, and the console says the bed holds at most 82 °C for a dry

### Requirement: A bed dry ends on its own schedule
A bed dry SHALL turn the bed and the chamber off when its time runs out, when the operator stops it, or when any command turns the bed off. Klipper's idle timeout SHALL NOT end it. A bed target changed to another nonzero value SHALL keep the dry running. Nothing SHALL move when a dry ends. After a Klipper restart or a power cut, nothing SHALL heat until an operator starts it.

#### Scenario: The time runs out
- **WHEN** a dry's time runs out
- **THEN** the bed and the chamber turn off, the auxiliary fan goes back to its earlier speed, the bed and toolhead stay where they are, and the status reports no dry

#### Scenario: Stopped, or the bed turned off
- **WHEN** the operator stops the dry, or a cool down or `M140 S0` turns the bed off during it
- **THEN** the dry ends as when its time runs out

#### Scenario: Longer than the idle timeout
- **WHEN** a 24-hour dry passes Klipper's 12-hour idle timeout
- **THEN** the bed and the chamber keep their targets, and the dry ends after 24 hours

#### Scenario: Klipper restart or power cut
- **WHEN** Klipper starts again after a restart or a power cut during a dry
- **THEN** no heater has a target, and the status reports no dry

### Requirement: Fans during a bed dry
While a bed dry heats the chamber, it SHALL run the auxiliary fan at the saved chamber-heat speed `vo_chamber_heat_aux_fan` without slowing a faster fan, and SHALL keep the exhaust fan off. The dry SHALL put back the auxiliary fan's earlier speed when it ends.

#### Scenario: Default speed
- **WHEN** a dry starts on a Max 4, Plus 5, or Q2 with `vo_chamber_heat_aux_fan` unsaved
- **THEN** the auxiliary fan runs at 50% and the exhaust fan stays off until the dry ends

#### Scenario: Auxiliary fan turned off
- **WHEN** `vo_chamber_heat_aux_fan` is `0`
- **THEN** the dry leaves the auxiliary fan as it is

### Requirement: No print start or homing during a bed dry
While a bed dry runs, Valve Oil configuration SHALL refuse a print start, a power-loss resume, and homing, and SHALL say that filament is drying on the bed and the dry must be stopped first. The refusal SHALL leave the dry, the heaters, and the fans as they were.

#### Scenario: Print started during a dry
- **WHEN** a print is started from Valve Oil UI, the VO screen, the slicer, or QIDI's touchscreen while the bed dries
- **THEN** the print doesn't start, nothing moves, and the operator is told to stop the dry first

#### Scenario: Homing during a dry
- **WHEN** `G28`, or a command that homes before probing, runs while the bed dries
- **THEN** nothing moves, the command stops with the same message, and the dry carries on

#### Scenario: After the dry
- **WHEN** a print is started after the dry has ended or been stopped
- **THEN** the print starts as it would have without the dry

## MODIFIED Requirements

### Requirement: Chamber heating stays within the printer's cap
Where a printer profile sets `chamber_max_temp`, Valve Oil's chamber wait, the staggered start, the bed soak test, and a bed dry SHALL lower a higher chamber target to it, and the chamber wait SHALL wait for at most 3 °C below it. A bed dry on a printer without the value SHALL hold the chamber at least 3 °C below the chamber heater's `max_temp`. Printers without the value SHALL otherwise behave as before.

#### Scenario: A chamber target above the Q2's cap
- **WHEN** a print start, bed soak test, or bed dry asks a Q2 for a chamber above 65 °C
- **THEN** the chamber heats to 65 °C, as QIDI's Q2 `M141` does, and print start waits for no more than 62 °C

#### Scenario: A bed dry hotter than the chamber heater allows
- **WHEN** a 90 °C bed dry runs on a Max 4 or Plus 5, whose chamber heater's `max_temp` is 68 °C
- **THEN** the bed heats to 90 °C and the chamber to 65 °C
