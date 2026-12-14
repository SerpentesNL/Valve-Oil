## MODIFIED Requirements

### Requirement: Spoolman spools follow spool tags
On USB Boxes running the Valve Oil Box firmware, a spool assigned to a slot SHALL become the spool of the tag last read in that slot, a tag read in a slot SHALL give the slot that tag's spool, and tags SHALL be told apart by their UIDs without the UIDs being recorded. A tag Spoolman links to a spool SHALL have that spool, whatever Valve Oil had recorded for it, and the UID SHALL go only to the configured Spoolman.

#### Scenario: A tagged spool is inserted
- **WHEN** QIDI's read of a slot accepts a tag that has a spool
- **THEN** that spool becomes the slot's spool and leaves any other slot

#### Scenario: A tag linked in Spoolman is inserted
- **WHEN** QIDI's read of a slot accepts a tag that Spoolman 0.27 or later links to a spool, with or without any slot spools set
- **THEN** that spool becomes the tag's spool and the slot's, and leaves any other slot, once Spoolman answers
- **AND** an answer that arrives after the slot read again, the tag was read in another slot, or the operator gave the slot a spool changes nothing

#### Scenario: A spool with a new tag replaces a slot's spool
- **WHEN** QIDI's read of a slot accepts a tag that has no spool and Spoolman links to none, while any slot or tag has one and no new spool is registered
- **THEN** the slot's spool is cleared so the spool it held is not charged, the console says how to choose one, and Valve Oil UI lists the slot as needing a spool until one is given
- **AND** while Spoolman is asked, for at most 15 seconds, the console message and the listing wait for its answer

#### Scenario: Spoolman can't be asked
- **WHEN** Moonraker is not connected, has no Spoolman section, or Spoolman doesn't answer or predates tag links
- **THEN** the read uses the spools Valve Oil recorded for its tags, as for a tag Spoolman links to nothing

#### Scenario: A read finds no tag
- **WHEN** QIDI's read of a slot ends without accepting a tag, or its two confirming reads came from different tags
- **THEN** no slot's spool changes

#### Scenario: A new spool in an empty inventory
- **WHEN** automatic creation is enabled and Spoolman confirms the tag is unlinked, the Box identifies the filament and the starting weight is known
- **THEN** Spoolman gains one tagged spool and any missing vendor and filament, and both interfaces show the assignment for that slot
- **AND** a later read reuses the spool and its remaining weight, even in a different slot

#### Scenario: Choosing how to register new spools
- **WHEN** Spoolman is configured
- **THEN** Valve Oil UI and the VO screen let the operator turn automatic creation on or off and set an optional starting weight in grams for all slots
- **AND** creation starts off, and both interfaces show the printer's saved choice after a reconnect or restart

#### Scenario: A missing weight
- **WHEN** neither the operator nor the matching filament in Spoolman supplies a starting weight
- **THEN** Valve Oil creates no vendor, filament or spool and leaves the unlinked tag as New spool for manual selection without prompting for grams

#### Scenario: Preserving ownership
- **WHEN** creation is off, a tag belongs to a filament or archived spool, the tag already has a local assignment, or the lookup is inconclusive
- **THEN** no new spool is created and no existing remote link is replaced
- **AND** an operator can still assign an existing spool, and with registration enabled a fresh unlinked tag can be linked to that choice

#### Scenario: A registration is interrupted
- **WHEN** a service disconnects or restarts during registration, including during a print or pause
- **THEN** printing and slot reads continue, no unconfirmed new assignment takes effect and another scan cannot blindly repeat an uncertain spool creation

### Requirement: Manual Box tag reads with filament loaded
Valve Oil UI and the VO screen SHALL offer to scan an unfed spool on a supported Box between prints without unloading another slot and SHALL explain when a fed slot needs an unload before a controller read.

#### Scenario: Another slot is loaded
- **WHEN** 1A is loaded and the operator confirms a scan of an unfed spool in 1B from the slot view or filament editor
- **THEN** only 1B turns for one bounded scan, without feeding filament or writing a tag
- **AND** if 1B has filament in its inlet instead, both views explain that the controller read needs 1A unloaded and send neither command

#### Scenario: The external spool is loaded
- **WHEN** the external spool is loaded between prints and a Box slot has filament at its inlet
- **THEN** both interfaces offer a controller read with the hub clear and withhold it if the hub detects filament

#### Scenario: The path clears
- **WHEN** the operator unloads the filament and the Box is idle with filament at the selected inlet
- **THEN** the explanation clears and the operator can request a read without an automatic retry

#### Scenario: A reader sees one or more tags
- **WHEN** a scan finishes
- **THEN** both interfaces distinguish the tags by short identifier, decoded filament and colors when known, and detection count, without choosing one
- **AND** only the tag the operator confirms for that slot counts as a read for Spoolman

#### Scenario: A scan cannot be used
- **WHEN** no tag is found, the operator dismisses the result, the scan fails or is replaced, the slot is fed, a print starts or pauses, the connection is lost or Klipper restarts
- **THEN** neither interface automatically repeats a scan or assigns a tag, and stale choices cannot be applied
