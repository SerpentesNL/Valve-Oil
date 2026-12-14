## ADDED Requirements

### Requirement: Auxiliary fan while the chamber heats
While Valve Oil's print start waits for the chamber, on a printer with a chamber heater and an auxiliary fan, it SHALL run the auxiliary fan at the saved variable `vo_chamber_heat_aux_fan`, in % from `0` to `100`, default `50`, and SHALL put back the fan's earlier speed when the wait ends. It SHALL NOT slow a faster fan. Valve Oil UI SHALL show the setting in Settings → Printer as Off, 25, 50, 75, and 100%.

#### Scenario: A cold chamber at print start
- **WHEN** a print starts with a chamber target on a Max 4, Plus 5, or Q2, with or without staggered heating, and the setting unsaved
- **THEN** the auxiliary fan runs at 50% until the chamber reaches its start threshold, then goes back to its earlier speed

#### Scenario: A fan already running faster
- **WHEN** the auxiliary fan runs at 100% when print start begins waiting for the chamber
- **THEN** the fan stays at 100% through the wait

#### Scenario: Turned off, or nothing to wait for
- **WHEN** `vo_chamber_heat_aux_fan` is `0`, or the chamber is already at its start threshold
- **THEN** print start leaves the auxiliary fan as it is

#### Scenario: Outside print start
- **WHEN** QIDI's `M191` waits for the chamber, or a print is printing
- **THEN** Valve Oil leaves the auxiliary fan to whatever sets it

#### Scenario: A start that stops during the wait
- **WHEN** a print is cancelled or Klipper restarts while print start waits for the chamber
- **THEN** the cancel turns the auxiliary fan off as it does for any cancel, a restart leaves it off, and the next print start runs the fan again from its current speed
