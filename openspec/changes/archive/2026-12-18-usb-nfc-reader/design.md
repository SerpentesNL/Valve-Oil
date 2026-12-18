# Design

## Context

- `box_rfid.py` reads Box tags through `TagReader`, which drives the Box's FM17550 with raw frames (`fm17550_select`, `fm17550_transceive`, MIFARE login by the chip). The decision tree in `TagReader._read` picks the tag type and layout and calls the pure decoders, then turns the result into QIDI's v1 block for QIDI's parser. `inspect` and `full_read` repeat parts of that tree for writes and reports.
- A Box tag's identity is `tag_id(ident)`, a hash of the 20-byte select answer's cascade-level bytes. `vo_spoolman` saves tags by that hash and receives each slot read through the `vo_box_rfid:slot_read` event. It and Moonraker's `vo_spoolman_find_tag` (patched in by `installer/runtime/moonraker_spoolman.py`) accept Box slots 0 to 15 only.
- The external spool is slot 16. Both UIs set its filament with `SAVE_VARIABLE` of `filament_slot16` and `color_slot16`.
- valve-tag's `transport/usbfs.py` and `readers/ccid.py` drive CCID readers over usbfs from a thread in the Klipper process, with no pcscd. Its `CcidSession` already gives the primitives the Box tree needs: UID, SAK from the PC/SC ATR, MIFARE key load and authenticate (or the ACR122U's PN532 passthrough), 16-byte reads, and a reselect.

## Goals / Non-Goals

**Goals:**
- One read tree for both readers, so a tag decodes the same at the Box and at the USB reader, and the Box's reads keep their current behavior and tests.
- The same tag hash at both readers, so a tag's Spoolman spool follows it between a Box slot and the external spool.
- No USB I/O on Klipper's main loop.

**Non-Goals:**
- A generic reader framework. Only CCID readers are ported.
- Changing how the Box's QIDI parser, confirmation, or slot saving works.

## Decisions

### The read tree moves behind a card interface

`TagReader._read`'s tree moves into a module-level function over a card with `select()`, `login(ident, block, key, key_type)`, and `read16(block)`. It returns what the tag is (type, layout, and a decoded vendor tag or a QIDI block with its name field) plus the data a report needs, without resolving a filament or building QIDI's answer. `TagReader` keeps its frames in a Box card and turns the result into QIDI's answer as now. The USB module implements the same card over `CcidSession`.

Alternative: a USB tree of its own calling the pure decoders. Rejected because the two trees would drift the way two decoder sets would, which is why valve-tag was folded in rather than pinned.

### The USB card builds the Box's ident from the UID

The CCID reader gives the UID and the SAK. The USB card builds the 20-byte ident the FM17550 would return (the cascade tag 0x88 and BCC on each continued level, the SAKs with the cascade bit), so `tag_id`, `uid_tail`, `tag_sak`, and `redacted_ident` work unchanged and give the same hash as a Box read. ATQA isn't known from the ATR and is set from the UID length. It appears only in reports.

### Two new modules

- `installer/klipper/extras/usb_ccid.py` (`vo_usb_ccid.py`): usbfs and CCID, adapted from valve-tag with its notices, with no Klipper imports, so tests run it against a fake usbfs.
- `installer/klipper/extras/usb_tag_reader.py` (`vo_usb_tag_reader.py`, section `[vo_usb_tag_reader]` in a new `macros/usb_tag_reader.cfg`): the reader thread, the apply on the reactor, the status, and the console. It imports the read tree and `FilamentDatabase` from `vo_box_rfid` and uses `vo_box_rfid`'s report writer.

### The thread reads and the reactor applies

The thread looks for a CCID device in `/sys/bus/usb/devices` every 2 s while none is open (a directory listing and a few small reads), polls the open reader's slot status every 0.3 s, and reads a new card through the shared tree. USB ioctls release the GIL. A finished read goes to the reactor with `register_async_callback`. There, with a `# vo-actor:` line, the module checks the print state (`print_stats` printing or paused changes nothing), resolves the filament with `FilamentDatabase.match` or the QIDI block's ID, saves `filament_slot16` and `color_slot16` through `save_variables` as the UIs do, sends `vo_box_rfid:slot_read` for slot 16 with the tag hash, UID, and profile, and writes the console line. A tag that can't be used goes to `vo_box_rfid`'s capture. Any exception in the thread is logged and the reader is closed and looked for again. Unplugging shows as the slot status poll failing (`ENODEV`), so the reader is closed and the status cleared within one poll. A reader that fails again right after opening is retried with a backoff up to 30 s, logged once per device rather than every try, so a faulty reader can't fill the log. The status changes only on the reactor, so both UIs see a plug or unplug at their next status update. `klippy:disconnect` and shutdown stop the thread and release the device. Nothing in the module can raise during config load except a config error in its own section.

### Spoolman takes slot 16 tags

`vo_spoolman` keeps slot 16's tag in `vo_spoolman_tags` like a Box slot's and sends it to `vo_spoolman_find_tag`. The Moonraker patch's slot bound goes from `< 16` to `<= 16`, as a new version of that host-file patch. The needs-a-spool listing and Change spool already cover the external spool in both UIs.

### Access through a udev rule for CCID devices

`/etc/udev/rules.d/99-vo-usb-tag-reader.rules`, with the package marker, sets group and mode 0660 for USB devices with a CCID interface (`ENV{ID_USB_INTERFACES}=="*:0b????:*"`), giving them to the Klipper user's group. udev reads the rule by itself, as with the Wi-Fi and backlight rules, so it applies the next time a reader is plugged in, and a reader plugged in during the install is plugged in again once. The docs say so. Alternative: `udevadm trigger` at install. Rejected because no other rule needs it and it re-runs every USB device's rules, the Boxes' included. It is a host file like the Box monitor's rule, with rollback, uninstall, and the safety checks' stand-ins. Alternative: valve-tag's `plugdev` membership. Rejected because it changes a system group and needs a reboot.

### Status and the two UIs

`printer.vo_usb_tag_reader` reports `reader` (the device's name, or null) and `last` (`result`: `applied`, `unrecognized`, `printing`, or `incomplete`, with the filament name and colors when applied). Valve Oil UI's external spool card and the VO screen's show the line only while `reader` is set. The Valve Tag mark is taken from valve-tag's `docs/logo/valvetag-mark.svg`, as an SVG in the UI and as an icon drawn into the VO screen's icon set.

## Risks / Trade-offs

- [Moving the read tree could change Box reads] → The existing Box tests run unchanged, and new tests run the same recorded tags through both cards and compare the results.
- [Only an ACR1552U on a Max 4 has run valve-tag's CCID code] → The ACR122U and PN532 passthrough paths come over as valve-tag had them. The changelog names the tested reader.
- [A reader thread in the Klipper process costs CPU while printing] → It polls only slot status between reads. A tag read takes the USB bus for under a second. Measure the CPU on a printer before release if the maintainer asks.
- [Another program holds the reader, such as pcscd] → The claim fails, the log says so, and the module tries again with the backoff. Both UIs show no reader.
- [A tag held during a print is lost] → The console says tags are read only between prints, and the operator holds it again after the print.

## Migration Plan

Nothing to migrate. Printers that ran valve-tag keep its own installer's changes until the operator runs its `uninstall.sh`, and the docs say to do that before updating. Both define `[valvetag]` and `[vo_usb_tag_reader]` separately, but only one should hold the reader.
