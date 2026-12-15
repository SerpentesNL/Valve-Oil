# Proposal

## Why

Issue #717 asks for OpenSpool spool tags (openspool.io) on the QIDI Box. Operators tag spools with OpenSpool NFC stickers, NTAG215s written with SpoolPainter and similar apps, which their other printers read. A Box sees the tag but has no decoder for it, and its slot read stops after 128 bytes, which cuts off even OpenSpool's basic seven-field record at 147 bytes. The maintainer also asked for the Box to write OpenSpool tags, so one sticker format works on every printer an operator has.

## What Changes

- The Box reads OpenSpool tags. A slot read goes on past page 35 only when the tag's NDEF message is a JSON record that runs past it, up to the end of the tag's user memory, so every other tag reads exactly as before. The tag's brand, type, subtype, and up to four colors go through the same filament lookup as TigerTag and OpenTag3D, with Generic when there's no brand. Colors with or without a leading `#`, and numbers or strings, are both accepted. Tag reports and the write's tag check read the whole record too.
- Valve Oil UI and the VO screen write a tag as QIDI or OpenSpool, picked in the write dialog and on the VO screen's write card, which now opens with Cancel and Write. Both start on the last format written from either. An OpenSpool tag holds the filament's brand, type, the rest of its name as the subtype, its colors, and its nozzle range, and reads back on the Box as that filament.
- OpenSpool needs an NTAG215 or NTAG216. A MIFARE Classic tag, an NTAG213, and a tag without room are refused with a reason that says so.
- Tags holding OpenSpool data are written over in either format, since operators write them themselves. Other brands' tags are still never written.
- Spoolman tag scans name the format `openspool`.

## What's left out

- Temperatures from the tag. The library entry the tag matches sets them, as for every other format.
- Bed temperatures, weight, diameter, and alpha on written tags. Nothing on the Box reads them, and the base spec doesn't have them.
- OpenSpool on MIFARE Classic tags. OpenSpool is NDEF on NFC Type 2 tags.

## Capabilities

### Modified Capabilities
- `qidi-box-heat-and-spools`: the Box reads OpenSpool tags, and the tag write takes a format.
- `valve-oil-screen`: the VO screen's tag write asks for the format first.

## Impact

- `installer/klipper/extras/box_rfid.py` and its tests, `installer/runtime/moonraker_spoolman.py`.
- `ui/` (the tag write dialog, its command, translations) and the mockup in `ui/dev/vo-screen/`.
- `rust/crates/vo-screen` (the write card), its fixtures, and the committed `vo-services`.
- `docs/qidi-box.md`, `docs/README.md`, `docs/firmware.md`, `README.md`, and the changelog.
