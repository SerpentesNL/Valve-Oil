# Spec Delta

## MODIFIED Requirements

### Requirement: QIDI Box reads vendor spool tags
On a USB Box running the Valve Oil Box firmware, Valve Oil configuration SHALL answer QIDI's RFID reads by reading the tag according to its type, decoding Anycubic, Elegoo, Bambu Lab, Creality, TigerTag, OpenTag3D, and OpenSpool tags to a filament database ID and colors, and handing QIDI's parser the result in QIDI's v1 layout. QIDI's confirmation, slot saving, and clients SHALL stay unchanged, and a Box on any other firmware SHALL keep QIDI's read.

#### Scenario: QIDI spool is recognized
- **WHEN** QIDI reads a Box slot holding a QIDI-tagged spool
- **THEN** the slot's filament and color are set exactly as QIDI's own read sets them

#### Scenario: Anycubic or Elegoo spool is recognized
- **WHEN** QIDI reads a Box slot holding an Anycubic or Elegoo spool whose tag passes the reader
- **THEN** the slot's filament is the database entry with that brand and material name, falling back to the brand's base material, then Generic's entry by name, then a Generic or QIDI entry of that material type, and its color is the tag's

#### Scenario: TigerTag or OpenTag3D spool is recognized
- **WHEN** QIDI reads a Box slot holding a spool with a TigerTag or OpenTag3D tag that passes the reader
- **THEN** the slot's filament is found from the tag's brand and material as for Anycubic and Elegoo spools, and its colors are the tag's up to four

#### Scenario: OpenSpool spool is recognized
- **WHEN** QIDI reads a Box slot holding a spool with an OpenSpool tag, with or without the Snapmaker U1 extension's subtype and extra colors
- **THEN** the slot's filament is found from the tag's brand, or Generic without one, and its type and subtype as for Anycubic and Elegoo spools, also trying the brand's filament named by the subtype alone, and its colors are the tag's up to four
- **AND** the tag's temperatures, weight, and diameter are left to the filament entry

#### Scenario: Other tags read no further
- **WHEN** QIDI reads an NFC Type 2 tag whose NDEF message isn't a JSON record running past its first 128 bytes of user memory
- **THEN** no more of the tag is read than those 128 bytes

#### Scenario: Bambu Lab spool is recognized
- **WHEN** QIDI reads a Box slot holding a Bambu Lab spool whose tag passes the reader
- **THEN** the tag is read with the MIFARE keys derived from its UID, or the default key on a copy written to a blank tag, and never written
- **AND** the slot's filament is the database entry named for the tag's Bambu filament ID, falling back to the tag's material name as for other brands, and its colors are the tag's one or two colors

#### Scenario: Creality spool is recognized
- **WHEN** QIDI reads a Box slot holding a Creality spool whose tag passes the reader
- **THEN** the tag is opened with the MIFARE key Creality derives from its UID, as key A or key B, or the default key on a copy, and its encrypted record is decrypted and never written
- **AND** the record's material code picks the Creality or Generic filament it names

#### Scenario: Bambu copy opens with QIDI's key
- **WHEN** QIDI's default-key login opens a tag whose block 4 holds text rather than a QIDI block
- **THEN** the tag is read as a Bambu Lab tag, and its text is never handed to QIDI's parser

#### Scenario: Unusable tag is not misread
- **WHEN** the tag opens with none of the known MIFARE keys, or its layout is not recognized
- **THEN** QIDI's parser receives empty data, never an earlier tag's, and the slot keeps its saved filament

#### Scenario: Tag leaves the reader mid-read
- **WHEN** a tag stops answering partway through its read
- **THEN** QIDI's parser receives no tag, so QIDI keeps polling

#### Scenario: Stock Box firmware
- **WHEN** a Box runs QIDI's firmware or the earlier shutdown-fix build
- **THEN** RFID reads behave exactly as stock

### Requirement: Writing a slot's filament to a spool tag
On a USB Box running the Valve Oil Box firmware, Valve Oil configuration SHALL, on operator request, write a filament from the printer's filament database, by default the slot's own, and up to four colors to the tag of the spool in that slot, in QIDI's layout or as an OpenSpool record, then read the tag back and report whether the write took. It MUST NOT write a tag that is locked, a Bambu Lab tag, or a tag holding another brand's data.

#### Scenario: Blank tag is written
- **WHEN** an operator asks to write a slot's filament and a spool with a blank MIFARE Classic 1K or NTAG213/215/216 tag comes past the slot's reader
- **THEN** the tag holds the filament and colors, the read-back confirms it, and QIDI's next read of that spool sets the slot from it

#### Scenario: Tag in QIDI's layout is written
- **WHEN** an operator asks to write a slot's filament to a tag holding QIDI's original material, color, and maker codes padded with zeros or `0xFF`, as QIDI's spools and other tag apps write them, opened with the default key or QIDI's `D3F7D3F7D3F7`
- **THEN** the tag holds the filament and colors, the read-back confirms it, and QIDI's next read of that spool sets the slot from it
- **AND** a tag whose QIDI block sits beside other data is not written

#### Scenario: OpenSpool tag is written
- **WHEN** an operator asks to write a slot's filament as OpenSpool and a blank NTAG215 or NTAG216, or one holding QIDI's layout or OpenSpool data, comes past the slot's reader
- **THEN** the tag holds an OpenSpool record of the filament's brand, type, the rest of its name as the subtype, its colors, and its nozzle range, the read-back confirms it, and the console names the filament the Box sets from it
- **AND** each filament Valve Oil ships reads back as itself

#### Scenario: OpenSpool tag is written in QIDI's layout
- **WHEN** an operator asks to write a slot's filament in QIDI's layout to a tag holding OpenSpool data
- **THEN** the tag holds the filament and colors in QIDI's layout, the read-back confirms it, and QIDI's next read of that spool sets the slot from it

#### Scenario: Tag without room for OpenSpool
- **WHEN** an operator asks to write as OpenSpool and the tag is a MIFARE Classic tag, an NTAG213, or another tag without room for the record
- **THEN** nothing is written, and the console says the tag can't hold OpenSpool and to use an NTAG215 or NTAG216

#### Scenario: Tag leaves mid-write
- **WHEN** a tag leaves the reader partway through an OpenSpool write
- **THEN** the tag reads as blank, and a later write may write it

#### Scenario: Empty slot's spool is turned
- **WHEN** the slot is empty and its spool sits on the rollers with no filament fed
- **THEN** the slot's motor turns the spool backward until the tag is written or about one turn has passed

#### Scenario: Slot with filament fed
- **WHEN** filament is fed from the slot
- **THEN** no slot motor moves, and the operator turns the spool by hand while the write waits for the tag

#### Scenario: Tag names an entry this printer holds under another ID
- **WHEN** a written tag carries its entry's name and this printer's filament database has an entry of that name with another ID
- **THEN** reading the spool sets the slot to this printer's entry for that name

#### Scenario: Tag can't be written
- **WHEN** the tag is locked, is a Bambu Lab tag, holds another brand's data, or leaves the field before the read-back confirms the write
- **THEN** no further data is written and the console says why

#### Scenario: Box without the Valve Oil Box firmware
- **WHEN** an operator asks to write a tag in a Box on any other firmware
- **THEN** nothing is written and the console says the Box firmware is needed
