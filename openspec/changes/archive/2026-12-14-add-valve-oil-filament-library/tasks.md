# Tasks

## 1. Shipped library

- [x] 1.1 Add QIDI's stock `filament_config` files for every admitted firmware that has them to `installer/stock/`, listed in each printer's stock README with their SHA-256. The stock checks pass.
- [x] 1.2 Extend `scripts/generate_filament_catalog.py` to build the shipped library from each printer's target-firmware list and the vendor catalogs. Report entries that differ between printers, and keep a committed ID registry plus earlier releases' catalog hashes. Tests cover the generator's output, the registry's no-reuse rule, and the hash list.

## 2. Library service

- [x] 2.1 Add the SQLite library (`shipped`, `operator`, `meta`) and the merged view to `vo-services`, with `vo-services filaments` behind nginx `/vo-filaments/` authorized through Moonraker. Cover reading, editing, adding, deleting with the in-use refusal, reset, ID allocation from `QFJ`, `QFK`, and `QFM`, "Valve Oil's has changed", and the nozzle limit with `cargo test`. Rebuild the packaged vo-services.

## 3. Klipper

- [x] 3.1 Give QIDI's `MaterialDatabaseJosn` the merged view in memory (`material_data` and `_id_to_name_map`) at ready and on `data_version` changes, with the shape check and QIDI fallback. Add a stand-in of it to `installer/tests/gcode_flow/qidi.py`, and run the module against each printer's real Box modules on the arm64 harness. Test a load of an operator filament, slot status, an unreadable database, and a changed shape.
- [x] 3.2 Move `box_rfid.py`'s decode, `box_filament_guard.py`, `box_humidity.py`, and `box_runout_continue.py` to the library. Remove the catalog merge and the nozzle-limit file writes. Update their tests.

## 4. Installer

- [x] 4.1 Add the migration operation with its backup, single-transaction import, classification table, stock restore, and markers, run before the Klipper restart and any firmware update. Test every classification row, a power cut after each phase, a rerun, an unreadable file, a printer with nothing to import, and replays of filament files from support bundles.
- [x] 4.2 Replace `shipped` on every install while keeping `operator`. Remove the installer's `config/qidi_filament_config` link and put back an operator link it had replaced. Add the database to backups and support bundles. Make transaction recovery put QIDI's files back from the backup. Test each case.
- [x] 4.3 Make uninstall export the in-use library entries into QIDI's 0.4 mm file, record them, and keep the database. Make a later install take back out the exported entries that are still unchanged. Test uninstall then stock load resolution, and reinstall.
- [x] 4.4 Add the guarded host-file changes to `installer/supported_upgrade_sources.yaml`.

## 5. Valve Oil UI and VO screen

- [x] 5.1 Open the Filaments page on every printer and back it with `/vo-filaments/`. Show origin, differences, Reset, all values including Box and bed drying, add, delete with the in-use refusal, entries beyond the nozzle, and the migration report, in English, Spanish, and Russian. Test it against the fake Moonraker and a fake library service.
- [x] 5.2 Move VO UI's filament and spool tag pickers to the library, dropping the numbered-list branch, and test family, type, brand, and operator-brand choices.
- [x] 5.3 Move the VO screen's pickers to the library, with fixtures for an operator filament and an entry beyond the nozzle in English and Russian. Rebuild the packaged vo-services.

## 6. QIDI's touchscreen app and Fluidd

- [x] 6.1 Write the QIDI-format library copy from `vo-services filaments` and request `qidi-client.service` restarts between prints, with `cargo test` cases for the copy, the format, and the restart rules during a print, a pause, and between prints.
- [x] 6.2 Add the filament path site to every reviewed touchscreen build in `qidiclient_firmware_popup.py`, found by the literal's bytes, with new patched and blocked SHA-256 values and tests for each build. Update `qidi-app-duties` docs.
- [x] 6.3 In the Fluidd fork, read `/vo-filaments/api/qidi.json` in `qidiBox.ts` and remove the Filaments card and its navigation entry. Release it by the fork's release steps and pin it in `installer/package.yaml`.

## 7. Delivery

- [x] 7.1 Rewrite `docs/qidi-box.md`'s "Editing QIDI's filament list" as the Valve Oil filament library. Describe migration, downgrade, and uninstall for operators. Update `docs/valve-oil-ui.md` and `docs/vo-screen.md`, and add the CHANGELOG.md lines.
- [x] 7.2 Run `python3 scripts/check_changed.py`, sync the change's specs, and archive the change.
