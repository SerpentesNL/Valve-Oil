# Spec Delta

## ADDED Requirements

### Requirement: Guided full calibration follows the printer's safe sequence
Valve Oil UI and the VO touchscreen SHALL offer a full calibration path, including after installation, in the order input shaper, phase correction where the printer supports it, a full bed mesh, and print Z offset. Input shaper SHALL run Shake&Tune's calibration of both axes. The bed step SHALL run Z tilt where the printer has it, then a full mesh saved as the `default` profile, and SHALL NOT run QIDI's `M4029` or change the print Z offset. Existing individual tools SHALL remain available.

#### Scenario: Finding and following calibration
- **WHEN** an operator opens Settings → Calibration on the VO screen or Tune → Full calibration in the browser
- **THEN** the guide shows each step with what it does and about how long it takes, and the next action, without adding a main navigation item or showing firmware commands
- **AND** localized controls remain readable on both touchscreen sizes and narrow browsers

#### Scenario: After a toolhead firmware flash
- **WHEN** Valve Oil UI reports that input shaper needs recalibration after a toolhead firmware flash
- **THEN** its warning opens the full calibration path, where input shaper runs before the bed mesh and print Z offset is last

#### Scenario: Existing calibrated printer
- **WHEN** the printer has a saved input shaper with no recalibration warning, motors that need no phase correction, and a saved `default` mesh
- **THEN** those steps show as done, each with a way to run it again, and the path leads to print Z offset

#### Scenario: Following measurements
- **WHEN** input shaper sweeps or the bed mesh probes during full calibration
- **THEN** both interfaces show the axis and frequency the sweep has reached, or mark each probed mesh point, counting a point probed twice once and Z tilt's probes not at all
- **AND** the touchscreen animates only while the guide shows, and time alone never adds a measurement

### Requirement: Full calibration never implies a printer action finished early
The full calibration path on either interface SHALL show an action as in progress until the printer confirms its completion. A failed or interrupted action SHALL NOT advance to the next step or be retried automatically. A restart or lost connection during a save SHALL leave the result unconfirmed until the operator checks it.

#### Scenario: A calibration is still moving
- **WHEN** homing, resonance measurement, motor measurement, Z tilt, or mesh probing has not finished
- **THEN** the path shows the active step and does not send its command again

#### Scenario: Returning to the guide
- **WHEN** an operator leaves the guide and returns during a run
- **THEN** the same operation remains in progress and a late reply from an interrupted run cannot complete a later one

#### Scenario: Connection lost after a bed save
- **WHEN** the printer disconnects or restarts before it confirms the bed mesh
- **THEN** the path does not label the step done, and offers a way to inspect the saved mesh before the operator confirms it

### Requirement: Calibration actions respect printer state and preserved settings
The path on either interface SHALL refuse to start a calibration while a print is running or paused, another command runs, or Klipper is unavailable. Each step SHALL home first and start only after the operator confirms what the printer will do. A refused, failed, or interrupted calibration SHALL NOT claim saved results or silently start the next step.

#### Scenario: Printing or paused
- **WHEN** the operator opens full calibration while a print is printing or paused
- **THEN** the ordered path remains visible, but its moving actions cannot start and say why

#### Scenario: Heater still on before shaper
- **WHEN** a heater has a nonzero target before input shaper calibration
- **THEN** the action cannot start until heating is stopped

#### Scenario: A step asks first
- **WHEN** the operator starts a step on an idle printer
- **THEN** the interface names the movement and asks to clear the bed, and runs the step only after confirmation

## MODIFIED Requirements

### Requirement: Tune groups calibrations by what they measure
Tune SHALL show Full calibration first where its commands exist, then Bed, Probe and Motion. Bed holds mesh, soak, Z tilt and screws; Probe holds accuracy (charting each sample against the median), the load-cell check and endstops; Motion holds accelerometer tools. Probe's factory Z offset calibration SHALL NOT appear. A tab or tool SHALL appear only where supported. Old Calibrate and bed soak links SHALL open Probe and Bed, respectively.

#### Scenario: Operator opens Tune
- **WHEN** the operator opens Tune on a printer with Shake&Tune, a probe, a bed mesh and a `[resonance_tester]` section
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
