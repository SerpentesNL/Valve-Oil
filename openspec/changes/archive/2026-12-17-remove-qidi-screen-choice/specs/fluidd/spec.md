## MODIFIED Requirements

### Requirement: Touchscreen app control in Fluidd
Normal install and update SHALL let Fluidd's service controls restart, stop, and start QIDI's touchscreen app by allowing it in Moonraker's allowed-services list, independently of optional OS optimization policy, with the same recognition, preservation, and restoration as the other guarded host patches. While the VO screen is installed, starting or restarting QIDI's app from Fluidd SHALL leave the VO screen, or its fallback screen, on the touchscreen, and Fluidd SHALL offer no switch between the two apps.

#### Scenario: The touchscreen app is listed with Fluidd's services
- **WHEN** install or update finds a recognized allowed-services list without the touchscreen app
- **THEN** it backs up the list, adds the touchscreen app once, keeps the list's existing entries and line endings, and restarts Moonraker
- **AND** a list that already allows the touchscreen app is left unchanged

#### Scenario: Unrecognized or modified lists are preserved
- **WHEN** the allowed-services list is missing, is not a plain list of service names, or was modified after installation
- **THEN** it is left unchanged and recorded without failing other host patches
- **AND** uninstall restores an unchanged list to its original content and restarts Moonraker

#### Scenario: Fluidd restarts QIDI's app while the VO screen is chosen
- **WHEN** an operator starts or restarts QIDI's touchscreen app from Fluidd while the VO screen is installed
- **THEN** QIDI's app does not start and the VO screen keeps running on the touchscreen
