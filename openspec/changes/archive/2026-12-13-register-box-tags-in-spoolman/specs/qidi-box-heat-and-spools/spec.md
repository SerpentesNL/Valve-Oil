## MODIFIED Requirements

### Requirement: Moonraker Spoolman accounting for QIDI Box changes
Normal install and update SHALL patch QIDI's Moonraker Spoolman component, independently of optional OS optimization policy, with the same recognition, preservation, and restoration as the other guarded host patches.

#### Scenario: A newly active spool is charged from the current extruder position
- **WHEN** the active spool changes, including after Klipper restarts and before the toolhead reports a move
- **THEN** the new spool is charged for extrusion past the extruder position at the change, not past the furthest position the previous spool reached

#### Scenario: The Spoolman connection is not pinged on older Tornado
- **WHEN** Moonraker runs with Tornado older than 6.5
- **THEN** its Spoolman websocket is opened without keepalive pings

#### Scenario: A spool picked in Fluidd is the loaded slot's spool
- **WHEN** a client sets the active spool through Moonraker's Spoolman endpoint and Klipper reports a loaded slot through `vo_spoolman`
- **THEN** Moonraker passes the spool to `VO_SPOOLMAN_SLOT` for that slot without delaying the response
- **AND** nothing is sent to Klipper when it has no `vo_spoolman` object or no loaded slot

#### Scenario: Klipper asks for a Box spool tag's spool
- **WHEN** `vo_spoolman` asks Moonraker for the spool of a tag UID read in a Box slot
- **THEN** Moonraker answers `_VO_SPOOLMAN_TAG` with the spool Spoolman lists that UID among the tags of, or with none when Spoolman is disconnected, fails, predates tag links, or links the UID to no spool
- **AND** a slot, tag, or UID that isn't in the form Klipper sends reaches neither Spoolman nor Klipper

#### Scenario: The Box reports a scan
- **WHEN** a Box slot accepts a confirmed tag and the connected Spoolman supports scans
- **THEN** Spoolman receives the UID from a stable reader shared by the same pair of slots on that printer
- **AND** a test, a tag write, a failed read and an unconfirmed UID report no scan

#### Scenario: An earlier release's patched file is updated
- **WHEN** Moonraker's Spoolman component holds an earlier release's patch, with or without the tag lookup
- **THEN** install and update add reader reporting and keep the rest of that patch

#### Scenario: Unrecognized Spoolman sources are preserved
- **WHEN** Moonraker's Spoolman component is missing or does not contain the reviewed source
- **THEN** it is left unchanged and recorded without failing other host patches
- **AND** uninstall restores an unchanged patched file and restarts Moonraker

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

#### Scenario: A missing weight
- **WHEN** automatic creation needs the new spool's weight
- **THEN** the console asks for grams for that read without asking for the decoded fields, and a response for a replaced read changes nothing

#### Scenario: Preserving ownership
- **WHEN** creation is off, a tag belongs to a filament or archived spool, the tag already has a local assignment, or the lookup is inconclusive
- **THEN** no new spool is created and no existing remote link is replaced
- **AND** an operator can still assign an existing spool, and with registration enabled a fresh unlinked tag can be linked to that choice

#### Scenario: A registration is interrupted
- **WHEN** a service disconnects or restarts during registration, including during a print or pause
- **THEN** printing and slot reads continue, no unconfirmed new assignment takes effect and another scan cannot blindly repeat an uncertain spool creation
