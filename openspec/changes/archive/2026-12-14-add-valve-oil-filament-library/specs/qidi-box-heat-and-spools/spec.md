## ADDED Requirements

### Requirement: Valve Oil filament library
Valve Oil SHALL keep its filament library in its own database on the printer, outside QIDI's folders, and every filament list Valve Oil shows or reads SHALL come from it. An entry SHALL hold an ID in QIDI's `QF` shape, brand, name, material type, nozzle temperatures, Box heat limit, Box drying temperature and time, and bed drying temperature and time. Every printer SHALL get the same shipped entries for its target firmware.

#### Scenario: A QIDI firmware update
- **WHEN** a QIDI firmware update replaces QIDI's filament files
- **THEN** the library, with the operator's entries and edits, is unchanged

#### Scenario: Same list on every printer
- **WHEN** an operator opens the filament list on a Max 4, Plus 5, Smart 5, or Q2, with or without a Box
- **THEN** each shows the same shipped entries that the printer's nozzle can reach

#### Scenario: IDs are never reused
- **WHEN** a release adds, renames, or retires a shipped entry
- **THEN** no ID that any earlier release shipped is given to a different filament

### Requirement: Operator filaments are kept across updates
Each library entry SHALL be Valve Oil's, Valve Oil's edited by the operator, or the operator's own. An install or update SHALL replace only Valve Oil's unedited entries with the release's, SHALL keep every edit and every operator entry, and SHALL keep a retired shipped entry that a saved slot, the external spool, or an edit still uses. An edited entry SHALL show where it differs from Valve Oil's and SHALL reset to Valve Oil's on request.

#### Scenario: Release changes an unedited entry
- **WHEN** a release changes Generic PETG's nozzle temperatures and the operator never edited it
- **THEN** the printer's Generic PETG has the release's temperatures after the update

#### Scenario: Release changes an edited entry
- **WHEN** a release changes Generic PETG's nozzle temperatures and the operator had edited its drying time
- **THEN** the operator's entry is kept, and the filament list shows it differs from Valve Oil's and that Valve Oil's has changed

#### Scenario: Reset
- **WHEN** the operator resets an edited entry
- **THEN** it takes Valve Oil's current values and no longer shows a difference

#### Scenario: An operator entry's ID taken by a release
- **WHEN** a release ships an entry whose ID an operator entry on that printer already holds
- **THEN** the operator's entry keeps the ID, the shipped entry isn't added on that printer, and the filament list says which shipped entry was left out and why

### Requirement: QIDI's Box code reads the library
On QIDI Box firmware Valve Oil supports, Valve Oil configuration SHALL give QIDI's Box code in Klipper the library's entries for every filament lookup, so slot status, temperature comparisons, and loads use the library's values. It SHALL NOT write QIDI's filament files. If the library can't be read, QIDI's code SHALL keep its own list and the console SHALL say so.

#### Scenario: An operator filament in a Box slot
- **WHEN** a slot holds an operator entry that QIDI's files don't have, and the Box loads it
- **THEN** the load heats to that entry's nozzle temperatures, and the slot status names it

#### Scenario: Library unreadable
- **WHEN** Klipper starts and the library database is missing or damaged
- **THEN** Box operations run on QIDI's own list, the console says the library couldn't be read, and the filament list offers to restore the library from the install's backup

### Requirement: Migration into the library
The first install of the library SHALL import, before Klipper restarts and before any QIDI firmware update the install starts, every entry of QIDI's filament files that differs from QIDI's stock files for that firmware, every entry Valve Oil had moved out for the nozzle limit, and every filament a saved slot or the external spool uses, keeping each one's ID. It SHALL then put QIDI's files back to QIDI's stock contents, keeping the files as found in the install's backup.

#### Scenario: Operator-added filament
- **WHEN** QIDI's 0.4 mm file has an entry that is neither QIDI's stock nor Valve Oil's catalog
- **THEN** it becomes an operator entry with the same ID and values, and slots holding that ID show the same filament

#### Scenario: Edited stock or catalog filament
- **WHEN** QIDI's file has QIDI PLA Basic or a catalog filament with values that differ from the shipped ones
- **THEN** it becomes Valve Oil's entry edited by the operator, with the operator's values

#### Scenario: Name or ID clash
- **WHEN** an operator entry's ID or name clashes with a shipped entry it doesn't match
- **THEN** the operator's entry keeps the ID, and Valve Oil UI lists the clash with what it did

#### Scenario: Unreadable QIDI file
- **WHEN** QIDI's filament file isn't valid JSON
- **THEN** the install carries on with the shipped library, leaves QIDI's file as it is, and Valve Oil UI says the file couldn't be imported and where its copy is

#### Scenario: Install interrupted
- **WHEN** the printer loses power during the migration
- **THEN** Box operations use QIDI's files as they are until the next install, which finishes the migration without importing any entry twice

#### Scenario: Already migrated
- **WHEN** a later install or update runs
- **THEN** QIDI's files aren't read or written

### Requirement: Uninstall leaves saved filaments resolvable
Uninstall SHALL add to QIDI's 0.4 mm filament file each library entry that a saved Box slot or the external spool uses and QIDI's file lacks, so stock QIDI code can resolve every saved filament. It SHALL leave the library database in place for a later install.

#### Scenario: Slot holding an operator filament
- **WHEN** Valve Oil is uninstalled while slot 2 holds an operator entry
- **THEN** QIDI's file has that entry with its ID and values, and loading slot 2 on stock firmware heats to its temperatures

#### Scenario: Installed again
- **WHEN** Valve Oil is installed again after an uninstall
- **THEN** the library comes back as it was, and the entries uninstall added to QIDI's file are taken out again

### Requirement: Library filaments beyond the nozzle are hidden
Valve Oil SHALL leave out of every filament picker and tag decode each library entry whose nozzle maximum is above the printer's `[extruder]` `max_temp`, and the filament list SHALL show such entries as out of the nozzle's reach. A saved slot holding one SHALL still resolve to it.

#### Scenario: Smart 5
- **WHEN** an operator picks a filament on a Smart 5, whose `max_temp` is 315 °C, and the library holds PPS-CF at 300–350 °C
- **THEN** PPS-CF isn't offered, and the filament list shows it as beyond the nozzle

#### Scenario: Limit raised
- **WHEN** Klipper starts with a `max_temp` that reaches an entry
- **THEN** pickers offer it again

## REMOVED Requirements

### Requirement: Vendor filaments in QIDI's database
**Reason**: The Anycubic, Elegoo, Bambu Lab, and Creality filaments are shipped entries of the Valve Oil filament library, and Valve Oil no longer writes QIDI's filament files.
**Migration**: Catalog filaments keep their `QFX`, `QFY`, `QFZ`, and `QFW` IDs as library entries. Migration into the library imports any the operator edited, and puts QIDI's files back to QIDI's stock contents.

### Requirement: Filaments the nozzle cannot reach
**Reason**: Valve Oil no longer writes QIDI's filament files, so nothing is moved out of them. Entries beyond the nozzle stay in the library and are left out of pickers.
**Migration**: Replaced by "Library filaments beyond the nozzle are hidden". Migration into the library imports the entries recorded in `~/printer_data/.vo_removed_filaments.json` and retires the record.
