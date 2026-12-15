# Design

## Context

Today every filament list Valve Oil shows comes from QIDI's `/home/qidi/QIDI_Client/resource/filament_config/filament-{0.2,0.4,0.6,0.8}.json`. QIDI's code reads only the 0.4 mm file, and the other sizes are subsets of it.

Valve Oil writes into the 0.4 mm file today:
- `box_rfid.py` merges `filament_catalog.py`'s vendor filaments into it at each Klipper start.
- It moves out entries above the nozzle's `max_temp`, recording them in `~/printer_data/.vo_removed_filaments.json`.

These read QIDI's files:
- `box_filament_guard.py` wraps QIDI's `MaterialDatabaseJosn.get_max_temp_id`.
- `box_humidity.py` and `box_runout_continue.py` read QIDI's lists for material types.
- VO UI (`ui/src/qidi/qidi-filament-config.ts`, the Box pickers) and the VO screen (`data/filaments.rs`) read the 0.4 mm file through Moonraker's `config/qidi_filament_config` link.

QIDI's compiled Box code (`multi_color_controller`, `box2base`, `box_rfid`) keeps the 0.4 mm file in memory from Klipper's start. It resolves slot IDs, temperatures, and the slot status QIDI's touchscreen labels slots from (`openspec/observations/qidi-box/material-metadata.md`). `box2base` rejects IDs not shaped `QF<letter><two digits>`. QIDI's touchscreen app reads the file itself, once, when it starts.

`installer/package.yaml`'s `target_firmware` brings every printer to one QIDI firmware, so the library only has to match those.

Checked on 2026-12-14:
- **Klipper's Python and SQLite.** On the Max 4, Plus 5, and Smart 5, Klipper runs `/usr/bin/python3.9` (3.9.2, Debian 11.8). It imports `sqlite3` with SQLite 3.34.1, which has WAL and `PRAGMA data_version`. The Q2 is community-supported and wasn't checked, and it runs the same QIDI base.
- **QIDI's in-memory database.** On the arm64 harness with each printer's real Box modules, `multi_color_controller.fila_json` is one `MaterialDatabaseJosn` shared by `box_adapter` (`BoxAdapterV1`) and `extre` (`ExternalAdapter`). It reads `filament-0.4.json` once at start into two dicts, `material_data` (display name to entry) and `_id_to_name_map`. Replacing both made every lookup follow the replacement:
  - `get_filament_info_by_id`, `get_filament_name_by_id`, `get_filament_vendor_by_id`
  - `get_max_temp_by_single_id`, `get_max_temp_id`
  - `get_fila_id`, `get_filament_id_by_name`
  - the `box` slot status (`filament_id`, `filament_str`)
  - the external spool's `set_filament_information`

  A removed entry stopped resolving, and QIDI never read the file again. The only other database object, `fila_list` (`MaterialDatabase`), reads `officiall_filas_list.cfg` for legacy numeric IDs.
- **QIDI's touchscreen app's filament path.** In the Plus 5 `01.01.02.02` stock build (`51e8f485…`), the app builds one `std::string` member from the literal `/home/qidi/QIDI_Client/resource/filament_config/filament-0.4.json` in its constructor (vaddr `0x6db8d0`). That literal is the build's only filament database path, and there are 71 bytes before the next string. The app reads `nozzle_temperature` and `box_temperature_range_low` and `_high` from the file, and only when it starts.

## Goals / Non-Goals

**Goals:**
- One filament list that QIDI firmware updates can't touch, read by everything Valve Oil runs, including QIDI's Box code inside Klipper.
- An update never changes what the operator added or edited.
- Existing installs lose nothing in the switch, and every saved slot keeps its filament.

**Non-Goals:**
- QIDI's bundled Fluidd, which keeps QIDI's list.
- Per-nozzle-size lists, since QIDI's code reads only the 0.4 mm list.
- Spoolman's own filament records.

## Decisions

### SQLite, owned by a `vo-services` library service

The library lives at `~/printer_data/valve_oil/filaments.db`, SQLite in WAL mode. It has two tables and a key-value table:
- `shipped` holds this release's entries. The installer replaces it wholesale.
- `operator` holds edits and the operator's own entries. Each row has its origin (`edited` or `own`), its values, and for an edit the hash of the shipped values it was made from.
- `meta` holds the migration markers, the migration report, and the IDs uninstall exported.

The merged view is unedited shipped entries, plus edited entries in their place, plus the operator's own entries. A shipped entry whose hash differs from its edit's base hash is "Valve Oil's has changed".

`vo-services filaments` serves the merged view and the edits over HTTP on 127.0.0.1 behind nginx's `/vo-filaments/`, which authorizes each request through Moonraker, as `vo-services addons` does behind `/vo-addons/`. It is the only writer. The VO screen reads the touchscreen copy, which the service keeps current. Klipper opens the database read-only with Python's `sqlite3` and reloads the merged view when SQLite's `data_version` changes, checked every 2 seconds.

Alternatives considered:
- **Moonraker's database.** Klipper can't read it. It also lives in a file QIDI's Moonraker owns, which the installer can't back up and migrate as Valve Oil's own.
- **A JSON file.** Two writers, the service and the installer's migration, can't update it atomically.

### QIDI's Box code gets the library in memory

At `klippy:ready`, and whenever `data_version` changes, a Klipper module replaces the entries QIDI's `MaterialDatabaseJosn` loaded with the library's merged view, in QIDI's JSON shape. It does this in memory, not in the file. Every QIDI lookup then resolves library filaments. This includes slot status, which also gives QIDI's touchscreen the right slot labels. `box_filament_guard.py` keeps guarding IDs missing from the library. If the database can't be read, the module leaves QIDI's data alone and says so in the console.

The swap was checked against each printer's real modules (see Context), and the module's tests keep a stand-in of it.

Alternative considered: writing the library into QIDI's file as a hidden copy. Operators would again find two lists, and firmware updates would still overwrite the copy.

### Shipped entries and IDs

`scripts/generate_filament_catalog.py` builds the shipped library from two sources:
- QIDI's 0.4 mm file for each printer's target firmware. These snapshots get added under `installer/stock/qidi-<printer>-defaults/firmwares/<version>/filament_config/` and listed with their SHA-256 in each printer's stock README. `openspec/contracts/stock-config.json` maps only `config/`, so it doesn't list them.
- The vendor catalogs it already reads.

QIDI's lists for different printers are merged into one. Entries whose values differ between printers are reported by the generator and resolved in the generator's source, so every printer ships the same entries.

A committed registry of every ID and the filament it named is checked by a test so no ID is reused. The operator's new entries take IDs from `QFJ`, `QFK`, and `QFM`, which neither QIDI's families nor the catalog use. That gives 300 IDs. If QIDI later ships one of those letters, the clash rule in the spec decides on each printer.

### Migration plan

Migration is an installer operation inside the install transaction. It runs before the Klipper restart and before any QIDI firmware update the install starts, because a firmware update would replace the files being imported.

**Inputs:**
- QIDI's four live files.
- QIDI's stock files for the installed firmware, from the package snapshots.
- The catalog values of every earlier Valve Oil release, shipped as a hash list, so a catalog entry an earlier release changed isn't mistaken for an operator edit.
- `.vo_removed_filaments.json`.
- The saved variables `filament_slot0` to `filament_slot16`, and `color_slot*`.

**Classification.** Each entry of the 0.4 mm file, plus any entry that only exists in another size's file, is classified by ID. Values are normalized (numbers as numbers, lists in order, key order ignored).

| Found in QIDI's live file | Library result |
|---|---|
| Same as QIDI's stock entry, or a catalog entry of any release | Nothing to import |
| Stock or catalog ID, different values | `edited`, based on this release's shipped entry |
| ID neither stock nor catalog | `own`, same ID and values |
| `own` whose ID this release ships for another filament | `own` keeps the ID, shipped entry left out on this printer, reported |
| Name matches a shipped entry, different ID | `own`, kept, reported as a name clash |
| Missing fields, unparsable temperatures, or an ID not in `QF` shape | Not imported, reported, kept in the backup |
| Recorded in `.vo_removed_filaments.json` | Imported by the same rules from the recorded entry. The record is retired. |
| QIDI stock entry missing from the live file | Comes back as Valve Oil's, reported |
| Saved slot ID found nowhere | Left as it is. `box_filament_guard` already handles it, reported. |

**Phases and markers:**
1. Copy QIDI's four live files and the removed-filaments record into the install's backup.
2. Write all imports and the report in one SQLite transaction with `meta.migrated = <time, source hashes>`.
3. Put QIDI's files back to stock bytes from the snapshot, each by temp file and rename, then set `meta.qidi_restored`.
4. Remove the `config/qidi_filament_config` link (fluidd delta).

A power cut before step 2 commits leaves nothing changed. A cut between steps 2 and 3 leaves `migrated` without `qidi_restored`, and the next install does only step 3. Until then, the Klipper module still serves the library because the database is complete. An unreadable live file skips step 3 for that file and is reported.

**Later installs:** `meta.migrated` set means QIDI's files are neither read nor written. The installer replaces `shipped`, keeps `operator`, and recomputes "Valve Oil's has changed".

**Rollback and recovery:** the installer's transaction recovery puts QIDI's files back from the step 1 copies and leaves the database. The database is harmless to a release that doesn't read it.

**Downgrade to an earlier release:** the earlier release merges its catalog into QIDI's stock file again. The operator's library entries aren't in QIDI's file, and their slots load with PLA temperatures through `box_filament_guard`, with its console message. Updating again brings everything back, because the database was kept. The release notes say this.

**Uninstall:**
- Adds to QIDI's 0.4 mm file each library entry a saved slot or the external spool uses that QIDI's file lacks.
- Records those IDs in `meta.exported`.
- Puts back an operator link the earlier release removed.
- Leaves the database in place.

A later install takes the exported entries back out of QIDI's file, but only those still unchanged.

**Printers whose operator entries are already gone:** a firmware update before this release already replaced their files. Nothing is left to import, and the report says nothing was found.

**Report:** the installer prints a summary (imported, edited, clashes, not imported) and stores it in `meta.report`. VO UI shows it on the Filaments page until dismissed.

### QIDI's touchscreen app reads a Valve Oil copy

`vo-services filaments` writes the merged view in QIDI's `filament-0.4.json` format to `~/printer_data/valve_oil/qidi-filaments.json` by temp file and rename, whenever the library changes and at service start. The same serializer gives QIDI's Box code its in-memory data, so the two can't disagree. The reviewed patched builds in `qidiclient_firmware_popup.py` gain one more site in each build. It replaces the path literal with that path, NUL-padded within the literal's length. The site is found by the literal's bytes, which occur once, and checked against the build's SHA-256 like the other sites. Uninstall's restore of QIDI's executable takes the path back with it.

The app reads the file only at start, so after a library change the service asks for a restart of `qidi-client.service`. The restart happens only when the app is the screen app and `print_stats` is neither printing nor paused, and otherwise at the print's end. A restart redraws QIDI's screen in a few seconds. An operator editing filaments in Valve Oil UI isn't using QIDI's screen at that moment.

Alternative considered: adding a reload to the app. Nothing in it re-reads the file, and patching in a reload would mean new code in a closed binary, against one path change.

### Valve Oil's Fluidd reads the library

The fork's `src/mixins/qidiBox.ts` reads `/vo-filaments/api/qidi.json`, the same QIDI-format view, instead of `config/qidi_filament_config/filament-0.4.json`. Its slot display and pickers keep their code. The fork's Filaments card and its navigation entry are removed, and editing happens in Valve Oil UI. The navigation entry already hides itself once the link is gone. The fork change follows the Fluidd fork release steps: a PR to `qidi`, a signed tag, and the pin in `installer/package.yaml`.

### Contract

Every part of this change builds against these names.

**Paths:**
- Shipped library: `installer/filaments/library.json`.
- ID registry: `installer/filaments/ids.json`.
- Known unedited values: `installer/filaments/known.json`.
- Database: `/home/qidi/printer_data/valve_oil/filaments.db`.
- Touchscreen copy: `/home/qidi/printer_data/valve_oil/qidi-filaments.json`.
- Stock snapshots: `installer/stock/qidi-<printer>-defaults/firmwares/<version>/filament_config/filament-{0.2,0.4,0.6,0.8}.json`, for every admitted firmware that has them.

**Entry.** A filament is `{"id", "name", "entry"}`. `name` is QIDI's display name, `"<vendor> <filament>"`. `entry` is QIDI's `filament-0.4.json` object with all its fields kept:
- `filament_id`, `filament_vendor`, `type`, `nozzle_temperature`
- `box_temperature_range_low` and `_high`, `chamber_temperatures`
- `filament_dev_ams_drying_*`, `filament_dev_chamber_drying_bed_temperature`, `filament_dev_chamber_drying_time`
- `filament_dev_drying_*`, `filament_is_support`

`entry.filament_id` equals `id`. The canonical hash of a filament is the SHA-256 of `json.dumps({"name": name, "entry": entry}, sort_keys=True, separators=(",", ":"), ensure_ascii=False)` in UTF-8.

**Files under `installer/filaments/`:**
- `library.json` is `{"schema": 1, "qidi_list": "<SHA-256 of the QIDI 0.4 mm file it starts from>", "filaments": [<filament>, ...]}`. It holds QIDI's newest list (Max 4 `01.01.07.02`, Plus 5 `01.01.02.02`, and Q2 `01.01.03.04` share it), then the catalog's 0.4 mm filaments whose name and ID QIDI's list lacks, each in order.
- `ids.json` maps each ID any release shipped to `{"vendor", "type"}`. A shipped ID never changes vendor or type.
- `known.json` maps each ID to the sorted canonical hashes of every value Valve Oil or QIDI shipped for it: both QIDI lists, and each catalog version in `filament_catalog.py`'s git history.

**Database tables (SQLite, WAL, `busy_timeout` 5000):**
- `meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)` with these keys:
  - `schema` = `1`
  - `shipped_qidi_list`
  - `migrated` (JSON `{"time", "sources": {path: sha256}}`)
  - `qidi_restored`
  - `report` (JSON `{"time", "imported": [names], "edited": [names], "clashes": [{"id", "name", "reason"}], "skipped": [{"name", "reason"}], "returned": [names], "unresolved_slots": [ids], "backup": path}`)
  - `report_dismissed`
  - `exported` (JSON `[ids]`)
- `shipped(id TEXT PRIMARY KEY, position INTEGER NOT NULL, name TEXT NOT NULL, entry TEXT NOT NULL, hash TEXT NOT NULL)`. The installer replaces it wholesale on every install.
- `operator(id TEXT PRIMARY KEY, origin TEXT NOT NULL CHECK (origin IN ('edited', 'own', 'retired')), position INTEGER NOT NULL, name TEXT NOT NULL, entry TEXT NOT NULL, base_hash TEXT)`. `edited` replaces the shipped entry of its ID, and `base_hash` is the hash of the shipped filament it was made from. `own` is the operator's. `retired` is a shipped filament a later release dropped, kept because a slot or the external spool used it.

**The `merged` view** lists, in order:
1. Each shipped filament whose ID and effective name no `own` row holds, with an `edited` row's name and entry in place of its own.
2. Each `edited` or `retired` row whose ID isn't shipped.
3. Each `own` row.

Its columns are `id, name, entry, origin` (`valve_oil`, `edited`, `own`, or `retired`). Shipped rows go by `position`, and operator rows follow by `position`. The installer creates the schema and view. Readers only `SELECT ... FROM merged`.

**QIDI shape.** The merged view as one JSON object `{name: entry}` in view order. Klipper puts the whole view into QIDI's `MaterialDatabaseJosn`. `vo-services filaments` serves at `/api/qidi.json`, and writes to the touchscreen copy, the entries within `[extruder]` `max_temp` (from Moonraker's `configfile.settings`) plus any a saved slot holds, so QIDI's touchscreen and Fluidd don't offer filaments the nozzle can't reach. Until the service knows `max_temp`, it writes the whole view. One serializer per language produces it.

**HTTP**, served by `vo-services filaments` on `127.0.0.1:7135`, with nginx `location /vo-filaments/` authorized like `/vo-addons/`. Every body is JSON.
- `GET /vo-filaments/api/library` returns `{"filaments": [{"id", "name", "origin", "entry", "shipped": {"name", "entry"} | null, "shipped_changed": bool, "in_use": ["slot0", ..., "slot16"]}], "report": <meta.report> | null, "next_id": "QFJ00"}`. `in_use` comes from `filament_slotN` in `/home/qidi/printer_data/config/saved_variables.cfg`.
- `GET /vo-filaments/api/qidi.json` returns the QIDI shape.
- `POST /vo-filaments/api/save {"id": "QFxNN" | null, "name", "entry"}`:
  - A null ID adds an `own` filament with `next_id`.
  - A shipped ID writes or updates its `edited` row.
  - An own ID updates the row.
  - It answers `{"filament": ...}`, or `400 {"error": "name_taken" | "id_taken" | "invalid", "detail"}`.
- `POST /vo-filaments/api/delete {"id"}` deletes an `own` or `retired` row. It answers `409 {"error": "in_use", "slots": [...]}` while a slot uses it, and `400` for any other origin.
- `POST /vo-filaments/api/reset {"id"}` deletes an `edited` row.
- `POST /vo-filaments/api/report/dismiss` sets `report_dismissed`.

After every write the service rewrites the touchscreen copy, and asks Moonraker to restart `qidi-client` when that unit is active and `print_stats.state` isn't `printing` or `paused`. Otherwise the restart waits, checked every 30 s, until the print has ended.

**IDs:** new `own` IDs take the first free of `QFJ00` to `QFJ99`, then `QFK00` to `QFK99`, then `QFM00` to `QFM99`, skipping any ID in the merged view or `ids.json`.

**Klipper:** `[vo_filament_library]` in `installer/klipper/extras/filament_library.py`:
- It opens the database read-only, reads `merged` at `klippy:ready`, and checks `PRAGMA data_version` every 2 s.
- It sets `fila_json.material_data` and `fila_json._id_to_name_map` from the QIDI shape.
- It offers `entries()` (the QIDI shape) and `by_id(id)` to the other Valve Oil modules.
- If the database is missing or unreadable, it leaves QIDI's data, says so once in the console, and its status reports `{"available": false}`. A database that becomes unreadable while Klipper runs keeps the last view it read until the next restart.

**VO screen:** it reads the touchscreen copy from disk, again whenever its mtime changes, in place of `qidi_filament_config/filament-0.4.json`.

### Readers moving to the library

- `box_rfid.py` drops its merge and nozzle-limit file writes, and decodes tags against the library.
- `box_humidity.py` and `box_runout_continue.py` take material types from the library.
- VO UI reads `/vo-filaments/api/`, and the VO screen reads the touchscreen copy.
- Tag writes keep writing the entry's ID and name.

### Filaments beyond the nozzle

Entries stay in the library. VO UI and the VO screen compare each entry's nozzle maximum with the printer's `[extruder] max_temp`, which they already read, and Klipper's tag decode does the same. Pickers and tag decodes leave out entries beyond it, and the Filaments page shows them as beyond the nozzle.

## Risks / Trade-offs

- [QIDI's `MaterialDatabaseJosn` keeps its data in a shape a firmware update changes] → The module checks the shape it expects and falls back to QIDI's own data with a console message. A new firmware's adoption runs the harness test (`qidi-firmware-release-update` skill).
- [A QIDI build adopted later moves or splits the path literal] → The site search finds no unique literal and the build isn't admitted, which the `qidi-firmware-release-update` skill already treats as a blocker for the reviewed build.
- [Restarting QIDI's app interrupts someone at the touchscreen] → It restarts only between prints and only after a library change, which is made from Valve Oil UI.
- [A support bundle can't show the library] → The support bundle includes `filaments.db`.
