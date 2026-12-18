# Proposal

## Why

Only spools in a QIDI Box get their filament from a tag. The external spool's filament, color, and Spoolman spool are set by hand. In the follow-up to issue #717, [valve-tag](https://github.com/brandonblock/valve-tag) showed that a USB NFC reader plugged into the printer can set them from a tap. It was built and tested on a Max 4 with an ACS ACR1552U. Its own installer edits `printer.cfg`, registers a Moonraker update entry, adds the Klipper user to `plugdev`, and watches Valve Oil's Klipper tree, and it decodes tags with a second set of decoders that can disagree with the Box's. The maintainer chose to fold its reader into Valve Oil, crediting valve-tag, rather than offer it as an add-on.

## What Changes

- Valve Oil's Klipper reads spool tags on a USB CCID reader (ACS ACR1552U and ACR122U, and other PC/SC Part 3 readers) plugged into the printer, using the USB code adapted from valve-tag.
- A tag read on the USB reader is decoded by the same code as a Box read, so the formats the Box reads (QIDI, Anycubic, Elegoo, Bambu Lab, Creality, TigerTag, OpenTag3D, OpenSpool) work the same at both readers.
- A recognized tag sets the external spool's filament and color, as choosing them in either UI does, and gives the external spool the tag's Spoolman spool as a Box slot's tag read does. Lookup, linking, and automatic creation in Spoolman extend to the external spool.
- A tag read while a print runs or is paused changes nothing, and the console says so.
- The installer gives the USB readers to the Klipper user with a udev rule, and uninstall removes it.
- Valve Oil UI and the VO screen show, on the external spool's card, that a reader is connected and what it last read, with the Valve Tag mark, only while a reader is connected.
- The docs, `CHANGELOG.md`, and `THIRD_PARTY_NOTICES.md` credit valve-tag and lanetag-klipper.

Left out, each until someone needs it:

- valve-tag's PN532, RC522, PN5180, and bridge readers and its USB serial drivers, which nobody has tested on hardware.
- Writing tags on the USB reader. Tags are written in a Box slot, as now.
- OpenPrintTag and other ISO 15693 tags, which the Box can't read either.
- Clearing the external spool's spool when its filament is unloaded, and taking a tap during a paused print as a spool swap. Both change the spool a print is charged to and need their own rules.
- valve-tag's own installer, update watcher, Moonraker update entry, and name migration, which Valve Oil's installer makes unneeded.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `qidi-box-heat-and-spools`: a new requirement for reading the external spool's tag on a USB reader, with its install, UI, and print-time rules, and the spool-tag requirement extended to the external spool.

## Impact

- New Klipper module for the USB reader (`installer/klipper/extras/`), listed in `installer/package.yaml`, with the USB and CCID code adapted from valve-tag.
- `installer/klipper/extras/box_rfid.py`: the tag read moves behind a card interface the Box reader and the USB reader both implement. The Box's reads stay as they are.
- `installer/klipper/extras/spoolman.py`: tag reads for the external spool.
- Installer runtime: the udev rule, its uninstall, and the safety checks' stand-ins for it.
- Valve Oil UI (`ui/src/qidi/`) and the VO screen (`rust/crates/vo-screen/`): the reader line and the Valve Tag mark.
- Docs (`docs/spoolman.md` and the external spool's docs), `README.md`'s feature list, `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md`.
