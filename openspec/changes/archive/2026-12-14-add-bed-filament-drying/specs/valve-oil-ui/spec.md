## ADDED Requirements

### Requirement: Drying filament on the bed from Home
Between prints, VO UI's Home and the VO screen's Home SHALL offer Dry. Dry SHALL let the operator pick a filament from the filament library, fill in its drying temperature and time, let either be changed, and ask for an empty bed before starting. Once the bed has moved, both SHALL say to put the spools on the bed. While the bed dries, both SHALL show the time left and Stop in place of Dry, Preheat, and Move.

#### Scenario: Filament picked
- **WHEN** an operator opens Dry and picks QIDI PLA Basic, whose drying values are 50 °C and 12 hours
- **THEN** Dry shows 50 °C and 12 hours, and starting it dries the bed at 50 °C for 12 hours

#### Scenario: Values changed before starting
- **WHEN** an operator picks a filament, then raises the time to 18 hours and starts
- **THEN** the dry runs for 18 hours at the filament's temperature

#### Scenario: Dry running
- **WHEN** the bed dries, whichever client started it
- **THEN** VO UI's Home and the VO screen's Home both show the time left and Stop, and neither offers Dry, Preheat, Move, or a print start

#### Scenario: Connection lost during a dry
- **WHEN** VO UI or the VO screen loses its connection to Moonraker or Klipper while the bed dries, then gets it back
- **THEN** the dry has carried on in Klipper, and Home shows its time left and Stop again

#### Scenario: During a print
- **WHEN** a print is printing or paused
- **THEN** neither Home offers Dry
