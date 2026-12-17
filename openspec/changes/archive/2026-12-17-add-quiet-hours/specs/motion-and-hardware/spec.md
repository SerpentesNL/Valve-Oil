## ADDED Requirements

### Requirement: Quiet hours run between two hours
With `vo_quiet_hours` saved on, quiet hours SHALL run from the hour `vo_quiet_hours_start` to the hour `vo_quiet_hours_end` on the printer's clock, in its time zone, across midnight when the end is earlier, and SHALL never run when the two are the same. They SHALL start and end within a second of the hour or of the setting changing, and a Klipper restart inside them SHALL start them again.

#### Scenario: Across midnight
- **WHEN** quiet hours are set from 22 to 8
- **THEN** they run at 23:00 and at 07:00, and not at noon

#### Scenario: The same hour
- **WHEN** the start and end hours are the same
- **THEN** quiet hours never run

### Requirement: Quiet hours slow a running print
While quiet hours run, a running print's moves along X or Y SHALL run at `vo_quiet_hours_speed` percent of the speed they ask for, and its acceleration SHALL be that percent of the acceleration the print last asked for, whatever M204 or SET_VELOCITY_LIMIT ACCEL it sends. Moves along Z or E alone, M220's speed factor, and moves outside a running print SHALL be unchanged. When they end or the print stops running, it SHALL get back the acceleration it last asked for.

#### Scenario: A print through the night
- **WHEN** quiet hours run from 22 to 8 at 50% and a print runs at 23:00
- **THEN** its moves along X or Y run at half their speed and its acceleration is half of what it asks for, while its retracts keep their speed
- **AND** at 08:00 its moves run at the speed and acceleration it asks for

#### Scenario: A paused print
- **WHEN** a print is paused inside quiet hours
- **THEN** moves the operator makes run at the speed they ask for

### Requirement: Quiet hours hold the exhaust fan down
While quiet hours run, the exhaust fan SHALL run no faster than `vo_quiet_hours_exhaust` percent, whether the print file or the operator asks for more. When they end, it SHALL get back the last speed asked for, unless it was turned down or off meanwhile. The part cooling, auxiliary, hotend, and board fans SHALL be unchanged.

#### Scenario: The print asks for more
- **WHEN** quiet hours with a 40% limit start while the exhaust fan runs at 100%
- **THEN** the fan runs at 40%, and at 40% again when the print asks for 80%
- **AND** when they end it runs at 80%

#### Scenario: Turned off meanwhile
- **WHEN** the exhaust fan is turned off inside quiet hours
- **THEN** it stays off when they end

### Requirement: Quiet hours keep the lights off
While quiet hours run with `vo_quiet_hours_lights` on, the chamber light and the RGB light SHALL turn off as they start and after a print with timelapse on, and SHALL be left as they are during a print with timelapse on. The load alert SHALL leave the RGB light alone. Each light that was on SHALL come back on when they end.

#### Scenario: Through the night
- **WHEN** quiet hours start with the chamber light on
- **THEN** it turns off, and turns back on when they end

#### Scenario: A print with timelapse on
- **WHEN** a print with timelapse on starts inside quiet hours with the lights off
- **THEN** the lights that were on come back on for the print, and go off again when it ends

### Requirement: Quiet hours silence the beeper
While quiet hours run with `vo_quiet_hours_beeper` on, the beeper SHALL play nothing, from M300, a pause, or the load alert, and a print SHALL carry on as it would with the beeper sounding.

#### Scenario: A song in the print file
- **WHEN** the print file plays M300 notes inside quiet hours
- **THEN** the beeper stays silent and the print carries on
