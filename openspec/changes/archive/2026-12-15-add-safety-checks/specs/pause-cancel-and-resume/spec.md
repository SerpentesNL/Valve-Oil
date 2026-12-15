## ADDED Requirements

### Requirement: Power-loss resume restores the printer before other commands run
While the vendor power-loss resume restores the printer, other G-code commands SHALL wait for the restore to finish, as they wait between a print's lines, on every printer. A command that holds the G-code lock while it waits for the print to stop, such as a pause or cancel, SHALL get the restore as the vendor runs it. A restore that fails SHALL end the print as a print line that fails does, with the heaters off.

#### Scenario: A command sent during the restore
- **WHEN** the operator sends a command, such as a home or park, while the resume homes, heats, or moves the toolhead back
- **THEN** the command runs once the restore has finished, and the print carries on

#### Scenario: The restore fails
- **WHEN** a command in the restore fails
- **THEN** the print ends with the nozzle and bed heaters off

### Requirement: Power-loss resume doesn't run the start G-code over the part
When the resume record is past the print file's first layer-change line, the `SET_PRINT_STATS_INFO CURRENT_LAYER` line both slicers write before each layer, the resume SHALL restart the file no earlier than that line, on every printer. A record before it, or a file without one, SHALL restart where the vendor resume does.

#### Scenario: Power lost early in the first layer
- **WHEN** power is lost while the first layer prints and the vendor's restart would fall inside the start G-code
- **THEN** the print carries on from the first layer's start without homing, probing, or priming again

#### Scenario: Power lost during the start G-code
- **WHEN** the record is still inside the start G-code
- **THEN** the resume runs the start G-code again, as the vendor resume does

### Requirement: Every resume waits for filament at the toolhead
The operator's `RESUME_PRINT` on a paused print SHALL apply `RESUME`'s filament check. While the toolhead's filament switch reports no filament it SHALL be refused, saying to load filament first, unless Use QIDI Box is off and the operator turned external-spool runout pausing off with `VO_FILAMENT_SENSOR ENABLE=0`. `RESUME_PRINT` run inside `RESUME` or the vendor's `TRY_RESUME_PRINT` SHALL run as before.

#### Scenario: RESUME_PRINT on a runout pause
- **WHEN** the operator sends `RESUME_PRINT` while a print is paused for a runout and the toolhead has no filament
- **THEN** it's refused with `Load filament before resuming the print. The toolhead's filament sensor sees none.`, the print stays paused, and nothing moves

### Requirement: A print ends only through the cancel
The operator's `SDCARD_RESET_FILE` SHALL be refused while a print is running or paused, as it would end the print without the cancel and leave its heaters on. Once the print has ended it SHALL run as before.

#### Scenario: Reset during a print
- **WHEN** the operator sends `SDCARD_RESET_FILE` while a print is running or paused
- **THEN** it's refused with `SDCARD_RESET_FILE can't run while a print is running or paused. Cancel the print first.` and the print goes on or stays paused

#### Scenario: Done after a print
- **WHEN** Valve Oil UI's or the VO screen's Done, or Fluidd's reset, sends `SDCARD_RESET_FILE` after a print has ended
- **THEN** it clears the print as before

### Requirement: The operator's homing and moves wait for the print
While a print runs or is paused, Valve Oil SHALL refuse the homing, probing, leveling, and Z-moving commands the operator sends through Moonraker, and while it runs also the operator's parks, nozzle tools, `G91`, and a `G92` that sets X, Y, or Z, on every printer (`installer/klipper/extras/print_guard.py` lists them). The print file's own commands, and those a macro or the vendor's flows send inside a command, SHALL run as before.

#### Scenario: Homing during a print
- **WHEN** the operator sends `G28`, `BED_MESH_CALIBRATE`, or `Z_TILT_ADJUST` from the touchscreen, Fluidd, or the console while a print runs or is paused
- **THEN** it's refused with `<command> can't run while a print is running or paused. Cancel the print first.`, and nothing moves

#### Scenario: A change of coordinates during a print
- **WHEN** the operator sends `G91`, or a `G92` that sets X, Y, or Z, while a print runs
- **THEN** it's refused with `<command> can't run while a print is running. Pause the print first.`

#### Scenario: Moving the toolhead aside while paused
- **WHEN** the operator jogs, parks, or cleans the nozzle while a print is paused, then resumes
- **THEN** the moves run, and `RESUME` puts back the print's position and coordinates

#### Scenario: The print's own start G-code
- **WHEN** a print's start G-code homes, levels, and probes
- **THEN** it runs as it does without the guard, for stock and Valve Oil slicer G-code

#### Scenario: Valve Oil's moves after a changed frame
- **WHEN** a `G91` or `G92` reached the printer before a cancel, a resume, or the end of a print
- **THEN** Valve Oil's moves to the chute, its wipes, and its park go where they do without it
