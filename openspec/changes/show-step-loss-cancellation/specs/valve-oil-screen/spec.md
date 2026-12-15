## MODIFIED Requirements

### Requirement: Prints run from the touchscreen
The VO screen SHALL list print files with their time and filaments, start a chosen file, and show a running print's progress, time left, and feeding slot. It SHALL pause, resume, and tune a print, and SHALL cancel one only after a deliberate confirmation. During a print start it SHALL show the start's stages by name with the current one marked, whichever UI started the print. It SHALL explain automatic cancellation for lost steps until acknowledged or another job starts.

#### Scenario: Print started from the touchscreen
- **WHEN** an operator starts a file from the VO screen
- **THEN** the print starts as it would from VO UI, and the screen shows the start's stages and then the print's progress

#### Scenario: Accidental cancel
- **WHEN** an operator touches Cancel during a print without confirming
- **THEN** the print continues

#### Scenario: Emergency stop only during a print
- **WHEN** no print is running or paused
- **THEN** the top bar offers no emergency stop, so a stray touch between prints can't shut Klipper down

#### Scenario: The active file clears after a slip
- **WHEN** a motor loses steps during preparation and the printer cancels the job and clears the file
- **THEN** the operator sees the filename, motor, loss of position, why the print cannot resume and how to check the path and home X and Y before moving
- **AND** after acknowledgement Home marks that job Auto-cancelled without repeating the details or adding a button
- **AND** acknowledging it clears the file the printer's cancel left loaded, as Done does after a print

#### Scenario: Returning to the printer
- **WHEN** the screen wakes, restarts or reconnects while Klipper still reports the cancellation
- **THEN** the result remains available without relying on the last job in history
- **AND** starting another print, even of the same file, retires the result

#### Scenario: Other outcomes
- **WHEN** the operator cancels, the printer pauses for a slip or the print finishes normally
- **THEN** the screen does not report an automatic cancellation
