# Tasks

## 1. One read tree for both readers

- [x] 1.1 Move `TagReader._read`'s tree in `installer/klipper/extras/box_rfid.py` behind a card interface (`select`, `login`, `read16`) that returns the tag's type, layout, decoded data, and report data, with `TagReader` building QIDI's answer from it. Verify that `installer/tests/klipper/test_box_rfid.py` passes unchanged.
- [x] 1.2 Add a helper that builds the 20-byte select ident from a UID and SAK. Verify with tests that `tag_id`, `uid_tail`, `tag_sak`, and `redacted_ident` give the same values for 4- and 7-byte UIDs as the Box idents in the existing tests.

## 2. USB CCID reader

- [x] 2.1 Add `installer/klipper/extras/usb_ccid.py`, adapted from valve-tag's `transport/usbfs.py` and `readers/ccid.py` (CCID only, including the ACR122U's PN532 passthrough and buzzer), with its credit in the header. List it in `installer/package.yaml`. Verify with tests against a fake usbfs covering device discovery, the slot status poll, power on, UID, MIFARE key load and authenticate, 16-byte reads with the ACR122U fallbacks, and reselect.
- [x] 2.2 Add `installer/klipper/extras/usb_tag_reader.py` with `[vo_usb_tag_reader]` in a new `installer/klipper/macros/usb_tag_reader.cfg`. Include the reader thread, the device search every 2 s, release on unplug, the retry backoff, the card over `CcidSession`, and the release on disconnect and shutdown. Verify with tests that a reader plugged in, unplugged mid-poll and mid-read, plugged in again repeatedly, failing, or claimed by another program leaves Klipper running, updates the status, and reading resumes.
- [x] 2.3 Apply reads on the reactor with a `# vo-actor:` line. Set `filament_slot16` and `color_slot16`, write the console line, save a report for an unusable tag, send `vo_box_rfid:slot_read` for slot 16, and apply nothing while a print runs or is paused. Verify with tests that recorded QIDI, OpenSpool, TigerTag, OpenTag3D, Bambu, and Creality tags give the same filament and colors through the USB card as through the Box card, that a tag left on the reader applies once, that a mid-read loss and a print-time read change nothing, and that `python3 scripts/check_actors.py` passes.
- [x] 2.4 Publish `printer.vo_usb_tag_reader` status (`reader`, `last`). Verify with a test of each `last.result`.

## 3. Spoolman for the external spool's tag

- [x] 3.1 Let `installer/klipper/extras/spoolman.py` keep slot 16's tag and ask Spoolman about it. Verify with `installer/tests/klipper/test_spoolman.py` cases for a linked tag, a new tag replacing the external spool's spool, and a tag moving between a Box slot and the external spool.
- [x] 3.2 Allow slot 16 in the Moonraker patch (`installer/runtime/moonraker_spoolman.py`) as a new patch version, recorded in `installer/runtime/host_file_versions.txt` and `installer/supported_upgrade_sources.yaml` as needed. Verify with the patch's tests and `installer/tests/interface/test_addons_spoolman.py`.

## 4. Reader access

- [x] 4.1 Install `/etc/udev/rules.d/99-vo-usb-tag-reader.rules` for CCID devices with the Klipper user's group, applied by udev when a reader is next plugged in, and remove the rule on uninstall and rollback. Verify with lifecycle tests, the safety checks' stand-ins for the new host file, and `python3 scripts/check_safety.py --only` for the affected operations on one printer.

## 5. Valve Oil UI and the VO screen

- [x] 5.1 Add the Valve Tag mark to `ui/` and show the reader line on the external spool's card only while `reader` is set, with translations per `ui/README.md`. Verify with UI tests for no reader, a reader with each `last.result`, a reader appearing and leaving through status updates, and Klipper not ready.
- [x] 5.2 Add the mark to the VO screen's icons and the same line to its external spool card. Verify with `rust/crates/vo-screen` tests for the same states, and the wording matches Valve Oil UI.

## 6. Docs and credit

- [x] 6.1 Document the USB tag reader (supported readers, what a tap does, between prints only, Spoolman, removing valve-tag's own install first) in `docs/` with the Spoolman docs linking to it, and add it to `README.md`'s features. Credit valve-tag and lanetag-klipper by link. Verify that the docs follow `DEVELOPMENT.md` "Writing docs".
- [x] 6.2 Add `THIRD_PARTY_NOTICES.md` entries for the adapted valve-tag and lanetag-klipper code and the Valve Tag mark. Verify with the licence check in `scripts/check_changed.py`.
- [x] 6.3 Add the `CHANGELOG.md` line naming the tested reader and crediting valve-tag. Verify with the changelog check.

## 7. Integration

- [x] 7.1 Sync the change's specs into `openspec/specs/qidi-box-heat-and-spools/spec.md`, archive the change, and run `python3 scripts/check_changed.py`. Verify that it passes.
