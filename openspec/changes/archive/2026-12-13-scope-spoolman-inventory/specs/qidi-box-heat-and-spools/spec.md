## MODIFIED Requirements

### Requirement: Valve Oil UI keeps Spoolman inventory current through the printer
When Moonraker is connected to Spoolman, Valve Oil UI SHALL show current spool details without depending on the browser's separate access to Spoolman. The UI SHALL recover its inventory after either connection restarts.

#### Scenario: Another client changes a spool
- **WHEN** a spool in the inventory or a Box slot changes in Spoolman while Moonraker remains connected, including during a print or pause
- **THEN** Valve Oil UI shows the changed spool without reloading the page, whether or not the browser can reach Spoolman directly

#### Scenario: An inventory read races with a spool change
- **WHEN** a spool notification arrives after a proxy inventory snapshot but before that read completes, including on initial load or when reading an assigned spool
- **THEN** the newer change remains visible and a deleted spool stays absent

#### Scenario: Filament or vendor details change
- **WHEN** a filament or vendor used by a listed spool changes in Spoolman
- **THEN** Valve Oil UI shows the changed details the next time the picker opens or either connection restarts, without reloading the page

#### Scenario: Printer or Spoolman connection restarts
- **WHEN** Moonraker reconnects or its connection to Spoolman recovers
- **THEN** Valve Oil UI reloads the spool inventory and continues to receive changes without reloading the page

#### Scenario: Older Moonraker has no spool change notifications
- **WHEN** Moonraker can read Spoolman but does not publish spool changes to Valve Oil UI
- **THEN** Valve Oil UI still refreshes spool details every 30 seconds while the page is in view and Spoolman can be read, including spools assigned to Box slots that are absent from the regular list

#### Scenario: Spoolman unavailable to Moonraker
- **WHEN** Moonraker reports that it cannot reach Spoolman, or a read through Moonraker fails
- **THEN** Valve Oil UI shows that Spoolman is unavailable and sends no Spoolman requests on a timer
- **AND** it reads Spoolman again once Moonraker reports it back or the printer reconnects, and after a failed read also when the page comes back into view

#### Scenario: Spoolman sends a spool the UI cannot show
- **WHEN** one spool in Spoolman's list lacks the fields Valve Oil UI needs
- **THEN** that spool is left out and the rest of the list shows

#### Scenario: An operator leaves the picker
- **WHEN** only the active spool and Box slots are in view
- **THEN** the card reads those spools when they are assigned and keeps them current from Moonraker's spool changes, without polling or downloading the entire catalog
- **AND** the picker reads the entire catalog once when it opens
- **AND** a hidden page reads nothing and catches up on return

#### Scenario: An old connection replies late
- **WHEN** the printer reconnects with a different inventory, even one reusing spool IDs
- **THEN** late replies from the previous connection cannot change the active spool, inventory or links

#### Scenario: An assigned spool is archived
- **WHEN** an assigned spool moves to the archive
- **THEN** it remains visible on its slot but cannot be picked as a new assignment until restored
