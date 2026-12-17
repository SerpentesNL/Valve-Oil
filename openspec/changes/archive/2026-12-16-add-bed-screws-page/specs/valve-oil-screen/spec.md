## ADDED Requirements

### Requirement: Klipper's by-hand bed screw helper wakes the VO screen
When Klipper's by-hand bed screw helper starts, the VO screen SHALL wake from its screensaver and stay awake while the helper waits at a screw, as for a calibration step started on the screen. A bed screw check started on the screen SHALL keep it awake until it ends.

#### Scenario: Helper starts while the screen sleeps
- **WHEN** `BED_SCREWS_ADJUST` starts while the VO screen sleeps
- **THEN** the VO screen wakes on its Bed screws page and stays awake until the helper ends

#### Scenario: Check outlasts the idle time
- **WHEN** a bed screw check started on the VO screen runs longer than the idle time without a touch
- **THEN** the screen stays awake until the check ends, and the idle timer resumes after it
