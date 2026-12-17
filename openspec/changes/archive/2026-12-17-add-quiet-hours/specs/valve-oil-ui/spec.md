## ADDED Requirements

### Requirement: The print says when quiet hours slow it
While quiet hours slow a running print, Valve Oil UI's in-print Tune panel SHALL say so with the share of speed they run it at, and its Speed SHALL stay the operator's own M220 factor.

#### Scenario: A print at night
- **WHEN** quiet hours at 75% slow a print
- **THEN** the Tune panel says quiet hours slow this print to 75%, and Speed shows 100%
