## MODIFIED Requirements

### Requirement: Choosing a slot's Spoolman spool from either UI
While Moonraker has its Spoolman component, Valve Oil UI and the VO screen SHALL each let an operator give a QIDI Box slot with filament, or the external spool, one of Spoolman's unarchived spools or none, with the command Valve Oil UI sends for it. The VO screen SHALL show each slot's spool and what's left on it, and offer the choice from Home's Loaded card and the Box tab. Both UIs SHALL give the slot a spool with one tap or click, and show the same states and actions in the same words.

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
- **AND** the action is Unassign spool when the slot has a spool and Without tracking when a new tag waits for one, and a slot with neither shows no such action

#### Scenario: A new tag needs a spool
- **WHEN** a slot's tag has no spool yet
- **THEN** Valve Oil UI and the VO screen both show the slot as needing a spool and offer the choice
- **AND** choosing Without tracking stops the slot needing a spool until it reads another tag, through reads of the same tag and restarts, and a spool given to the slot later still becomes the tag's spool

#### Scenario: Spoolman can't be reached
- **WHEN** Spoolman doesn't answer, or Moonraker's connection is lost, while either UI's spool choice is open
- **THEN** it says Spoolman isn't available and gives Moonraker's reason, no slot's spool changes, and the list is read again when the choice opens once more
- **AND** the operator can retry a failed request while Moonraker is connected and offers Spoolman

#### Scenario: No available spools
- **WHEN** Spoolman returns no unarchived spools to either UI
- **THEN** the operator can refresh it without leaving the slot, and a slot awaiting a spool still offers the choice to continue without tracking

#### Scenario: No matches
- **WHEN** a search or material filter hides every available spool in either UI
- **THEN** the operator can clear both filters without changing the slot's assignment

#### Scenario: RFID settings apply to all slots
- **WHEN** an operator opens RFID settings from a slot on the VO screen
- **THEN** the screen identifies the settings as shared by all slots and returning keeps the slot and filters
