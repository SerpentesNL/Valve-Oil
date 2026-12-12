## Why

Issues #412, #544, #680, and #692 were Max 4s whose THR kept losing Klipper's commands, collected in #693. Two things slowed the diagnosis.

- The THR on #412 and #692 wouldn't connect at all until its owner loosened and retightened the screws on the toolhead cable's plug. Valve Oil's advice says only to reseat the cable, and the owner of #680 reseated it without loosening anything.
- The printer details in every report showed `THR: 02.02.01.08 (QD_MAX4_THR_02.02.01.08_20260303.bin)`, QIDI's firmware from its update package. Each THR ran Valve Oil's `02.02.01.08-valve-oil.1`, which showed only in `klippy.log`.

## What Changes

- The advice for a lossy board link and for a board that stops taking commands, in the console, the printer warning, Diagnostics, and the troubleshooting guide, says to loosen any screws that hold a plug, push the plug fully in, and tighten them again.
- Printer details gain a `Boards running` line with the firmware the mainboard and the THR report to Klipper, or `unknown` before Klipper has reported it. It shows wherever printer details do: the support bundle, the bug report link, Diagnostics, the installer's support links, and the troubleshooting guide's block.

## What's left out

- The Boxes' firmware. A printer can have several, under names box.cfg sets, and no report has needed it yet.
- The VO screen shows neither printer warnings nor printer details, so nothing changes there.

## Capabilities

### Modified Capabilities

- `klipper`: the lossy-link advice covers screws that hold a plug.
- `valve-oil-system`: printer details name the firmware each board runs.

## Impact

- `installer/klipper/extras/klipper_health.py`, `installer/klipper/extras/printer_warnings.py`, and `installer/runtime/diagnostics.py`: the advice.
- `rust/vo-services/src/status/live.rs` and `support.rs`, and `installer/runtime/board_firmware.py`: the `Boards running` line.
- `docs/troubleshooting.md`: the advice and the printer details block.
