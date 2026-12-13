## ADDED Requirements

### Requirement: Choosing a slot's Spoolman spool from either UI
While Moonraker has its Spoolman component, Valve Oil UI and the VO screen SHALL each let an operator give a QIDI Box slot with filament, or the external spool, one of Spoolman's unarchived spools or none, with the command Valve Oil UI sends for it. The VO screen SHALL show each slot's spool and what's left on it, and offer the choice from Home's Loaded card and the Box tab.

#### Scenario: A spool chosen on the touchscreen
- **WHEN** an operator chooses a spool for a Box slot on the VO screen
- **THEN** the slot has that spool, the spool leaves any other slot, and Valve Oil UI shows the same spool for that slot
- **AND** when the slot is loaded, that spool becomes the active spool

#### Scenario: Changing the loaded slot's spool during a print
- **WHEN** a print is running or paused and an operator chooses a spool for the loaded slot in either UI
- **THEN** the UI first asks to continue when the spool's material isn't one the file was sliced for, or the spool may not have enough left for the rest of the print, in Valve Oil UI's words, and changes nothing unless the operator continues

#### Scenario: No spool chosen
- **WHEN** an operator chooses no spool for a slot in either UI
- **THEN** the UI asks first whether to print without filament tracking, and the slot has no spool once the operator continues

#### Scenario: A new tag needs a spool
- **WHEN** a slot's tag has no spool yet
- **THEN** Valve Oil UI and the VO screen both show the slot as needing a spool and offer the choice

#### Scenario: Spoolman can't be reached
- **WHEN** Spoolman doesn't answer, or Moonraker's connection is lost, while the VO screen's spool page is open
- **THEN** the page says Spoolman isn't available, no slot's spool changes, and the list is read again when the page opens once more

### Requirement: Setting the filament left on a Spoolman spool
Valve Oil UI's Spool selection and the VO screen's spool page SHALL each let an operator set how much filament is left on the spool the slot or the active spool has, in whole grams between none and the spool's initial weight, and Spoolman SHALL record it. A spool whose initial weight Spoolman doesn't know SHALL offer no way to set it.

#### Scenario: Filament left set after weighing
- **WHEN** an operator sets the filament left on a slot's spool in either UI
- **THEN** Spoolman records that weight, and both UIs show it for the spool

#### Scenario: Spoolman refuses the weight
- **WHEN** Spoolman doesn't answer or refuses the new weight
- **THEN** the UI shows Spoolman's error and the spool keeps the weight it had

#### Scenario: Spool with no initial weight
- **WHEN** Spoolman knows neither the spool's nor its filament's weight
- **THEN** neither UI offers to set the filament left on it
