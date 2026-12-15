## ADDED Requirements

### Requirement: QIDI's touchscreen app offers the filament library
The reviewed patched builds of QIDI's touchscreen executable SHALL read their filament list from Valve Oil's copy of the filament library, kept in QIDI's filament list format at a Valve Oil path and rewritten whenever the library changes, and never from QIDI's own filament files. After a library change, Valve Oil SHALL restart the app between prints when it is the app on the screen, so it offers the change.

#### Scenario: An operator filament on QIDI's touchscreen
- **WHEN** an operator adds a filament in Valve Oil UI and QIDI's app is on the screen between prints
- **THEN** QIDI's app restarts, its Vendor and Filament pickers offer the new filament, and picking it saves the library's ID to the slot

#### Scenario: A change during a print
- **WHEN** the library changes while a print is printing or paused
- **THEN** QIDI's app keeps running, and offers the change once it next starts or the print has ended

#### Scenario: Unpatched build
- **WHEN** the touchscreen executable isn't a reviewed build
- **THEN** it keeps reading QIDI's own filament file, and Valve Oil leaves it and that file unchanged
