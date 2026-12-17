## MODIFIED Requirements

### Requirement: Interface language on the VO screen
The VO screen SHALL offer English, Hungarian, and Russian as its interface languages, each named in its own language, default to English when no valid selection is stored, and retain the selection across restarts and updates. Hungarian and Russian SHALL cover all Valve Oil-owned screen, dialog, confirmation, setting, empty, waiting, error, and screensaver text while preserving user-provided names and filenames, protocol identifiers, and unknown external error text.

#### Scenario: Operator selects Russian
- **WHEN** an operator selects Russian in the VO screen settings
- **THEN** the selected screen and subsequent VO screen views render their Valve Oil-owned text in Russian

#### Scenario: Operator selects Hungarian
- **WHEN** an operator selects Magyar in the VO screen settings
- **THEN** the selected screen and subsequent VO screen views render their Valve Oil-owned text in Hungarian, with every label whole inside its control

#### Scenario: Russian printer settings
- **WHEN** an operator opens Settings → Printer or Timelapse in Russian, including a loading or failed Timelapse read and a picker
- **THEN** each Valve Oil-owned label, status, choice, and unit is Russian while camera names, saved identifiers, and unknown external values remain unchanged

#### Scenario: Language survives a restart
- **WHEN** Russian is selected and the VO screen restarts
- **THEN** the VO screen reads the persisted Russian selection and renders its owned interface in Russian

#### Scenario: External text is displayed
- **WHEN** the VO screen displays a printer name, filename, SSID, user-entered text, protocol identifier, or unknown external error
- **THEN** it preserves that text rather than translating or changing it
