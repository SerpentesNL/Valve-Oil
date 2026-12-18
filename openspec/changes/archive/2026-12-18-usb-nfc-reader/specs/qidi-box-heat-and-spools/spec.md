# Spec Delta

## ADDED Requirements

### Requirement: A USB tag reader sets the external spool
Valve Oil's Klipper SHALL read spool tags on a USB CCID contactless reader plugged into the printer, decode them as a Box slot's read decodes them, and give the external spool a recognized tag's filament and colors, as choosing them in either UI does. A tag SHALL be applied once each time it comes to the reader. A reader that fails or is missing MUST NOT stop Klipper starting or a print.

#### Scenario: A recognized tag is held to the reader
- **WHEN** no print is running or paused and a tag the Box would recognize comes to the reader
- **THEN** the external spool's filament and colors become the tag's, as for a Box slot reading that tag
- **AND** the console names the filament
- **AND** the tag staying on the reader applies nothing more until it is taken away and held to it again

#### Scenario: A tag that can't be used
- **WHEN** the tag's layout is unknown, it opens with no known key, its type is unsupported, or no filament entry matches it
- **THEN** the external spool keeps its filament, the console says the tag wasn't recognized, and a spool tag report is saved as for a Box read

#### Scenario: The tag leaves the reader mid-read
- **WHEN** the tag stops answering partway through its read
- **THEN** nothing changes and the console says to hold the tag on the reader until it is read

#### Scenario: A tag during a print
- **WHEN** a tag comes to the reader while a print is running or paused
- **THEN** nothing changes and the console says tags are read only between prints

#### Scenario: The reader is plugged in, unplugged, or fails
- **WHEN** a reader is plugged in or unplugged while Klipper runs, including during a print, Klipper restarts, or the reader stops answering
- **THEN** a reader plugged in is found and read from within a few seconds, without a Klipper restart, a service restart, or a command
- **AND** an unplugged reader is let go within a few seconds and is found again when plugged back in, as often as that happens
- **AND** with no reader, or one that keeps failing, Klipper starts and prints as without this feature

#### Scenario: Readers the Klipper user can open
- **WHEN** Valve Oil is installed or updated
- **THEN** the Klipper user can open a supported USB reader plugged in afterwards without a reboot or a change to its groups, and one plugged in during the install once it is plugged in again
- **AND** uninstall removes that access with the rest of Valve Oil

### Requirement: Both UIs show the USB tag reader
Valve Oil UI and the VO screen SHALL show on the external spool's card, while a USB tag reader is connected, the Valve Tag mark, that the reader is ready, and the result of its last read since Klipper started. Neither SHALL show the reader while none is connected.

#### Scenario: A reader is connected
- **WHEN** a USB tag reader is connected and either UI shows the external spool's card
- **THEN** the card shows the Valve Tag mark and the reader, with the filament it last read, or that its last tag wasn't recognized or was read during a print

#### Scenario: No reader is connected
- **WHEN** no USB tag reader is connected, or Klipper isn't ready
- **THEN** neither UI shows the reader or the mark

#### Scenario: A reader is plugged in or unplugged
- **WHEN** a reader is plugged in or unplugged while either UI is open
- **THEN** the reader appears on or leaves the external spool's card within a few seconds, without reloading the page or leaving the screen

## MODIFIED Requirements

### Requirement: Spoolman spools follow spool tags
On USB Boxes running the Valve Oil Box firmware, and for the external spool read on a USB tag reader, a spool assigned to a slot SHALL become the spool of the tag last read in that slot, a tag read in a slot SHALL give the slot that tag's spool, and tags SHALL be told apart by their UIDs without the UIDs being recorded. A tag Spoolman links to a spool SHALL have that spool, whatever Valve Oil had recorded for it, and the UID SHALL go only to the configured Spoolman.

#### Scenario: A tagged spool is inserted
- **WHEN** QIDI's read of a slot accepts a tag that has a spool, or the USB tag reader applies one to the external spool
- **THEN** that spool becomes the slot's spool and leaves any other slot

#### Scenario: A tag linked in Spoolman is inserted
- **WHEN** QIDI's read of a slot accepts a tag that Spoolman 0.27 or later links to a spool, or the USB tag reader applies one to the external spool, with or without any slot spools set
- **THEN** that spool becomes the tag's spool and the slot's, and leaves any other slot, once Spoolman answers
- **AND** an answer that arrives after the slot read again, the tag was read in another slot, or the operator gave the slot a spool changes nothing

#### Scenario: A spool with a new tag replaces a slot's spool
- **WHEN** QIDI's read of a slot accepts a tag, or the USB tag reader applies one to the external spool, that has no spool and Spoolman links to none, while any slot or tag has one and no new spool is registered
- **THEN** the slot's spool is cleared so the spool it held is not charged, the console says how to choose one, and Valve Oil UI lists the slot as needing a spool until one is given
- **AND** while Spoolman is asked, for at most 15 seconds, the console message and the listing wait for its answer

#### Scenario: Spoolman can't be asked
- **WHEN** Moonraker is not connected, has no Spoolman section, or Spoolman doesn't answer or predates tag links
- **THEN** the read uses the spools Valve Oil recorded for its tags, as for a tag Spoolman links to nothing

#### Scenario: A read finds no tag
- **WHEN** QIDI's read of a slot ends without accepting a tag, or its two confirming reads came from different tags, or the USB tag reader's tag is taken away
- **THEN** no slot's spool changes

#### Scenario: A new spool in an empty inventory
- **WHEN** automatic creation is enabled and Spoolman confirms the tag is unlinked, the Box or the USB tag reader identifies the filament and the starting weight is known
- **THEN** Spoolman gains one tagged spool and any missing vendor and filament, and both interfaces show the assignment for that slot
- **AND** a later read reuses the spool and its remaining weight, even in a different slot

#### Scenario: Choosing how to register new spools
- **WHEN** Spoolman is configured
- **THEN** Valve Oil UI and the VO screen let the operator turn automatic creation on or off and set an optional starting weight in grams for all slots
- **AND** creation starts off, turning it off keeps the starting weight, and both interfaces show the printer's saved choice after a reconnect or restart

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
