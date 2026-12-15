## Why

The installer refuses the QIDI Q2C. `installer/package.yaml` `printers:` picks a printer by the SOC file its QIDI firmware manifest names, and the Q2C's is `QD_Q2C_SOC_01.01.03.04_20261123_Release_NA`, which matches no printer. The project's Q2C package mirror, `thelegendtubaguy/Qidi-Q2C-Defaults`, holds QIDI's `QD_Q2C_01.01.03.04_20261123_Release.zip`.

The Q2C is a Q2 without the chamber heater. Its package carries the Q2's Klipper, Moonraker, and MCU, THR, Box, BOX485, and buffer images byte for byte. Its `printer.cfg` leaves out the chamber heater, its check, its protection sensor, and the chamber fan, and its `PAUSE` no longer saves the chamber target. Its touchscreen app is the Q2's built for a printer without QIDI's AI camera service, and it connects to Moonraker as `QD_Q2C`.

This change adds Q2C `01.01.03.04` support by running the Q2's support on it.

## What Changes

- Admit Q2C `q2c-01.01.03.04` as a community-supported printer, picked by the SOC file prefix `QD_Q2C_SOC_`, with its stock snapshot and restore set, the Q2's `homing.py` source patch, the Q2's guarded-patch variants, and the Q2's macro folder `installer/klipper/printers/q2/`. Its `PAUSE` deletion has a variant of its own for the Q2C's text.
- Save the chamber target in the Q2 folder's `PAUSE` only where a chamber heater exists, as QIDI's Q2C `PAUSE` does. Before, a pause on a Q2C would have stopped at an undefined heater.
- Patch QIDI's Q2C touchscreen app, `qidiclient`, at the same sites as the Q2's.
- Write `box.cfg` in the Q2's layout on a Q2C, as its app does, and give its USB Boxes and THR the Q2's images.
- Restore the Q2C's QIDI update folder after a USB install from its own system package, `qd-q2c-system`.
- Update the README's community-supported printers, the operator docs that list printers, and the changelog.

Left out:
- Q2C slicer packs. The Q2C prints with the Q2's packs, since its motion, cutter, chute, and travel are the Q2's.
- Box motion defaults. As on the Q2, no Q2C Box load has been traced, so it keeps QIDI's values.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `installer-core`: Q2C admission under the Q2's support, and a Q2 `PAUSE` that saves no chamber target without a chamber heater.

## Impact

- `installer/package.yaml`, `installer/supported_upgrade_sources.yaml`, and a new `installer/stock/qidi-q2c-defaults/`.
- `installer/klipper/printers/q2/stock_compat.cfg`.
- Installer runtime `qidiclient_firmware_popup.py` and `box_enablement.py`, the Box monitor `installer/system/vo_box_monitor.py`, and `installer/usb/postinst`.
- `firmware/max4-box-valve-oil-v5.json`, `firmware/max4-thr-valve-oil-v2.json`, and `scripts/generate_box_firmware_manifest.py` targets.
- Installer tests that list printers, firmware, or touchscreen app builds.
- `README.md`, `docs/`, and `CHANGELOG.md`.
