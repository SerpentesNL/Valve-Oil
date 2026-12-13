# Spec Delta

## ADDED Requirements

### Requirement: Valve Oil UI keeps Spoolman inventory current through the printer
When Moonraker is connected to Spoolman, Valve Oil UI SHALL show current spool details without depending on the browser's separate access to Spoolman. The UI SHALL recover its inventory after either connection restarts.

#### Scenario: Another client changes a spool
- **WHEN** a spool in the inventory or a Box slot changes in Spoolman while Moonraker remains connected, including during a print or pause
- **THEN** Valve Oil UI shows the changed spool without reloading the page, even if the browser's connection to Spoolman is denied

#### Scenario: An inventory read races with a spool change
- **WHEN** a spool notification arrives after a proxy inventory snapshot but before that read completes, including on initial load
- **THEN** the newer change remains in the displayed inventory rather than being overwritten by the older snapshot

#### Scenario: Filament or vendor details change
- **WHEN** a filament or vendor used by a listed spool changes in Spoolman
- **THEN** Valve Oil UI shows the changed details without reloading the page

#### Scenario: Printer or Spoolman connection restarts
- **WHEN** Moonraker reconnects or its connection to Spoolman recovers
- **THEN** Valve Oil UI reloads the spool inventory and continues to receive changes without reloading the page

#### Scenario: Older Moonraker has no spool change notifications
- **WHEN** Moonraker can read Spoolman but does not publish spool changes to Valve Oil UI
- **THEN** Valve Oil UI still refreshes spool details while the page is in use, including spools assigned to Box slots that are absent from the regular list

#### Scenario: Spoolman unavailable to Moonraker
- **WHEN** Moonraker cannot read the configured Spoolman inventory
- **THEN** Valve Oil UI shows that Spoolman is unavailable rather than treating a failed direct browser connection as proof of availability
