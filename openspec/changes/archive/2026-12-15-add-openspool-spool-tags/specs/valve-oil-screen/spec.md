# Spec Delta

## MODIFIED Requirements

### Requirement: QIDI Box slots on the touchscreen
The VO screen SHALL show each QIDI Box slot's filament, color, and state as VO UI shows them, and SHALL let an operator set a slot's filament, write it to the spool's tag in QIDI's layout or as OpenSpool, and load, unload, or eject a slot. It SHALL show only the slot actions VO UI's Box card shows for where the slot's filament is. The materials and brands it offers SHALL be the lists edited in VO UI, offered as VO UI's filament dialog offers them, with its Same as, In use, and named colors.

#### Scenario: Slot changed on the touchscreen
- **WHEN** an operator sets a slot's filament from the VO screen
- **THEN** VO UI shows the same filament for that slot

#### Scenario: Tag written on the touchscreen
- **WHEN** an operator writes a slot's spool tag from the VO screen
- **THEN** the slot is set to the filament and color written, the printer gets the command VO UI sends for the write in the format picked, and the VO screen shows how the write ended in VO UI's words

#### Scenario: Format written in VO UI
- **WHEN** an operator writes a tag as OpenSpool in VO UI, then opens a tag write on the VO screen
- **THEN** the VO screen's write starts on OpenSpool, as each write in either starts on the format last written from either, or QIDI before any
