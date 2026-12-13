# Spec Delta

## ADDED Requirements

### Requirement: Guided full calibration follows the printer's safe sequence
Valve Oil UI and the VO touchscreen SHALL offer a full calibration path, including after installation, with one confirmation for input shaper followed automatically by full bed leveling. A confirmed bed save SHALL end the run without starting or requesting a print. The path SHALL use the installed printer's calibration commands rather than treating an isolated mesh measurement as full bed leveling. Existing individual tools SHALL remain available.

#### Scenario: Finding and following calibration
- **WHEN** an operator opens Settings → Calibration on the VO screen or Tune → Full calibration in the browser
- **THEN** the guide shows the next action and what to prepare, without adding a main navigation item or showing firmware commands
- **AND** localized controls remain readable on both touchscreen sizes and narrow browsers

#### Scenario: After a toolhead firmware flash
- **WHEN** Valve Oil UI reports that input shaper needs recalibration after a toolhead firmware flash
- **THEN** its warning opens the full calibration path, where input shaper runs before full bed leveling

#### Scenario: Existing calibrated printer
- **WHEN** the printer has a saved input shaper calibration and no recalibration warning
- **THEN** full calibration still measures both axes and levels the bed without another prompt

### Requirement: Full calibration never implies a printer action finished early
The full calibration path on either interface SHALL show an action as in progress until the printer confirms its completion. A failed or interrupted action SHALL NOT advance to the next step or be retried automatically. A restart or lost connection during a save SHALL leave the result unconfirmed until the operator checks it.

#### Scenario: A calibration is still moving
- **WHEN** homing, resonance measurement, heating, nozzle cleaning, leveling, or mesh probing has not finished
- **THEN** the path shows the active step and does not send its command again

#### Scenario: Following measurements on the printer
- **WHEN** the printer reports a resonance sweep or a mesh point during full calibration
- **THEN** the touchscreen shows the vibrating head and waves during the sweep or highlights the measured locations on the bed, counting repeated samples at one location only once
- **AND** the front row appears at the bottom of the mesh, with the left side of the bed on the left
- **AND** time alone never adds measurements, and animation stops when the guide is hidden, the panel sleeps or measurement stops

#### Scenario: Returning to the guide
- **WHEN** an operator leaves the guide and returns during a run
- **THEN** the same operation remains in progress and a late reply from an interrupted run cannot complete a later one

#### Scenario: Connection lost after a bed save
- **WHEN** the printer disconnects or restarts before it confirms the bed routine
- **THEN** the path does not label the routine completed, and offers a way to inspect its saved mesh before trying again

### Requirement: Calibration actions respect printer state and preserved settings
The path on either interface SHALL refuse to start a calibration while a print is running or paused, another command runs, or Klipper is unavailable. Before starting the run it SHALL disclose that QIDI's routine heats and moves the printer, saves calibration, and resets the print Z offset. A refused, failed, or interrupted calibration SHALL NOT claim saved results or silently start the next step.

#### Scenario: Printing or paused
- **WHEN** the operator opens full calibration while a print is printing or paused
- **THEN** the ordered path remains visible, but its moving actions cannot start and say why

#### Scenario: Heater still on before shaper
- **WHEN** a heater has a nonzero target before input shaper calibration
- **THEN** the action cannot start until heating is stopped

#### Scenario: Bed leveling asks first
- **WHEN** the operator starts QIDI's full bed routine on an idle printer
- **THEN** the UI first names the movement, heating, saving, and print Z-offset reset, and runs it only after confirmation

## MODIFIED Requirements

### Requirement: Tune groups calibrations by what they measure
Tune SHALL show Full calibration first where its commands exist, then Bed, Probe and Motion. Bed holds mesh, soak, Z tilt and screws; Probe holds accuracy (charting each sample against the median), the load-cell check and endstops; Motion holds accelerometer tools. Probe's factory Z offset calibration SHALL NOT appear. A tab or tool SHALL appear only where supported. Old Calibrate and bed soak links SHALL open Probe and Bed, respectively.

#### Scenario: Operator opens Tune
- **WHEN** the operator opens Tune on a printer with QIDI's full bed routine, a probe, a bed mesh and a `[resonance_tester]` section
- **THEN** Tune shows Full calibration first, followed by Bed, Probe and Motion, and preserves each individual tool

#### Scenario: Probe accuracy result
- **WHEN** a probe accuracy run has finished and the console still holds every one of its samples
- **THEN** Probe charts each of the run's samples in order with its range, and shows the run's range, deviation, average, median, lowest and highest

#### Scenario: Printer without an accelerometer test
- **WHEN** the printer has no `[resonance_tester]` section
- **THEN** Tune shows no Motion tab

### Requirement: Tune shows the camera and explains each calibration
Tune SHALL use the page's full width. Full calibration, Bed, Probe and Motion SHALL show the printer's camera beside their calibrations, the camera Home shows first or else the first camera, and none on a printer without one. Each individual tool SHALL have a help button beside its title that opens what it does and how to use what it finds, and shows nothing until opened. Full calibration SHALL explain each ordered step and its risks in place.

#### Scenario: Watching a calibration run
- **WHEN** the operator runs a calibration from Bed, Probe or Motion on a printer with a camera
- **THEN** the camera shows beside the calibration's controls while it runs

#### Scenario: Opening help
- **WHEN** the operator opens a calibration's help on any screen width
- **THEN** a panel says what the calibration does and how to use its result, fits on the screen, and closes on a click elsewhere, Escape, or scrolling

#### Scenario: Full calibration guidance
- **WHEN** the operator opens Full calibration
- **THEN** the ordered steps explain their effects and risks without requiring the operator to open a separate help panel
