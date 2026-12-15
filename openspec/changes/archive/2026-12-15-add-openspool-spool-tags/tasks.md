# Tasks

## 1. Klipper

- [x] 1.1 Read a Type 2 tag on past page 35 only when its NDEF message is a JSON record running past it, in slot reads and the write's tag check
- [x] 1.2 Decode OpenSpool records, with the U1 extension's subtype and extra colors, through the brand lookup, also trying the subtype alone
- [x] 1.3 `FORMAT=OPENSPOOL` on `VO_BOX_RFID_WRITE` and `VO_BOX_RFID_TEST`: the record from the library entry, the capacity, lock, and password checks, page 4 emptied first and written last, and the filament the read-back sets in the result
- [x] 1.4 OpenSpool tags written over in either format; a blank tag ignores what follows an empty message's terminator
- [x] 1.5 Tests for the read, the extra pages only for JSON records, the write, refusals, an interrupted write, and every shipped filament reading back as itself
- [x] 1.6 `openspool` in Spoolman tag scans

## 2. Valve Oil UI

- [x] 2.1 The Tag format row in the write dialog, starting on `box.tag_format`, posted when a write starts
- [x] 2.2 The OpenSpool refusal and the filament the tag reads as, in English, Spanish, and Russian

## 3. The VO screen

- [x] 3.1 The write card opens with the format and Cancel / Write, starting on `box.tag_format`
- [x] 3.2 The OpenSpool refusal and the filament the tag reads as, in English and Russian
- [x] 3.3 Fixtures for the ready card, the mockup in `ui/dev/vo-screen/`, and the rebuilt `vo-services`

## 4. Docs

- [x] 4.1 `docs/qidi-box.md`, `docs/settings.md`, `docs/firmware.md`, `docs/README.md`, and `README.md`
- [x] 4.2 The CHANGELOG.md line
