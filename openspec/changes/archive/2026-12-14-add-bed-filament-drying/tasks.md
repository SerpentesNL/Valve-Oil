# Tasks

## 1. Klipper

- [x] 1.1 Add `vo_bed_dry` with `VO_BED_DRY` and `VO_BED_DRY_STOP`. Range and print checks, preparation moves from each printer's chute positions, bed and capped chamber targets, auxiliary fan and exhaust, end time in its status, ending on time, stop, or a bed target of 0, and keeping targets through `_KM_IDLE_TIMEOUT`. Test it in `installer/tests/` on all four printers, covering start, out of range, during a print or pause, the Smart 5 without a chamber, the Max 4 and Plus 5 chamber cap, time out, stop, cool down, a nonzero bed change, the idle timeout, and a restart.
- [x] 1.2 Refuse print starts, the power-loss resume, and `G28` while a dry runs, let the dry's own homing through, and guard `VO_BED_DRY` with the installer lock in `print_guard.py`. Test each refused command, the message, that the dry and heaters are untouched, and a print start after the dry.
- [x] 1.3 Register the module in `installer/package.yaml` and its printer includes, and describe the dry and its console commands in `docs/`.

## 2. Valve Oil UI

- [x] 2.1 Add Dry beside Preheat on Home. Library filament picker, temperature and time, the empty-bed prompt, the spools prompt after the moves, and time left with Stop while drying, hiding Dry, Preheat, Move, and print starts. Translate it, and test it against the fake Moonraker, including a dropped connection.

## 3. VO screen

- [x] 3.1 Add Dry to the VO screen's Home with the same picker, values, prompts, and drying state as VO UI, with fixtures for the picker and a running dry in English and Russian. Rebuild the packaged vo-services.

## 4. Delivery

- [x] 4.1 Add a CHANGELOG.md line for bed drying, and describe Dry in `docs/valve-oil-ui.md` and `docs/vo-screen.md`.
- [x] 4.2 Run `python3 scripts/check_changed.py`, sync the change's specs, and archive the change.
