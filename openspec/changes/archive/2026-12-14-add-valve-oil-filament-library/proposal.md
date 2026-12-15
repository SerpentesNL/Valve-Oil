# Proposal

## Why

A QIDI firmware update replaces QIDI's filament files, so every filament an operator added or edited by hand is lost (`docs/qidi-box.md`, "After a firmware update replaces QIDI's list"). Valve Oil only adds its own catalog back at the next Klipper start. Valve Oil also writes into QIDI's files, adding the catalog and moving out filaments the nozzle can't reach. Fluidd's link exposes those files for hand editing, so operators can't tell which list is real. Valve Oil UI's Filaments page only opens with a Box attached, which leaves printers without one no way to edit filaments. Bed drying ([issue #704](https://github.com/thelegendtubaguy/valve-oil/issues/704)) needs per-filament drying values that are the same on every printer, and QIDI's files can't give it that.

## What Changes

- **Valve Oil filament library.** Valve Oil ships its own filament library, kept in Valve Oil's own database on the printer, outside QIDI's folders. Each entry has an ID, brand, name, material, color defaults, nozzle temperatures, Box heat limit, Box drying temperature and time, and bed drying temperature and time. Every printer gets the same library for its target firmware. When QIDI changes its filament list in a firmware Valve Oil adopts, Valve Oil ships the change in its library with that release.
- **Operator entries survive updates.** Each entry is Valve Oil's, Valve Oil's edited by the operator, or the operator's own. An update changes only Valve Oil's unedited entries. An edited entry shows that it differs from Valve Oil's and can be reset to it. The operator's own entries are never changed by an update.
- **One list everywhere.** Valve Oil UI, the VO screen, spool tags, the humidity warning, runout matching, and QIDI's Box code running inside Klipper all read the library. Valve Oil stops writing QIDI's filament files, and removes the `config/qidi_filament_config` link so the files aren't offered for hand editing. QIDI's files stay as QIDI ships them.
- **Filaments page on every printer.** Valve Oil UI's Filaments page opens with or without a Box. It shows each entry's origin, edits all of its values including drying, adds and deletes the operator's own entries, and resets edited ones.
- **Migration for existing installs.** The first install of this release imports what an operator has in QIDI's files into the library:
  - filaments they added
  - Valve Oil's or QIDI's filaments they edited
  - filaments Valve Oil moved out for the nozzle limit

  Every saved Box slot, external spool, and spool tag keeps resolving to the same filament. QIDI's files are then put back to QIDI's stock contents, with a copy kept in the install's backup. Valve Oil UI says what was imported and lists any entry it couldn't import, with the reason. See design.md for the full plan.
- **QIDI's touchscreen app and Fluidd follow the library.** The reviewed patched builds of QIDI's touchscreen app read a copy of the library that Valve Oil keeps in QIDI's format at a Valve Oil path, and Valve Oil restarts the app between prints after a change. Valve Oil's Fluidd reads the library for its Box pickers. Its filament editor is removed, because editing belongs in Valve Oil UI.
- **Uninstall stays safe.** Uninstall writes the library filaments that saved slots and the external spool still use back into QIDI's file. Stock QIDI code then resolves them instead of shutting Klipper down on an unknown ID.

## Capabilities

### Modified Capabilities

- `qidi-box-heat-and-spools`: the library replaces the catalog merge and the nozzle limit's file edits. It adds operator ownership across updates, QIDI's Box code reading the library, migration, and uninstall.
- `qidi-box-filament`: unknown filament IDs are judged against the library.
- `valve-oil-ui`: Box slot pickers read the library, and the Filaments page opens on every printer and edits the library.
- `fluidd`: the `config/qidi_filament_config` link is removed, and Fluidd's Box pickers list the library.
- `qidi-app-duties`: QIDI's touchscreen app reads Valve Oil's copy of the library.

## Impact

- **Klipper:** `box_rfid.py`'s catalog and nozzle-limit code, `box_filament_guard.py`, `box_humidity.py`, and `box_runout_continue.py` change. `filament_catalog.py` becomes the shipped library's source.
- **Clients:** VO UI's filament pickers and Filaments page, and the VO screen's pickers, change.
- **Installer:** gains the import, the stock restore, the uninstall export, and backups of the library database. `vo-services` gains a library service behind nginx, as the add-ons service has.
- **QIDI's stock filament files:** the package ships each supported firmware's stock files, so migration can tell the operator's changes from QIDI's.
- **QIDI's touchscreen app:** one more reviewed byte patch per build, changing its filament file path.
- **Valve Oil's Fluidd:** a fork release, `thelegendtubaguy/fluidd` branch `qidi`, pinned in `installer/package.yaml`.

Left out:
- **QIDI's bundled Fluidd.** It's served only when Valve Oil's Fluidd can't be, and its patch takes fixes only, so it keeps QIDI's list.
- **`drying.conf`.** Only QIDI's touchscreen reads it, and its values are per material type.
- **QIDI's `officiall_filas_list.cfg`.** Every printer's target firmware uses QF IDs.
- **Bed drying itself.** That's `add-bed-filament-drying`, which follows this change and reads its values from the library.
