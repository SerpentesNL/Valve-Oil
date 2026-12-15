## MODIFIED Requirements

### Requirement: Bed soak test
Valve Oil's configuration SHALL provide an operator-run bed soak test that sets up as print start does, measures one full-bed mesh with the bed and chamber heaters off, then heats the bed and, optionally, the chamber and measures further meshes until it ends. The nozzle SHALL stay at print start's probing temperature throughout, and Z tilt adjust SHALL run only during setup.

#### Scenario: Test runs to the end
- **WHEN** an operator starts the test while the printer is idle, giving a bed target, an optional chamber target, a mesh size, a time limit, whether to stop once the bed stops moving, and whether to keep heating afterwards
- **THEN** the nozzle heats to print start's probing temperature, and the printer homes, wipes the nozzle at the chute, runs Z tilt adjust, homes Z again, and measures one mesh, all before the bed and chamber heaters turn on
- **AND** the bed and chamber temperatures, the step the test is on, and each new mesh's results are available live while it runs
- **AND** with stopping enabled, the test ends once the bed has stopped moving and the chamber, if heated, has reached its wait temperature or stopped warming. Otherwise it ends at the time limit
- **AND** the run's settings, temperatures, meshes, and results are saved as a run file that stays after the test

#### Scenario: Test is refused
- **WHEN** a print is running or paused, a test is already running, a target is outside that heater's limits, or a chamber target is given on a printer without a chamber heater
- **THEN** nothing moves or heats, and the console says why

#### Scenario: Operator stops the test
- **WHEN** an operator stops the test
- **THEN** the heaters the test turned on turn off at once, unless the operator asked to keep heating, and the test ends no later than the end of the mesh being measured
- **AND** when it is stopped through Klipper's API, as Valve Oil UI's and Fluidd's **Stop** do, the probing in progress ends before its next probe sample, with the test reported as stopped
- **AND** the results so far are reported and saved

#### Scenario: Something else takes over the printer
- **WHEN** a print starts, or something other than the test changes the bed, chamber, or nozzle target, while the test runs
- **THEN** the test ends and says why
- **AND** a print keeps every heater as it is, and a changed target keeps that heater as it is, while the other heaters the test turned on turn off

#### Scenario: Homing or probing fails
- **WHEN** homing, Z tilt adjust, or a probe fails during the test
- **THEN** the test ends, its heaters turn off, and the console and the saved run say what failed
