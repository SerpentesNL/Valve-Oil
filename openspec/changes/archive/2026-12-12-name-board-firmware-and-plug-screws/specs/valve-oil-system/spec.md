## ADDED Requirements

### Requirement: Printer details name the firmware each board runs
Printer details SHALL give the firmware the mainboard, the THR, and each USB Box in box.cfg report to Klipper, beside QIDI's firmware versions from its update package, so a report shows a board that runs Valve Oil's firmware or another build. Before Klipper has reported a board's firmware, they SHALL say it is unknown.

#### Scenario: A printer whose THR runs Valve Oil's firmware
- **WHEN** an operator opens an issue from a Max 4 whose THR runs `02.02.01.08-valve-oil.1`
- **THEN** its printer details list QIDI's THR firmware `02.02.01.08` and say the THR runs `02.02.01.08-valve-oil.1`

#### Scenario: Klipper hasn't reported the boards
- **WHEN** an operator downloads a support bundle before Klipper has reported any board's firmware
- **THEN** its printer details say the boards' firmware is unknown
