## ADDED Requirements

### Requirement: The filament library on the Filaments page
VO UI's Filaments page SHALL open on every printer, with or without a Box, and SHALL list the filament library with each entry's origin: Valve Oil's, edited, or the operator's own. It SHALL edit every value of an entry, including Box and bed drying, add and delete the operator's own entries, and reset an edited entry. Deleting an entry a saved slot or the external spool uses SHALL be refused, naming them.

#### Scenario: Edited entry
- **WHEN** an operator opens an entry they edited
- **THEN** the page shows each value that differs from Valve Oil's beside Valve Oil's, and offers Reset

#### Scenario: New filament
- **WHEN** an operator adds a filament
- **THEN** it gets a free ID in QIDI's shape that no shipped entry uses, and every picker offers it at once

#### Scenario: Entry in use
- **WHEN** an operator deletes their own entry while Box slot 3 holds it
- **THEN** the entry stays, and the page says slot 3 uses it

#### Scenario: Migration report
- **WHEN** VO UI opens after the install that migrated QIDI's filament files
- **THEN** the Filaments page says how many filaments were imported and lists any clash or file it couldn't import, until the operator dismisses it

### Requirement: Box slot materials come from the filament library by family
VO UI's filament and spool tag dialogs SHALL offer the filament library's materials as families, and SHALL show the chosen family's types under it when it has more than one. Each support filament SHALL sit in the family it supports, and every nylon type in PA.

#### Scenario: A family with several types
- **WHEN** an operator picks PLA as the material
- **THEN** the dialog shows PLA's types, PLA, PLA-CF, PLA Aero, and Support, with PLA itself first, and picking one offers that type's brands
- **AND** picking a type keeps the brand when it makes that type, or else picks Generic, then QIDI, then the first brand that does

#### Scenario: A family with one type
- **WHEN** an operator picks a family with a single type, such as PVA
- **THEN** no types are shown and the dialog offers that type's brands

#### Scenario: The operator's own filament
- **WHEN** an operator has added a PETG filament under their own brand name
- **THEN** PETG's brands include that brand, and picking it offers the operator's filament

## REMOVED Requirements

### Requirement: Box slot materials are offered by family
**Reason**: The dialogs offer the filament library on every printer, and every printer's target firmware stores QIDI's `QF` IDs, so QIDI's numbered list no longer has a branch of its own.
**Migration**: Replaced by "Box slot materials come from the filament library by family", which keeps the family and type behavior.
