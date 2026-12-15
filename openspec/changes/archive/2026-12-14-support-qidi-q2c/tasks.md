## 1. From QIDI's Q2C package

- [x] 1.1 Add the Q2C `01.01.03.04` stock snapshot and its filament files from the Q2C package mirror.
- [x] 1.2 Add the `q2c` printer to `installer/package.yaml` with its target firmware, restore set, the Q2's macro folder, its firmware key on each Q2 guarded-patch variant whose stock text it shares, a `PAUSE` variant of its own, the Q2's `homing.py` source patch, and the Q2's Klipper modules. Update `installer/supported_upgrade_sources.yaml`.
- [x] 1.3 Save the chamber target in the Q2 folder's `PAUSE` only where a chamber heater exists.
- [x] 1.4 Add the Q2C touchscreen app build to the app patch, at the Q2's sites in the Q2C's code.
- [x] 1.5 Write `box.cfg` in the Q2's layout on a Q2C, keep QIDI's Box motion on it, and restore its update folder from `qd-q2c-system` after a USB install.
- [x] 1.6 Pin the Q2's Box and THR images for the Q2C's target firmware.

## 2. Tests and docs

- [x] 2.1 Cover the Q2C in the tests that list printers, firmware, and touchscreen app builds.
- [x] 2.2 Add the Q2C to the README's community-supported printers and the operator docs that list printers.
- [x] 2.3 Add the changelog line.
- [x] 2.4 Validate the change, sync its spec, and archive it.
