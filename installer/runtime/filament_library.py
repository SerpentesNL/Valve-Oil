"""Valve Oil's filament library on the printer: the installer's part (openspec/changes/add-valve-oil-filament-library,
design.md "Migration plan" and "Contract").

The library is the SQLite database at DATABASE under printer_data, made from installer/filaments/schema.sql.
`vo-services filaments` writes the operator's rows, and Klipper (vo_filament_library) and the service read the merged
view. Every install:

- takes back out of QIDI's 0.4 mm file the filaments an uninstall added there (meta.exported) that are still unchanged,
- replaces `shipped` with this release's library.json in one transaction, keeping `operator`, and keeps a dropped
  shipped filament a saved slot or the external spool uses as a `retired` row,
- on the first install of the library, imports what the operator has in QIDI's filament files and in the record of
  the filaments box_rfid moved out for the nozzle limit, in that same transaction with meta.migrated and meta.report,
- puts QIDI's files back to QIDI's stock bytes for the installed firmware (meta.qidi_restored), and retires the record,

A database that doesn't exist yet is built beside its final name and renamed into place complete, so Klipper never
finds a library without its filaments. The install's backup holds QIDI's files as found until they have been put back
(backup_members), and always the database. Once meta.migrated is set, QIDI's files are neither read nor written again,
except for the stock restore an interrupted install didn't finish and the uninstall export below.

An install that fails takes its changes to the library back with the rest of the install (undo): it removes a database
it created, or puts back the shipped filaments and the meta it changed, so the printer stays on one release.

Uninstall adds to QIDI's 0.4 mm file each library filament a saved slot or the external spool uses that the file
lacks, so QIDI's own code resolves it, records the IDs in meta.exported, and leaves the database in place.
"""
from __future__ import annotations

import ast
import configparser
import hashlib
import json
import os
import re
import sqlite3
import tempfile
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

from .errors import InstallerError
from .fs_atomic import atomic_delete, atomic_write_bytes, fsync_directory

# Under printer_data; /home/qidi/printer_data/valve_oil/... on the printer.
FOLDER = "valve_oil"
DATABASE = f"{FOLDER}/filaments.db"
QIDI_DIR = "/home/qidi/QIDI_Client/resource/filament_config"
NOZZLES = ("0.2", "0.4", "0.6", "0.8")
REMOVED_RECORD = ".vo_removed_filaments.json"  # filament_database.RECORD, box_rfid.REMOVED_RECORD; in printer_data
PACKAGE_DIR = Path(__file__).resolve().parents[1] / "filaments"
SLOT_VARIABLES = tuple(f"filament_slot{slot}" for slot in range(17))
SYSTEM_ROOT_ENV = "VO_SYSTEM_ROOT"  # system_optimizations.SYSTEM_ROOT_ENV: a test's stand-in for /
# Members of the install's backup zip, beside its config/ folder, which restoring a backup never reads.
BACKUP_DATABASE = "valve_oil/filaments.db"
BACKUP_QIDI = "valve_oil/qidi_filament_config/filament-{nozzle}.json"
BACKUP_RECORD = f"valve_oil/{REMOVED_RECORD}"
QF_ID = re.compile(r"QF[A-Z][0-9]{2}\Z")
BUSY_TIMEOUT_MS = 5000


class LibraryError(InstallerError):
    """SQLite failed on a library database that was already there. The message says what to do."""


class DamagedLibrary(LibraryError):
    """The library's database exists and SQLite can't use it. The install stops rather than rebuild or move it, since it
    holds the operator's own filaments."""

    def __init__(self, database: Path, error: sqlite3.Error):
        super().__init__(
            f"Valve Oil's filament library at {database} can't be read ({error}). Restore it from a backup (see "
            "docs/troubleshooting.md#restore-a-backup), or rename the file to start an empty library, then run the "
            "install again.")


def library_error(database: Path, error: sqlite3.Error) -> LibraryError:
    """What the install says when an existing database fails. A database another program holds locked past the busy
    timeout isn't damaged."""
    if isinstance(error, sqlite3.OperationalError) and ("locked" in str(error) or "busy" in str(error)):
        return LibraryError(f"Valve Oil's filament library at {database} stayed busy ({error}). Run the install "
                              "again.")
    return DamagedLibrary(database, error)


def file_name(nozzle: str) -> str:
    return f"filament-{nozzle}.json"


def canonical_hash(name: str, entry: dict) -> str:
    """The Contract's hash of a filament, the SHA-256 of its name and entry as sorted, compact JSON."""
    text = json.dumps({"name": name, "entry": entry}, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class Filament:
    id: str
    name: str
    entry: dict

    @property
    def hash(self) -> str:
        return canonical_hash(self.name, self.entry)


@dataclass(frozen=True)
class Package:
    """installer/filaments/: this release's shipped library, the ID registry, and every value shipped for each ID."""
    filaments: tuple[Filament, ...]
    qidi_list: str
    ids: dict[str, dict]
    known: dict[str, frozenset[str]]

    def by_id(self) -> dict[str, Filament]:
        return {filament.id: filament for filament in self.filaments}


def load_package(root: Path = PACKAGE_DIR) -> Package:
    try:
        library = json.loads((root / "library.json").read_text(encoding="utf-8"))
        ids = json.loads((root / "ids.json").read_text(encoding="utf-8"))
        known = json.loads((root / "known.json").read_text(encoding="utf-8"))
        filaments = tuple(Filament(item["id"], item["name"], item["entry"]) for item in library["filaments"])
        if (library.get("schema") != 1 or not isinstance(ids, dict) or not isinstance(known, dict)
                or any(not isinstance(item.entry, dict) or item.entry.get("filament_id") != item.id for item in filaments)):
            raise ValueError("unexpected shape")
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise InstallerError(f"The package's filament library in {root} can't be read ({exc}).") from exc
    return Package(filaments=filaments, qidi_list=str(library.get("qidi_list", "")), ids=ids,
                   known={key: frozenset(value) for key, value in known.items() if isinstance(value, list)})


def database_path(printer_data_root: Path) -> Path:
    return printer_data_root / DATABASE


def qidi_dir(environ: dict[str, str] | None) -> Path:
    root = (environ or {}).get(SYSTEM_ROOT_ENV)
    return Path(root) / QIDI_DIR.lstrip("/") if root else Path(QIDI_DIR)


def stock_dir(installer_root: Path, printer, firmware: str) -> Path:
    """QIDI's stock filament files for a firmware key, from the package's snapshots."""
    return installer_root / printer.stock_snapshot(firmware) / "filament_config"


def saved_slot_ids(config_root: Path) -> dict[str, str]:
    """{"slot<N>": ID} for each filament_slot<N> in saved_variables.cfg that holds a QF-shaped ID, as Klipper's
    save_variables reads the file."""
    parser = configparser.ConfigParser()
    try:
        parser.read_string((config_root / "saved_variables.cfg").read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, configparser.Error):
        return {}
    if not parser.has_section("Variables"):
        return {}
    found = {}
    for variable in SLOT_VARIABLES:
        try:
            value = ast.literal_eval(parser.get("Variables", variable))
        except Exception:  # noqa: BLE001 - absent, or a value save_variables couldn't read either
            continue
        if isinstance(value, str) and QF_ID.match(value):
            found[variable.removeprefix("filament_")] = value
    return found


def _connect(path: Path, *, existing: bool = False) -> sqlite3.Connection:
    if existing:
        # Never creates the file. Read and write, not read-only, so that closing the last connection also removes the
        # -wal and -shm files: a dry run or a backup leaves the folder as it found it.
        connection = sqlite3.connect(f"{path.resolve().as_uri()}?mode=rw", uri=True, timeout=BUSY_TIMEOUT_MS / 1000,
                                     isolation_level=None)
    else:
        connection = sqlite3.connect(str(path), timeout=BUSY_TIMEOUT_MS / 1000, isolation_level=None)
    connection.execute(f"PRAGMA busy_timeout = {BUSY_TIMEOUT_MS}")
    return connection


def _schema_statements(schema: Path = PACKAGE_DIR / "schema.sql") -> tuple[list[str], list[str]]:
    """schema.sql's PRAGMA statements, which run outside a transaction, and the rest."""
    pragmas, statements, buffer = [], [], ""
    for line in schema.read_text(encoding="utf-8").splitlines(keepends=True):
        buffer += line
        if sqlite3.complete_statement(buffer):
            body = "\n".join(text for text in buffer.splitlines() if not text.lstrip().startswith("--")).strip()
            if body:
                (pragmas if body.upper().startswith("PRAGMA") else statements).append(body)
            buffer = ""
    return pragmas, statements


def _meta(connection: sqlite3.Connection) -> dict[str, str]:
    try:
        return dict(connection.execute("SELECT key, value FROM meta"))
    except sqlite3.OperationalError:  # a database without the schema yet
        return {}


def _set_meta(connection: sqlite3.Connection, key: str, value: str) -> None:
    connection.execute("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                       (key, value))


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _merged(connection: sqlite3.Connection) -> dict[str, tuple[str, dict]]:
    """{id: (name, entry)} of the merged view."""
    rows = {}
    for filament_id, name, text in connection.execute("SELECT id, name, entry FROM merged"):
        try:
            entry = json.loads(text)
        except ValueError:
            continue
        if isinstance(entry, dict):
            rows[filament_id] = (name, entry)
    return rows


# --- Reading QIDI's files ---------------------------------------------------------------------------------------------


def _read_entries(path: Path) -> tuple[OrderedDict | None, bytes | None, str | None]:
    """(entries, bytes, problem): a missing file has neither entries nor a problem."""
    try:
        data = path.read_bytes()
    except FileNotFoundError:
        return None, None, None
    except OSError as exc:
        return None, None, f"it can't be read ({exc.strerror or exc})"
    try:
        entries = json.loads(data.decode("utf-8"), object_pairs_hook=OrderedDict)
    except (UnicodeDecodeError, ValueError):
        return None, data, "it isn't valid JSON"
    if not isinstance(entries, dict):
        return None, data, "it isn't a JSON object"
    return entries, data, None


def _read_record(path: Path) -> tuple[list[tuple[str, dict]], str | None]:
    """The filaments box_rfid moved out for the nozzle limit, as (name, entry), each name once."""
    try:
        record = json.loads(path.read_text(encoding="utf-8"))
        filaments = record["filaments"]
        if not isinstance(filaments, dict):
            raise TypeError("filaments is not an object")
    except FileNotFoundError:
        return [], None
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return [], f"it can't be read ({exc})"
    items, seen = [], set()
    for nozzle in ("0.4", *(n for n in NOZZLES if n != "0.4")):
        for item in filaments.get(nozzle) or ():
            if (isinstance(item, dict) and isinstance(item.get("name"), str) and isinstance(item.get("entry"), dict)
                    and item["name"] not in seen):
                seen.add(item["name"])
                items.append((item["name"], item["entry"]))
    return items, None


def _nozzle_temperatures_problem(entry: dict) -> str | None:
    value = entry.get("nozzle_temperature")
    if not isinstance(value, list) or len(value) < 2:
        return "its nozzle temperatures are missing"
    try:
        # As QIDI's code reads them: int() of each.
        low, high = int(value[0]), int(value[1])
    except (TypeError, ValueError, OverflowError):
        return "its nozzle temperatures aren't numbers"
    if low > high:
        return "its nozzle temperatures are out of order"
    return None


def _invalid(name: Any, entry: Any) -> str | None:
    if not isinstance(name, str) or not name.strip():
        return "it has no name"
    if not isinstance(entry, dict):
        return "it isn't a filament entry"
    filament_id = entry.get("filament_id")
    if not isinstance(filament_id, str) or not filament_id:
        return "it has no filament ID"
    if not QF_ID.match(filament_id):
        return f"its ID {filament_id} isn't shaped like QIDI's (QF, a letter, two digits)"
    for key, label in (("filament_vendor", "brand"), ("type", "material type")):
        if not isinstance(entry.get(key), str) or not entry[key].strip():
            return f"it has no {label}"
    return _nozzle_temperatures_problem(entry)


def _normalized(value: Any) -> Any:
    """Numbers as numbers, lists in order, key order ignored."""
    if isinstance(value, dict):
        return {key: _normalized(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_normalized(item) for item in value]
    if isinstance(value, bool) or value is None:
        return value
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value.strip())
        except ValueError:
            return value
    return value


def _same(name: str, entry: dict, other: tuple[str, dict] | None) -> bool:
    return other is not None and other[0] == name and _normalized(other[1]) == _normalized(entry)


# --- Classification ---------------------------------------------------------------------------------------------------


@dataclass
class Row:
    id: str
    origin: str  # edited, own, retired
    name: str
    entry: dict
    base_hash: str | None = None


@dataclass
class Report:
    imported: list[str] = field(default_factory=list)
    edited: list[str] = field(default_factory=list)
    clashes: list[dict] = field(default_factory=list)
    skipped: list[dict] = field(default_factory=list)
    returned: list[str] = field(default_factory=list)
    unresolved_slots: list[str] = field(default_factory=list)
    backup: str | None = None

    def to_json(self, time: str) -> dict:
        return {"time": time, "imported": self.imported, "edited": self.edited, "clashes": self.clashes,
                "skipped": self.skipped, "returned": self.returned, "unresolved_slots": self.unresolved_slots,
                "backup": self.backup}

    @property
    def nothing_found(self) -> bool:
        return not (self.imported or self.edited or self.clashes or self.skipped or self.returned
                    or self.unresolved_slots)

    def lines(self) -> list[str]:
        """What the installer prints."""
        if self.nothing_found:
            return ["Nothing in QIDI's filament files needed importing into Valve Oil's filament library."]
        lines = []
        if self.imported:
            lines.append(f"Imported {len(self.imported)} of your own filaments into Valve Oil's filament library: "
                         + ", ".join(self.imported) + ".")
        if self.edited:
            lines.append(f"Kept your changes to {len(self.edited)} filaments in Valve Oil's filament library: "
                         + ", ".join(self.edited) + ".")
        for clash in self.clashes:
            lines.append(f"Your filament {clash['name']} ({clash['id']}) was kept. {clash['reason']}")
        for skipped in self.skipped:
            where = f" A copy is in {self.backup}." if self.backup else ""
            lines.append(f"{skipped['name']} wasn't imported into Valve Oil's filament library because "
                         f"{skipped['reason']}.{where}")
        if self.returned:
            lines.append("QIDI filaments missing from QIDI's file are back in Valve Oil's filament library: "
                         + ", ".join(self.returned) + ".")
        if self.unresolved_slots:
            lines.append("Saved slots hold filament IDs that aren't in any filament list, and they load with PLA "
                         "temperatures until you pick a filament for them: " + ", ".join(self.unresolved_slots) + ".")
        return lines


@dataclass(frozen=True)
class LiveFiles:
    """QIDI's four files and the removed-filaments record, as found."""
    entries: dict[str, OrderedDict]  # by nozzle, for each file that parsed
    data: dict[str, bytes]  # by nozzle, each file's bytes as read
    problems: dict[str, str]  # by nozzle, why a file present couldn't be used
    record: list[tuple[str, dict]]
    record_data: bytes | None
    record_problem: str | None


def read_live(qidi: Path, record_path: Path) -> LiveFiles:
    entries, data, problems = {}, {}, {}
    for nozzle in NOZZLES:
        parsed, raw, problem = _read_entries(qidi / file_name(nozzle))
        if raw is not None:
            data[nozzle] = raw
        if parsed is not None:
            entries[nozzle] = parsed
        if problem is not None:
            problems[nozzle] = problem
    record, record_problem = _read_record(record_path)
    try:
        record_data = record_path.read_bytes()
    except OSError:
        record_data = None
    return LiveFiles(entries, data, problems, record, record_data, record_problem)


def classify(live: LiveFiles, *, stock: dict[str, OrderedDict], package: Package, slots: dict[str, str],
             taken: Iterable[str] = ()) -> tuple[list[Row], Report]:
    """The design's classification table: the operator rows to import and the report. `taken` are IDs the operator
    table already holds, which are never imported again."""
    shipped = package.by_id()
    shipped_names = {filament.name: filament for filament in package.filaments}
    stock_by_id = {}
    for name, entry in (stock.get("0.4") or {}).items():
        if isinstance(entry, dict) and isinstance(entry.get("filament_id"), str):
            stock_by_id.setdefault(entry["filament_id"], (name, entry))
    used = set(slots.values())
    report = Report()
    rows: list[Row] = []
    taken = set(taken)
    seen: set[str] = set()

    for nozzle, problem in live.problems.items():
        report.skipped.append({"name": f"QIDI's {file_name(nozzle)}", "reason": problem})
    if live.record_problem:
        report.skipped.append({"name": REMOVED_RECORD, "reason": live.record_problem})

    candidates: list[tuple[Any, Any, bool]] = [(name, entry, True) for name, entry in (live.entries.get("0.4") or {}).items()]
    # What box_rfid moved out of the 0.4 mm list comes before the other sizes' copies of it, since QIDI's code reads
    # only the 0.4 mm list.
    candidates += [(name, entry, False) for name, entry in live.record]
    in_04 = {entry.get("filament_id") for _, entry, _ in candidates if isinstance(entry, dict)}
    for nozzle in NOZZLES:
        if nozzle == "0.4":
            continue
        for name, entry in (live.entries.get(nozzle) or {}).items():
            # Entries only another size's file has; the others are that file's copies of the 0.4 mm list's.
            if not (isinstance(entry, dict) and entry.get("filament_id") in in_04):
                candidates.append((name, entry, False))

    for name, entry, from_04 in candidates:
        problem = _invalid(name, entry)
        if problem:
            if isinstance(entry, dict) and entry.get("filament_id") in seen:
                continue  # a copy of one already taken, from another size's file or the record
            report.skipped.append({"name": name if isinstance(name, str) and name.strip() else "(no name)",
                                   "reason": problem})
            continue
        filament_id = entry["filament_id"]
        if filament_id in seen:
            if from_04:
                report.skipped.append({"name": name, "reason": f"another filament in QIDI's file has its ID {filament_id}"})
            continue
        seen.add(filament_id)
        if filament_id in taken:
            continue
        candidate = Filament(filament_id, name, entry)
        unedited = (candidate.hash in package.known.get(filament_id, ())
                    or _same(name, entry, stock_by_id.get(filament_id))
                    or (filament_id in shipped and _same(name, entry, (shipped[filament_id].name, shipped[filament_id].entry))))
        if unedited:
            if filament_id not in shipped and filament_id in used:
                # QIDI's or Valve Oil's, no longer shipped, and a slot holds it.
                rows.append(Row(filament_id, "retired", name, entry))
            continue
        registered = package.ids.get(filament_id)
        known_id = filament_id in package.known or registered is not None or filament_id in stock_by_id
        same_filament = registered is None or (
            registered.get("vendor") == entry.get("filament_vendor") and registered.get("type") == entry.get("type"))
        if known_id and same_filament:
            base = shipped.get(filament_id)
            rows.append(Row(filament_id, "edited", name, entry, base.hash if base else None))
            report.edited.append(name)
            continue
        rows.append(Row(filament_id, "own", name, entry))
        report.imported.append(name)
        if filament_id in shipped:
            report.clashes.append({"id": filament_id, "name": name,
                                   "reason": f"Valve Oil's {shipped[filament_id].name} has the same ID and is left "
                                             "out on this printer."})
        elif name in shipped_names:
            report.clashes.append({"id": filament_id, "name": name,
                                   "reason": f"Valve Oil's {name} ({shipped_names[name].id}) has the same name and is "
                                             "left out on this printer."})

    # QIDI's stock filaments the operator deleted come back as Valve Oil's.
    recorded = {entry.get("filament_id") for _, entry in live.record}
    if "0.4" in live.entries:
        present = {entry.get("filament_id") for entry in live.entries["0.4"].values() if isinstance(entry, dict)}
        for filament_id, (name, _) in stock_by_id.items():
            if filament_id not in present and filament_id not in recorded and filament_id in shipped:
                report.returned.append(shipped[filament_id].name)

    resolved = set(shipped) | {row.id for row in rows} | taken
    for slot, filament_id in slots.items():
        if filament_id not in resolved and filament_id not in report.unresolved_slots:
            report.unresolved_slots.append(filament_id)
    return rows, report


# --- The install's part -----------------------------------------------------------------------------------------------


# The meta keys an install changes, which undo puts back.
INSTALL_META = ("shipped_qidi_list", "migrated", "report", "report_dismissed", "qidi_restored", "exported")


@dataclass
class _Before:
    """An existing database as the install found it, for undo."""
    shipped: list[tuple]
    meta: dict[str, str | None]
    inserted: list[str] = field(default_factory=list)  # operator rows the install added


@dataclass
class Outcome:
    migrated_now: bool = False
    lines: list[str] = field(default_factory=list)
    created: bool = False  # the database is new in this run
    before: _Before | None = None  # an existing database as the install found it


def backup_members(printer_data_root: Path, environ: dict[str, str] | None, *,
                   keep_damaged: bool = False) -> tuple[tuple[str, bytes], ...]:
    """What the install's backup holds beside the config folder: the library database, and, until the install that
    puts them back to stock, QIDI's filament files and the removed-filaments record as found (migration step 1). A
    database SQLite can't read stops the install (library_error); with keep_damaged, as uninstall, which doesn't stop,
    its file goes into the backup as it is."""
    members: list[tuple[str, bytes]] = []
    database = database_path(printer_data_root)
    meta: dict[str, str] = {}
    if database.is_file():
        try:
            snapshot, meta = _database_snapshot(database)
            members.append((BACKUP_DATABASE, snapshot))
        except sqlite3.Error as exc:
            if not keep_damaged:
                raise library_error(database, exc) from exc
            try:
                members.append((BACKUP_DATABASE, database.read_bytes()))
            except OSError:
                pass
    if "qidi_restored" not in meta:
        qidi = qidi_dir(environ)
        for nozzle in NOZZLES:
            try:
                members.append((BACKUP_QIDI.format(nozzle=nozzle), (qidi / file_name(nozzle)).read_bytes()))
            except OSError:
                continue
        try:
            members.append((BACKUP_RECORD, (printer_data_root / REMOVED_RECORD).read_bytes()))
        except OSError:
            pass
    return tuple(members)


def _database_snapshot(database: Path) -> tuple[bytes, dict[str, str]]:
    """A consistent copy of the database, WAL included, and its meta."""
    source = _connect(database, existing=True)
    try:
        meta = _meta(source)
        with tempfile.TemporaryDirectory(prefix="vo-filaments-") as folder:
            copy = sqlite3.connect(str(Path(folder) / "filaments.db"))
            try:
                source.backup(copy)
            finally:
                copy.close()
            return (Path(folder) / "filaments.db").read_bytes(), meta
    finally:
        source.close()


def prepare(*, printer_data_root: Path, config_root: Path, installer_root: Path, environ: dict[str, str] | None,
            printer, firmware: str, backup: str | Path | None, journal=None, restore_qidi: bool = True,
            package: Package | None = None, outcome: Outcome | None = None) -> Outcome:
    """Raises library_error's error when SQLite fails on a database that was already there."""
    database = database_path(printer_data_root)
    existed = database.exists()
    try:
        return _prepare(printer_data_root=printer_data_root, config_root=config_root, installer_root=installer_root,
                        environ=environ, printer=printer, firmware=firmware, backup=backup, journal=journal,
                        restore_qidi=restore_qidi, package=package, outcome=outcome)
    except sqlite3.Error as exc:
        if existed:
            raise library_error(database, exc) from exc
        raise


def _prepare(*, printer_data_root: Path, config_root: Path, installer_root: Path, environ: dict[str, str] | None,
             printer, firmware: str, backup: str | Path | None, journal, restore_qidi: bool, package: Package | None,
             outcome: Outcome | None) -> Outcome:
    """Every install's part, before Klipper restarts: see the module docstring. restore_qidi False, as before a QIDI
    firmware update whose package replaces QIDI's files anyway, leaves the stock restore to the install after it.
    journal, the install's RollbackJournal, puts QIDI's files and the record back if the install fails. `outcome`, filled
    in as the run goes, is what undo needs even when this raises."""
    package = package or load_package()
    outcome = outcome if outcome is not None else Outcome()
    database = database_path(printer_data_root)
    database.parent.mkdir(parents=True, exist_ok=True)
    qidi = qidi_dir(environ)
    record_path = printer_data_root / REMOVED_RECORD
    slots = saved_slot_ids(config_root)
    fresh = not database.exists()
    if fresh:
        building = database.with_name(database.name + ".vo-new")
        for leftover in (building, Path(f"{building}-wal"), Path(f"{building}-shm"), Path(f"{building}-journal")):
            if leftover.exists():
                leftover.unlink()
        connection = _connect(building)
    else:
        building = database
        connection = _connect(database)
    before = None
    try:
        pragmas, statements = _schema_statements()
        if not fresh:
            meta = _meta(connection)
            before = _Before(shipped=connection.execute(
                "SELECT id, position, name, entry, hash FROM shipped ORDER BY position").fetchall(),
                meta={key: meta.get(key) for key in INSTALL_META})
            outcome.before = before
            if meta.get("exported"):
                outcome.lines += _take_back_exported(connection, meta["exported"], qidi=qidi, journal=journal)
            for pragma in pragmas:
                connection.execute(pragma)
        connection.execute("BEGIN IMMEDIATE")
        try:
            for statement in statements:
                connection.execute(statement)
            meta = _meta(connection)
            retired = _replace_shipped(connection, package, used=set(slots.values()))
            if before is not None:
                before.inserted += retired
            if "migrated" not in meta:
                live = read_live(qidi, record_path)
                stock = _stock(installer_root, printer, firmware)
                taken = {row[0] for row in connection.execute("SELECT id FROM operator")}
                rows, report = classify(live, stock=stock, package=package, slots=slots, taken=taken)
                report.backup = str(backup) if backup else None
                _insert_rows(connection, rows)
                if before is not None:
                    before.inserted += [row.id for row in rows]
                time = _now()
                sources = {str(qidi / file_name(nozzle)): _sha256(data) for nozzle, data in live.data.items()}
                if live.record_data is not None:
                    sources[str(record_path)] = _sha256(live.record_data)
                _set_meta(connection, "report", json.dumps(report.to_json(time), ensure_ascii=False))
                _set_meta(connection, "migrated", json.dumps({"time": time, "sources": sources}))
                connection.execute("DELETE FROM meta WHERE key = 'report_dismissed'")
                outcome.migrated_now = True
                outcome.lines += report.lines()
            connection.execute("COMMIT")
        except BaseException:
            connection.execute("ROLLBACK")
            raise
        if fresh:
            for pragma in pragmas:
                connection.execute(pragma)
    finally:
        connection.close()
    if fresh:
        _settle_new_database(building, database)
        outcome.created = True
    if restore_qidi:
        outcome.lines += _restore_stock(database, qidi=qidi, stock_folder=_stock_folder(installer_root, printer, firmware),
                                        record_path=record_path, journal=journal, outcome=outcome)
    _give_to_printer_user(printer_data_root)
    return outcome


def _settle_new_database(building: Path, database: Path) -> None:
    for side in (Path(f"{building}-wal"), Path(f"{building}-shm")):
        if side.exists():
            # A clean close checkpoints and removes them; one left means the new file isn't complete on its own.
            raise InstallerError(f"The new filament library at {building} didn't close cleanly.")
    with building.open("rb") as handle:
        os.fsync(handle.fileno())
    os.replace(building, database)
    fsync_directory(database.parent)


def _stock_folder(installer_root: Path, printer, firmware: str) -> Path | None:
    if printer is None or not firmware:
        return None
    return stock_dir(installer_root, printer, firmware)


def _stock(installer_root: Path, printer, firmware: str) -> dict[str, OrderedDict]:
    folder = _stock_folder(installer_root, printer, firmware)
    stock = {}
    if folder is None:
        return stock
    for nozzle in NOZZLES:
        parsed, _, _ = _read_entries(folder / file_name(nozzle))
        if parsed is not None:
            stock[nozzle] = parsed
    return stock


def _replace_shipped(connection: sqlite3.Connection, package: Package, *, used: set[str]) -> list[str]:
    """This release's shipped filaments in place of the last, with a dropped one a slot uses kept as `retired`. Returns
    the IDs it kept that way."""
    new = package.by_id()
    operator_ids = {row[0] for row in connection.execute("SELECT id FROM operator")}
    dropped = [(filament_id, name, entry) for filament_id, name, entry in
               connection.execute("SELECT id, name, entry FROM shipped ORDER BY position")
               if filament_id not in new and filament_id in used and filament_id not in operator_ids]
    position = _next_position(connection)
    for offset, (filament_id, name, entry) in enumerate(dropped):
        connection.execute("INSERT INTO operator (id, origin, position, name, entry, base_hash) VALUES (?, 'retired', ?, ?, ?, NULL)",
                           (filament_id, position + offset, name, entry))
    connection.execute("DELETE FROM shipped")
    connection.executemany(
        "INSERT INTO shipped (id, position, name, entry, hash) VALUES (?, ?, ?, ?, ?)",
        [(filament.id, index, filament.name, json.dumps(filament.entry, ensure_ascii=False), filament.hash)
         for index, filament in enumerate(package.filaments)])
    _set_meta(connection, "shipped_qidi_list", package.qidi_list)
    return [filament_id for filament_id, _, _ in dropped]


def _next_position(connection: sqlite3.Connection) -> int:
    (highest,) = connection.execute("SELECT MAX(position) FROM operator").fetchone()
    return 0 if highest is None else highest + 1


def _insert_rows(connection: sqlite3.Connection, rows: list[Row]) -> None:
    position = _next_position(connection)
    connection.executemany(
        "INSERT INTO operator (id, origin, position, name, entry, base_hash) VALUES (?, ?, ?, ?, ?, ?)",
        [(row.id, row.origin, position + index, row.name, json.dumps(row.entry, ensure_ascii=False), row.base_hash)
         for index, row in enumerate(rows)])


def _restore_stock(database: Path, *, qidi: Path, stock_folder: Path | None, record_path: Path, journal,
                   outcome: Outcome) -> list[str]:
    """Migration step 3: QIDI's files back to QIDI's stock bytes, each by temp file and rename, the record retired, and
    meta.qidi_restored set. Runs once meta.migrated is set and until meta.qidi_restored is."""
    connection = _connect(database)
    try:
        meta = _meta(connection)
    finally:
        connection.close()
    if "migrated" not in meta or "qidi_restored" in meta:
        return []
    lines = []
    for nozzle in NOZZLES:
        live = qidi / file_name(nozzle)
        if not live.is_file() or live.is_symlink():
            continue  # a file QIDI's firmware doesn't have stays missing
        entries, current, problem = _read_entries(live)
        if problem is not None:
            if not outcome.migrated_now:  # the import just said so
                lines.append(f"QIDI's {file_name(nozzle)} was left as it is because {problem}.")
            continue
        stock = None
        if stock_folder is not None:
            try:
                stock = (stock_folder / file_name(nozzle)).read_bytes()
            except OSError:
                stock = None
        if stock is None:
            lines.append(f"QIDI's {file_name(nozzle)} was left as it is because this release has no stock copy of it "
                         "for this firmware.")
            continue
        if current == stock:
            continue
        if journal is not None:
            journal.track_file(live)
            journal.note_write()
        mode = live.stat().st_mode & 0o777
        atomic_write_bytes(live, stock, mode=mode)
    if record_path.exists():
        if journal is not None:
            journal.track_file(record_path)
            journal.note_write()
        atomic_delete(record_path)
    connection = _connect(database)
    try:
        connection.execute("BEGIN IMMEDIATE")
        _set_meta(connection, "qidi_restored", _now())
        connection.execute("COMMIT")
    finally:
        connection.close()
    return lines


def undo(printer_data_root: Path, outcome: Outcome) -> None:
    """A failed install's changes to the library, taken back while its journal puts QIDI's files and the record back as
    it found them: a database it created goes, and in one it found, the shipped filaments, the operator rows it added,
    and the meta it changed are as they were. The next install then does it all again."""
    database = database_path(printer_data_root)
    if outcome.created:
        for path in (database, Path(f"{database}-wal"), Path(f"{database}-shm")):
            if path.exists():
                path.unlink()
        fsync_directory(database.parent)
        return
    before = outcome.before
    if before is None or not database.is_file():
        return
    connection = _connect(database)
    try:
        connection.execute("BEGIN IMMEDIATE")
        try:
            connection.execute("DELETE FROM shipped")
            connection.executemany("INSERT INTO shipped (id, position, name, entry, hash) VALUES (?, ?, ?, ?, ?)",
                                   before.shipped)
            connection.executemany("DELETE FROM operator WHERE id = ?", [(filament_id,) for filament_id in before.inserted])
            for key, value in before.meta.items():
                if value is None:
                    connection.execute("DELETE FROM meta WHERE key = ?", (key,))
                else:
                    _set_meta(connection, key, value)
            connection.execute("COMMIT")
        except BaseException:
            connection.execute("ROLLBACK")
            raise
    finally:
        connection.close()


def _take_back_exported(connection: sqlite3.Connection, exported_text: str, *, qidi: Path, journal) -> list[str]:
    """Take out of QIDI's 0.4 mm file the filaments uninstall added there, while each is still what it added."""
    try:
        exported = set(json.loads(exported_text))
    except (ValueError, TypeError):
        exported = set()
    path = qidi / file_name("0.4")
    entries, _, problem = _read_entries(path)
    if problem is not None:
        return [f"The filaments the last uninstall added to QIDI's {file_name('0.4')} stay there because {problem}."]
    lines = []
    if entries is not None and exported:
        merged = _merged(connection)
        removed = []
        for name in list(entries):
            entry = entries[name]
            filament_id = entry.get("filament_id") if isinstance(entry, dict) else None
            if filament_id in exported and filament_id in merged and canonical_hash(name, entry) == canonical_hash(*merged[filament_id]):
                del entries[name]
                removed.append(name)
        if removed:
            if journal is not None:
                journal.track_file(path)
                journal.note_write()
            atomic_write_bytes(path, (json.dumps(entries, ensure_ascii=False, indent=2) + "\n").encode("utf-8"),
                               mode=path.stat().st_mode & 0o777)
            lines.append(f"Took the filaments the last uninstall added back out of QIDI's {file_name('0.4')}: "
                         + ", ".join(removed) + ".")
    connection.execute("DELETE FROM meta WHERE key = 'exported'")
    return lines


def _give_to_printer_user(printer_data_root: Path) -> None:
    """A run as root leaves what it made owned by printer_data's owner, the qidi user the service runs as."""
    if not hasattr(os, "geteuid") or os.geteuid() != 0:
        return
    try:
        owner = printer_data_root.stat()
    except OSError:
        return
    if owner.st_uid == 0:
        return
    folder = printer_data_root / FOLDER
    database = printer_data_root / DATABASE
    for path in (folder, database, Path(f"{database}-wal"), Path(f"{database}-shm")):
        try:
            os.chown(path, owner.st_uid, owner.st_gid, follow_symlinks=False)
        except FileNotFoundError:
            continue


def dry_run_line(printer_data_root: Path) -> str:
    database = database_path(printer_data_root)
    meta: dict[str, str] = {}
    if database.is_file():
        try:
            connection = _connect(database, existing=True)
            try:
                meta = _meta(connection)
            finally:
                connection.close()
        except sqlite3.Error as exc:
            return f"  - would stop. {library_error(database, exc).message}"
    if "migrated" not in meta:
        return ("  - would set up Valve Oil's filament library, import your filaments from QIDI's filament files, and "
                "put those files back to QIDI's stock contents")
    if "qidi_restored" not in meta:
        return "  - would update Valve Oil's filament library and put QIDI's filament files back to QIDI's stock contents"
    return "  - would update Valve Oil's filament library, keeping your own filaments and changes"


# --- Uninstall --------------------------------------------------------------------------------------------------------


def export_for_uninstall(*, printer_data_root: Path, config_root: Path, environ: dict[str, str] | None,
                         journal=None) -> list[str]:
    """Add to QIDI's 0.4 mm file each library filament a saved slot or the external spool uses that the file lacks,
    after recording their IDs in meta.exported. The database stays. Returns what to tell the operator."""
    database = database_path(printer_data_root)
    if not database.is_file():
        return []
    slots = saved_slot_ids(config_root)
    if not slots:
        return []
    path = qidi_dir(environ) / file_name("0.4")
    entries, _, problem = _read_entries(path)
    if entries is None:
        reason = problem or "it's missing"
        return [f"QIDI's {file_name('0.4')} didn't get the library filaments your slots use because {reason}."]
    try:
        added, lines = _record_export(database, entries, slots)
    except sqlite3.Error as exc:
        return [f"Valve Oil's filament library at {database} couldn't be read ({exc}), so QIDI's {file_name('0.4')} "
                "didn't get the library filaments your slots use."]
    if not added:
        return lines
    if journal is not None:
        journal.track_file(path)
        journal.note_write()
    atomic_write_bytes(path, (json.dumps(entries, ensure_ascii=False, indent=2) + "\n").encode("utf-8"),
                       mode=path.stat().st_mode & 0o777)
    lines.append(f"Added to QIDI's {file_name('0.4')} the library filaments your slots use: "
                 + ", ".join(name for _, name in added) + ".")
    return lines


def _record_export(database: Path, entries: OrderedDict, slots: dict[str, str]) -> tuple[list[tuple[str, str]], list[str]]:
    """Adds to `entries` the library filaments the slots use that QIDI's file lacks, and records their IDs in
    meta.exported before the file is written."""
    connection = _connect(database, existing=True)
    try:
        merged = _merged(connection)
        present_ids = {entry.get("filament_id") for entry in entries.values() if isinstance(entry, dict)}
        added, lines = [], []
        for filament_id in dict.fromkeys(slots.values()):
            if filament_id in present_ids or filament_id not in merged:
                continue
            name, entry = merged[filament_id]
            if name in entries:
                lines.append(f"QIDI's {file_name('0.4')} already has a filament named {name}, so {filament_id} "
                             "wasn't added.")
                continue
            entries[name] = entry
            present_ids.add(filament_id)
            added.append((filament_id, name))
        if not added:
            return added, lines
        exported = set()
        meta = _meta(connection)
        try:
            exported = set(json.loads(meta.get("exported", "[]")))
        except (ValueError, TypeError):
            pass
        exported |= {filament_id for filament_id, _ in added}
        connection.execute("BEGIN IMMEDIATE")
        _set_meta(connection, "exported", json.dumps(sorted(exported)))
        connection.execute("COMMIT")
    finally:
        connection.close()
    return added, lines
