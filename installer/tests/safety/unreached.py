"""The unreached scan: installer call sites that can change the printer, and which of them no crash run reached.

It parses installer/runtime/*.py and installer/system/*.py and finds every call that can change the printer:

- Python's own writes: `open` and `Path.open` with a writing mode, `write_text`, `write_bytes`, `touch`, and
  `tempfile`'s files and folders;
- renames, removals, folders, links, and modes: `os.rename`, `os.replace`, `os.remove`, `os.unlink`, `os.rmdir`,
  `os.mkdir`, `os.makedirs`, `os.symlink`, `os.link`, `os.chmod`, `os.chown`, `os.truncate`, `os.utime`, and the
  `Path` methods of the same names (`rename`, `replace`, `unlink`, `rmdir`, `mkdir`, `symlink_to`, `hardlink_to`,
  `chmod`);
- `shutil`'s copies, moves, and removals;
- commands: `subprocess.run`, `Popen`, `call`, `check_call`, `check_output`, the sudo helpers (`run_sudo`,
  `run_sudo_or_raise`, `run_sudo_ignore_failure`, `popen_sudo`, `run_as_root`, `run_installer`), and a call of
  `run(...)`, the command runner every installer function takes;
- the atomic helpers: `atomic_write_bytes`, `atomic_write_text`, `atomic_delete`.

A call is reached when a change or command a crash run recorded has a frame on one of the call's lines
(installer/tests/host/commands.py `call_site`). The crash runs write the frames they reached to
build/safety/reached.json (crash.py), and this scan reads them from the run just made, or from that file.

openspec/contracts/safety/unreached.yaml lists the sites no scenario reaches, each with the reason; its header has the
schema. The gate is off while it says `gate: false`, and then the scan only counts. With the gate on, and the crash
runs made with every scenario, an unlisted unreached site fails the check, and so does a listed one that is reached.
`--gate` turns the gate on for any run.
"""
from __future__ import annotations

import ast
import json
from dataclasses import dataclass
from pathlib import Path

from installer.tests.safety.report import Options, Report

REPO_ROOT = Path(__file__).resolve().parents[3]
SCANNED = ("installer/runtime/*.py", "installer/system/*.py")
LIST_FILE = REPO_ROOT / "openspec/contracts/safety/unreached.yaml"
REACHED_FILE = REPO_ROOT / "build/safety/reached.json"
UNREACHED_FILE = REPO_ROOT / "build/safety/unreached.json"

OS_CHANGES = {"rename", "replace", "remove", "unlink", "rmdir", "removedirs", "mkdir", "makedirs", "symlink", "link",
              "chmod", "lchmod", "chown", "lchown", "fchmod", "fchown", "truncate", "ftruncate", "utime", "mkfifo",
              "mknod", "write"}
PATH_CHANGES = {"rename", "replace", "unlink", "rmdir", "mkdir", "symlink_to", "hardlink_to", "chmod", "lchmod",
                "write_text", "write_bytes", "touch"}
SHUTIL_CHANGES = {"copy", "copy2", "copyfile", "copyfileobj", "copymode", "copystat", "copytree", "move", "rmtree",
                  "chown", "make_archive", "unpack_archive"}
TEMPFILE_CHANGES = {"mkstemp", "mkdtemp", "NamedTemporaryFile", "TemporaryFile", "TemporaryDirectory",
                    "SpooledTemporaryFile"}
SUBPROCESS_CALLS = {"run", "Popen", "call", "check_call", "check_output"}
HELPERS = {"run_sudo", "run_sudo_or_raise", "run_sudo_ignore_failure", "popen_sudo", "run_as_root", "run_installer",
           "atomic_write_bytes", "atomic_write_text", "atomic_delete", "run"}
# Methods whose name says a change only on a path-like receiver; on anything else (`str.replace`) they're not one.
PATHLIKE_ONLY = {"rename", "replace", "write", "chmod", "mkdir", "unlink", "rmdir", "touch"}


@dataclass(frozen=True)
class Site:
    file: str
    line: int
    end_line: int
    function: str
    call: str

    def describe(self) -> str:
        return f"{self.file}:{self.line} in {self.function}: {self.call}"

    def key(self) -> tuple[str, str, str]:
        return self.file, self.function, self.call


def _dotted(node: ast.AST) -> str:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        inner = _dotted(node.value)
        return f"{inner}.{node.attr}" if inner else node.attr
    if isinstance(node, ast.Call):
        return _dotted(node.func) + "()"
    return ""


def _writing_mode(call: ast.Call, position: int) -> bool:
    mode = call.args[position] if len(call.args) > position else next(
        (keyword.value for keyword in call.keywords if keyword.arg == "mode"), None)
    if mode is None:
        return False
    if isinstance(mode, ast.Constant) and isinstance(mode.value, str):
        return any(letter in mode.value for letter in "wax+")
    return True  # a mode chosen at run time may write


def _changes(call: ast.Call) -> bool:
    """Whether a call can change the printer (see the module docstring)."""
    func = call.func
    if isinstance(func, ast.Name):
        if func.id == "open":
            return _writing_mode(call, 1)
        return func.id in HELPERS or func.id in TEMPFILE_CHANGES
    if not isinstance(func, ast.Attribute):
        return False
    receiver, name = _dotted(func.value), func.attr
    if receiver == "os":
        return name in OS_CHANGES
    if receiver == "shutil":
        return name in SHUTIL_CHANGES
    if receiver == "tempfile":
        return name in TEMPFILE_CHANGES
    if receiver == "subprocess":
        return name in SUBPROCESS_CALLS
    if receiver.endswith(("sudo", "fs_atomic")):
        return name in HELPERS
    if name == "open" and "urllib" in receiver:
        return False
    if name == "open":
        # tarfile.open(name, mode), gzip.open(name, mode); a Path's open(mode)
        return _writing_mode(call, 1 if receiver in ("tarfile", "gzip", "bz2", "lzma", "io", "codecs") else 0)
    if name in PATH_CHANGES:
        if name in PATHLIKE_ONLY and isinstance(func.value, ast.Constant):
            return False
        if name == "replace" and (len(call.args) != 1 or receiver == "dataclasses"):
            return False  # str.replace(old, new), datetime's replace(tzinfo=...), dataclasses.replace(obj, ...)
        return True
    return False


def scan(root: Path = REPO_ROOT) -> list[Site]:
    sites: list[Site] = []
    for pattern in SCANNED:
        for path in sorted(root.glob(pattern)):
            relative = path.relative_to(root).as_posix()
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=relative)
            sites += _sites(tree, relative)
    return sites


def _sites(tree: ast.AST, relative: str) -> list[Site]:
    found: list[Site] = []

    def visit(node: ast.AST, function: str) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                visit(child, child.name if function == "<module>" else f"{function}.{child.name}")
                continue
            if isinstance(child, ast.Call) and _changes(child):
                written = ast.unparse(child.func)
                found.append(Site(relative, child.lineno, child.end_lineno or child.lineno, function,
                                  (written if len(written) <= 80 else written[:77] + "...") + "(...)"))
            visit(child, function)

    visit(tree, "<module>")
    return found


def reached_lines(sites: set[str]) -> dict[str, set[int]]:
    """`file:line in function` frames as lines per file."""
    lines: dict[str, set[int]] = {}
    for frame in sites:
        where = frame.split(" in ", 1)[0]
        file, _, line = where.rpartition(":")
        if line.isdigit():
            lines.setdefault(file, set()).add(int(line))
    return lines


def unreached(sites: list[Site], reached: set[str]) -> list[Site]:
    lines = reached_lines(reached)
    return [site for site in sites
            if not any(line in lines.get(site.file, ()) for line in range(site.line, site.end_line + 1))]


def load_list() -> tuple[bool, list[dict]]:
    import yaml

    data = yaml.safe_load(LIST_FILE.read_text(encoding="utf-8")) or {}
    return bool(data.get("gate")), list(data.get("unreached") or [])


def _listed(site: Site, entries: list[dict]) -> dict | None:
    for entry in entries:
        if (entry.get("file"), entry.get("function"), entry.get("call")) == site.key():
            return entry
    return None


def run(options: Options = Options(), *, reached: set[str] | None = None, scenarios: list[str] | None = None) -> Report:
    report = Report()
    if reached is None:
        if not REACHED_FILE.exists():
            message = (f"unreached: no crash run recorded what it reached ({REACHED_FILE.relative_to(REPO_ROOT)}); "
                       "run python3 scripts/check_safety.py --only crash first")
            (report.failures if options.gate else report.lines).append(message)
            return report
        record = json.loads(REACHED_FILE.read_text(encoding="utf-8"))
        reached, scenarios = set(record.get("sites") or ()), list(record.get("scenarios") or ())
    from installer.tests.safety import scenarios as scenario_module

    every = {scenario.id for scenario in scenario_module.scenarios()}
    full = every <= set(scenarios or ())
    gate_on, entries = load_list()
    gated = options.gate or (gate_on and full)
    sites = scan()
    missed = unreached(sites, reached)
    unlisted = [site for site in missed if _listed(site, entries) is None]
    missed_keys = {site.key() for site in missed}
    stale = [entry for entry in entries
             if (entry.get("file"), entry.get("function"), entry.get("call")) not in missed_keys]
    UNREACHED_FILE.parent.mkdir(parents=True, exist_ok=True)
    UNREACHED_FILE.write_text(json.dumps([site.describe() for site in missed], indent=0) + "\n", encoding="utf-8")
    report.lines.append(
        f"unreached: {len(missed)} of {len(sites)} call sites that can change the printer reached by no crash run "
        f"({len(missed) - len(unlisted)} listed in unreached.yaml) from {len(scenarios or ())} of {len(every)} "
        f"scenarios; gate {'on' if gated else 'off'}; the sites are in {UNREACHED_FILE.relative_to(REPO_ROOT)}")
    if not gated:
        return report
    for site in unlisted:
        report.failures.append(
            f"unreached: {site.describe()}\n  can change the printer and no crash scenario reaches it.\n  Add a "
            "scenario that reaches it, or list it in openspec/contracts/safety/unreached.yaml with the reason.")
    for entry in stale:
        report.failures.append(
            f"unreached: {entry.get('file')} {entry.get('function')} {entry.get('call')} is listed in "
            "openspec/contracts/safety/unreached.yaml, and a crash scenario reaches it or it's gone. Remove its entry.")
    return report
