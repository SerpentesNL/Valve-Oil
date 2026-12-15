## ADDED Requirements

### Requirement: Home marks a print the step-loss monitor cancelled
Between prints, Valve Oil UI's Home SHALL say the last print was auto-cancelled when the step-loss monitor cancelled it at its start, as the VO screen's Home does, until another print starts.

#### Scenario: Last print cancelled for lost steps
- **WHEN** a motor loses steps during preparation, the printer cancels the job, and Valve Oil UI's Home shows it as the last print
- **THEN** Home says the last print was auto-cancelled

#### Scenario: Operator's cancel
- **WHEN** the last print was cancelled by the operator
- **THEN** Home says it was cancelled
