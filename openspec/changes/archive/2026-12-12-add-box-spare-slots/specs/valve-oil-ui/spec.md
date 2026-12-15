## ADDED Requirements

### Requirement: Box slot actions for slots a print doesn't use
While a print is printing, VO UI's Box card SHALL offer editing the filament and Eject for a Box slot with filament that isn't among the slots Valve Oil reports the print uses or may switch to, isn't loaded, and isn't at the hub. Eject SHALL send `VO_BOX_SLOT_EJECT`, and SHALL be unavailable while that slot moves, a vendor Box task runs, or a tool change is under way.

#### Scenario: A slot the print doesn't use, while printing
- **WHEN** an operator selects, while a print is printing, a slot with filament the print doesn't use or switch to
- **THEN** the card offers editing its filament and Eject, and Eject ejects it while the print runs on

#### Scenario: A slot the print uses, while printing
- **WHEN** an operator selects, while a print is printing, a slot the print uses or may switch to
- **THEN** the card offers no Eject and no filament editing
