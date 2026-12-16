## ADDED Requirements

### Requirement: Continue after a tangled Box spool
When QIDI's USB Box code pauses a print because the Box can't feed the printing slot (`QDE_004_013`), Valve Oil SHALL treat the pause as a runout of the tool's slot, reported as tangled, with the same automatic continue and choices except the external spool. Continuing SHALL first unload the tangled slot and SHALL load the chosen slot only when the toolhead and hub sensors then read clear.

#### Scenario: Same type takes over
- **WHEN** 1A's PETG spool stops turning with `type`, QIDI's Box code pauses the print, and 1B holds PETG
- **THEN** 1A unloads, 1B loads, the print carries on from 1B at its temperature, and no pause alert plays

#### Scenario: Pause
- **WHEN** the same happens with `pause` and no backups
- **THEN** the print stays paused, the pause alert plays with the reason `tangled`, and 1B is offered but not 1A or the external spool

#### Scenario: The tangled slot doesn't unload
- **WHEN** 1A's filament stays at the toolhead after its unload
- **THEN** nothing else loads, the tool keeps 1A, and the runout card says 1A didn't unload

### Requirement: Tangled Box slots
A Box slot QIDI's Box code paused a print for SHALL be saved as Tangled in `vo_box_tangled`, across restarts, until `VO_BOX_TANGLE_CLEAR SLOT=<n>` clears it or the print resumes from it. A Tangled slot SHALL NOT be offered or picked after a runout, offered as a backup, or loaded with `LOAD_FILAMENT_CONTROL`, and SHALL eject as before.

#### Scenario: Freed by hand
- **WHEN** the operator frees 1A's filament during the pause and resumes
- **THEN** the print carries on from 1A, and 1A is no longer Tangled

#### Scenario: Loading a Tangled slot
- **WHEN** an operator loads a Tangled slot
- **THEN** the load is refused with how to clear the mark, and the slot loads once it's cleared

#### Scenario: Between prints
- **WHEN** QIDI's Box code reports a tangle with no print running
- **THEN** nothing pauses and no slot is marked

### Requirement: A Box load during a pause moves the tool
A Box slot loaded with `LOAD_FILAMENT_CONTROL` while a print is paused SHALL become the running tool's slot for the rest of the print, as a pick after a runout does, so the print resumes from it. A Box load between prints SHALL leave the tools' slots alone.

#### Scenario: Loaded from the Box card
- **WHEN** a print on T0 from 1A is paused and the operator loads 1B from the Box card, then resumes
- **THEN** the print carries on from 1B without unloading it, and T0 uses 1B for the rest of the print

## MODIFIED Requirements

### Requirement: Pause reason
While a print is paused without the operator asking, `vo_load_alert` SHALL report the reason, read once the pause settles and kept until the print resumes or is cancelled: `spool_choice`, `tangled`, `external_runout`, `box_runout`, `reload_failed`, `box_step` with the Box step, `step_loss`, or `paused_by_print`.

#### Scenario: A Box step fails
- **WHEN** QIDI's Box code pauses the print with its task paused on `EXT_CUT`
- **THEN** the reason is `box_step` and the step is `EXT_CUT`

#### Scenario: A slicer pause
- **WHEN** the print file's `M600` pauses the print
- **THEN** the reason is `paused_by_print`
