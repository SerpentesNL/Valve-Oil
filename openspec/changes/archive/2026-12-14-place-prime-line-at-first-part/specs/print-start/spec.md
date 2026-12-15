## MODIFIED Requirements

### Requirement: Controlled slicer start paths
OrcaSlicer and QIDI Studio packs SHALL implement the same functional print-start branches while printer-side Klipper state selects mesh preparation and parser-specific syntax and ordered invariants remain controlled by `openspec/contracts/gcode-paths/start-print.path.json`.

#### Scenario: Slicer entrypoints satisfy the path contract
- **WHEN** either slicer pack is validated
- **THEN** its required and forbidden commands, ordering, temperature inputs, selected tool, and parser-specific placeholders satisfy the controlled path contract
- **AND** no slicer start call supplies or configures a bed-mesh profile preference
- **AND** first-layer temperature and the selected tool are established before front-bed priming

#### Scenario: Existing printer state retains adaptive meshing
- **WHEN** `vo_start_bed_mesh_profile` is absent from Klipper saved variables or contains an empty string
- **THEN** Valve Oil print start reports fresh adaptive `kamp` calibration to the Klipper console
- **AND** it performs fresh adaptive `kamp` calibration
- **AND** the behavior applies to existing sliced files and both repository slicer packs
- **AND** the behavior applies to retained Box filament, fresh Box filament, and external-spool starts

#### Scenario: Named saved profile is selected persistently
- **WHEN** `vo_start_bed_mesh_profile` contains a non-empty profile name
- **AND** the named saved profile exists
- **THEN** Valve Oil print start reports the named saved profile to the Klipper console
- **AND** it clears stale active mesh state and asks Klipper to load that exact profile name
- **AND** it skips print-start bed-mesh calibration
- **AND** the behavior applies to existing sliced files and both repository slicer packs
- **AND** the behavior applies to retained Box filament, fresh Box filament, and external-spool starts

#### Scenario: Named profile is unavailable
- **WHEN** `vo_start_bed_mesh_profile` contains a non-empty profile name
- **AND** Klipper cannot load that saved profile name
- **THEN** print preparation stops with Klipper's profile-load error
- **AND** it does not silently continue without mesh compensation or create a new mesh

#### Scenario: Saved-profile preference is operator-controlled
- **WHEN** the operator saves a non-empty string to `vo_start_bed_mesh_profile`
- **THEN** subsequent Valve Oil starts use that named profile until the saved value changes
- **AND** saving an empty string restores fresh adaptive calibration
- **AND** installation does not create or overwrite the optional preference

#### Scenario: Proven retained Box filament avoids reload
- **WHEN** Box availability, filament detection, logical mapping, synchronized physical slot, material, and vendor identity all prove retained-filament reuse
- **THEN** vendor loading and rear purge/cleanup actions are skipped
- **AND** common temperature waits, tilt, selected mesh preparation, offset, and sensor preparation still run

#### Scenario: Retained material identity compares saved filament IDs as text
- **WHEN** retained-filament reuse compares the slot's saved filament ID with the retained one
- **THEN** both compare as trimmed text, so string IDs such as `QFA94` and `QFA00` stay distinct and numeric IDs keep matching themselves
- **AND** end-print retention saves the filament ID as a string
- **AND** a retained filament ID that is not a string, such as one saved by an earlier release, does not prove reuse

#### Scenario: Fresh Box filament retains vendor ownership
- **WHEN** the Box is enabled and retained reuse is not proven
- **THEN** start delegates feeder, cutter, retry, runout, RFID, and vendor cleaning ownership to the Box stack
- **AND** Valve Oil purge cleanup runs before a full-width cable-chain orientation traverse and rear scraping across the stock Y395–Y397 footprint

#### Scenario: External spool avoids Box-only actions
- **WHEN** the Box is unavailable or disabled
- **THEN** retained Box state is invalidated and Box load or purge actions are not called
- **AND** non-extruding rear cleaning uses the same cable-chain orientation and stock Y395–Y397 scrape footprint before common print preparation

#### Scenario: Exhaust fan is off when printing begins
- **WHEN** print start has turned the exhaust fan on at full speed after the purge or nozzle cleaning because there is no chamber target
- **THEN** OrcaSlicer start G-code ends by turning the exhaust fan off
- **AND** OrcaSlicer's own exhaust command, written after the start G-code when a used filament has air filtration on during the print, still sets the print's exhaust speed

#### Scenario: Prime line remains first-layer aware
- **WHEN** common preparation completes
- **THEN** the prime line uses available room ahead of first-layer bounds or a fixed safe fallback
- **AND** ahead of the first-layer bounds, the line ends in front of where the print first extrudes after the start G-code, reached from the right, or from the left when there's no room on that point's right, and stays on the bed and clear of the printer's cutter
- **AND** a print whose file Klipper can't read ahead in, or that doesn't extrude within the read-ahead, gets its line ending at the first layer's left edge
- **AND** nozzle-temperature Z compensation is applied from a known absolute reference after mesh and offset application

#### Scenario: Prime line retract is put back at the first part
- **WHEN** compatible slicer start G-code finishes the prime line's tapered end
- **THEN** it calls `_VO_PRIME_RETRACT`, which retracts 0.8 mm before the nozzle lifts off and travels to the first part
- **AND** the next G0, G1, G2 or G3 that extrudes, after that travel, first extrudes the same 0.8 mm back, once, without changing the G-code E position
- **AND** a print that ends before anything extrudes puts nothing back, and G0 through G3 go straight to Klipper again either way
