# Spec Delta

## MODIFIED Requirements

### Requirement: Standby
With Klipper ready and Moonraker connected, the VO screen SHALL show the selected screensaver after the idle timeout between prints, and during prints if enabled. A paused print SHALL wake it. A calibration step started from the screen's Settings → Calibration SHALL keep it awake until the step ends. Off SHALL turn the backlight off, and a screensaver with nothing to show SHALL show the clock. A touch SHALL wake the VO screen at the operator's brightness without acting on what was under the finger.

#### Scenario: Idle printer
- **WHEN** no print is running, paused, or starting, no touchscreen calibration is active and nobody touches the screen for the set idle time
- **THEN** the VO screen shows the operator's screensaver

#### Scenario: Calibration outlasts the idle time
- **WHEN** a calibration step started on the VO screen runs longer than the idle time without a touch
- **THEN** the screen stays awake until the step ends, even on another tab
- **AND** the normal idle timer resumes after completion, failure or interruption

#### Scenario: Long print with sleep disabled
- **WHEN** sleeping during prints is off and a print runs longer than the set idle time without a touch
- **THEN** the VO screen keeps showing the print

#### Scenario: Long print with sleep enabled
- **WHEN** sleeping during prints is on and a print runs longer than the set idle time without a touch
- **THEN** the VO screen shows its screensaver

#### Scenario: Paused print
- **WHEN** sleeping during prints is on and a print pauses while the VO screen sleeps
- **THEN** the VO screen wakes

#### Scenario: Clock
- **WHEN** the screensaver is Clock and the VO screen sleeps
- **THEN** it shows the clock, the printer's name and icon, and the heater temperatures

#### Scenario: Off
- **WHEN** the screensaver is Off and the VO screen sleeps
- **THEN** the backlight turns off, and a touch turns it back on at the operator's brightness

#### Scenario: A print with a timelapse
- **WHEN** the Gallery shows a finished print whose timelapse saved a picture of its last frame
- **THEN** the Gallery shows that picture, and for a print without one, its slicer thumbnail

#### Scenario: Nothing to show yet
- **WHEN** the screensaver is Gallery on a printer with no finished print, or Spools on one without a Box
- **THEN** the VO screen shows the clock

#### Scenario: Stats from Moonraker's totals
- **WHEN** the screensaver is Stats on a printer with finished prints, and Moonraker reports its job totals as decimals such as `12.0`
- **THEN** the VO screen shows Stats with those totals rather than the clock
