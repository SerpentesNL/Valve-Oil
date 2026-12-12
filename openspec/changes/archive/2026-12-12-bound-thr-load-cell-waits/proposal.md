## Why

QIDI's THR firmware waits for the CS1237 load cell's data-ready signal with no limit, in `query_cs1237_begin`, `query_cs1237_config_r`, and `query_cs1237_zero` (`openspec/observations/qidi-platform.md`). A load cell that stops answering, from a broken cable, a dead chip, or a chip that lost power, holds the THR's main loop until its watchdog resets it 273 to 546 ms later. Klipper then loses the THR and reports a lost connection, which says nothing about the load cell. The THR logs from issues #544 and #680 show these waits didn't cause those drops, but the wait has no limit on any supported printer.

The Max 4, Plus 5, and Q2 THR image, `02.02.01.08`, also calls `trsync_do_trigger` for the load-cell homing trigger with interrupts enabled, so a timer, such as the trsync's own timeout, can run partway through it and mix the trigger's reason and state. QIDI's Smart 5 image, `02.02.01.09`, masks interrupts around the same call.

## What Changes

- The THR firmware becomes `02.02.01.08-valve-oil.2` (`max4-thr-valve-oil-v2`) and `02.02.01.09-valve-oil.2` (`smart5-thr-valve-oil-v2`). Each wait for the CS1237 ends after 150 ms, and the THR then shuts down with the new reason `CS1237 timeout`, which Klipper reports. While the load cell answers within the limit, the THR behaves exactly as QIDI's.
- 150 ms is 1.5 times the longest wait a working CS1237 needs for a reading, at its slowest rate, and leaves over 120 ms before the watchdog's shortest period. At the 1280 Hz rate QIDI's Klipper module sets, a wait is under 6 ms.
- On `02.02.01.08`, the load-cell homing trigger calls `trsync_do_trigger` with interrupts masked and unmasks them after, as `02.02.01.09` does.
- Installs and updates replace the `-valve-oil.1` builds with the new ones, as they replace earlier builds, and `thr-firmware.sh restore` puts QIDI's image back from either.

## What's left out

- The HX711 trigger call in `02.02.01.08` keeps its unmasked call. No stock configuration uses an HX711.
- The other interrupt-masking differences in QIDI's CS1237 code are left alone. Each is harmless, since only the USART interrupt can preempt them and it touches no timer or CS1237 state.
- `query_cs1237_read` has no unbounded wait and is unchanged.

## Capabilities

### Modified Capabilities

- `board-firmware`: the THR image bounds the CS1237 waits, masks interrupts around the `02.02.01.08` load-cell trigger, and reports `-valve-oil.2`.

## Impact

- `firmware/max4-thr-valve-oil-v2.json` and `firmware/smart5-thr-valve-oil-v2.json` (replacing the `-v1` manifests), `scripts/check_thr_firmware.py`, and the paths that name the manifests.
- `installer/runtime/thr_firmware.py`: a THR on an earlier build that reports its own version is recognized for updates and restores.
- `firmware/README.md`, `firmware/FLASHING.md`, `firmware/CHANGELOG.md`, `docs/firmware.md`, and `CHANGELOG.md`.
