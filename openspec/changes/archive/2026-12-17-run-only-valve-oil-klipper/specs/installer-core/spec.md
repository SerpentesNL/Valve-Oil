## MODIFIED Requirements

### Requirement: Install repairs a halted Klipper
An install or update over an existing Valve Oil installation SHALL be able to repair a Klipper that isn't ready, halted on an error such as a configuration error, shut down, or failing to start, by installing Valve Oil's Klipper files and host changes, Valve Oil's Klipper included, and restarting Klipper before it commits them.

#### Scenario: Klipper files first, then restart, then everything else
- **WHEN** an install or update over an existing installation starts while Moonraker reports Klipper halted on an error or shut down, or while neither Moonraker nor Klipper's API socket can reach Klipper and Valve Oil's launcher has started it at least three times in a row without it becoming ready
- **THEN** the printer counts as idle for the install, because a Klipper in any of these states cannot be printing
- **AND** no saved variable is read or written before the files, extra modules, and patches are written
- **AND** the install then makes its system changes, Valve Oil's Klipper among them, and before it commits them restarts the Klipper service without asking, with a firmware restart when Klipper comes back on a board left shut down
- **AND** once Klipper is ready under a new process, it commits its state with the system changes, verifies pending saved-variable expectations, and initializes, enables, and maps saved variables as a normal install would
- **AND** only then does it go on to the boot logo, the automatic-update settings, and the board firmware

#### Scenario: Klipper still does not start
- **WHEN** Klipper is not ready under a new process after that restart
- **THEN** the install puts back every system change, Valve Oil's Klipper included, and every file and its state as they were before the run, requests one more Klipper restart so Klipper runs the files on disk, and fails
- **AND** it writes no boot logo, flashes no board, changes no automatic-update setting, writes no saved variable, keeps pending saved-variable expectations, and schedules no reboot
- **AND** the operator is told to fix the reported error and run the installer again
