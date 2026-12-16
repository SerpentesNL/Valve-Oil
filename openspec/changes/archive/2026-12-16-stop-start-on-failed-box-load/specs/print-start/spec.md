## ADDED Requirements

### Requirement: A failed Box load stops print start
When the Box load at print start fails, print start SHALL stop, pause the print, and turn the nozzle off before it purges, waits for the bed or chamber, levels, or probes.

#### Scenario: The filament sticks before the toolhead
- **WHEN** the first load ends with `QDE_004_006`
- **THEN** the print pauses without a purge, a leveling probe, or a mesh
- **AND** resuming with the filament free loads it, levels, meshes, primes, and prints

#### Scenario: The load cell doesn't respond
- **WHEN** the first load ends with `QDE_004_024` and filament is at the toolhead sensor
- **THEN** the print pauses and the console says to fix what the Box's error says
- **AND** resuming purges, levels, meshes, primes, and prints without another load, since QIDI takes the slot as loaded

#### Scenario: Another Box error with filament at the toolhead
- **WHEN** print start's Box step pauses for another reason with filament at the toolhead, such as `QDE_004_021` or a failed unload
- **THEN** the print pauses with the same message, which names no one cause

### Requirement: Resume retries a failed Box load
Resume, from any client, SHALL run print start's filament prep again, with the tool's slot as mapped then, and carry the print on only once filament is at the toolhead and the prep has finished. A retry that fails or ends with an error SHALL leave the print paused and able to be retried. Cancel, a print error, another file, and a Klipper restart SHALL clear the retry.

#### Scenario: The retry fails too
- **WHEN** the operator resumes and the load fails again
- **THEN** the print stays paused with the nozzle off, and the next resume tries the load again

#### Scenario: The retry ends with an error
- **WHEN** the operator resumes and a step after the load raises an error
- **THEN** the print stays paused with the nozzle off, and the next resume runs the whole prep again

#### Scenario: QIDI's resume command
- **WHEN** `RESUME_PRINT` or `TRY_RESUME_PRINT` is sent during the pause
- **THEN** the prep runs again as for Resume, and the print doesn't carry on without it

#### Scenario: Another print started instead
- **WHEN** the operator starts another file during the pause, and that print pauses later
- **THEN** resuming it doesn't run the first print's prep

#### Scenario: The tool no longer loads from the Box
- **WHEN** the operator turns Use QIDI Box off, or maps the tool to the external spool, during the pause and resumes with no filament at the toolhead
- **THEN** the print stays paused without moving and the console says to load filament
