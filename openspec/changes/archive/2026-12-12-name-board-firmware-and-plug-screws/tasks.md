## 1. Advice

- [x] 1.1 The console line, printer warning, and Diagnostics for a lossy link, and Diagnostics for a board that stops taking commands, say to loosen any screws that hold a plug, push it fully in, and tighten them again.
- [x] 1.2 Tests: the printer warning and console line carry the advice.

## 2. Printer details

- [x] 2.1 Valve Oil's status service and the installer add `Boards running` with the firmware the mainboard, THR, and each USB Box in box.cfg report to Klipper, or `unknown`.
- [x] 2.2 The status service reads the boards' firmware in its existing print-state query, asking for `mcu_version` only.
- [x] 2.3 Tests: the bug report link and support bundle with and without the boards' firmware, the installer's printer details with and without Klipper's answer, and the print-state query.

## 3. Release

- [x] 3.1 `docs/troubleshooting.md` gives the advice and prints `Boards running` in its printer details block.
- [x] 3.2 `CHANGELOG.md` lines for both.
- [x] 3.3 Sync the specs, archive the change, and run `scripts/check_changed.py`.
