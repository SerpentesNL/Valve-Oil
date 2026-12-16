"""The runtime side of scripts/check_actors.py: each timer, callback, and event handler the flows' printers
registered from a Valve Oil module is matched to its registration in the module's source with check_actors' parser,
and fails when check_actors would want a `# vo-actor:` line there and it has none, or when the scan can't find the
registration at all, so the static and runtime views check each other.
"""
from __future__ import annotations

import ast
import importlib.util
from functools import lru_cache

from installer.tests.helpers import REPO_ROOT

EXTRAS = REPO_ROOT / "installer/klipper/extras"


@lru_cache(maxsize=None)
def check_actors():
    spec = importlib.util.spec_from_file_location("check_actors", REPO_ROOT / "scripts/check_actors.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@lru_cache(maxsize=None)
def _registrations(stem: str):
    """[(line, {names the callback can be}, needs a mark and lacks it)] for each registration in a module."""
    scan = check_actors()
    path = EXTRAS / ("%s.py" % (stem,))
    text = path.read_text(encoding="utf-8")
    siblings = {p.stem: p.read_text(encoding="utf-8") for p in EXTRAS.glob("*.py")}
    relative = path.relative_to(REPO_ROOT).as_posix()
    failing = {int(failure.split(":")[1]) for failure in scan.check_python(text, relative, siblings)}
    tree = ast.parse(text)
    module = scan.Module(tree, [ast.parse(siblings[s]) for s in scan._sibling_names(tree) if s in siblings])
    found = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call) or scan._name(node.func) not in scan.REGISTRATIONS:
            continue
        method = scan._name(node.func)
        callback = scan._callback(node, method)
        names = set()
        if callback is not None:
            for target in module.targets(callback, node) or []:
                names.add(getattr(target, "name", "<lambda>"))
            if isinstance(callback, ast.Call):
                names.add(scan._name(callback.func) or "")
            names.add(scan._name(callback) or "")
        found.append((node.lineno, names, node.lineno in failing))
    return relative, found


def runtime_failures(callbacks: dict) -> list[str]:
    failures = []
    for callback in callbacks.values():
        function = getattr(callback, "__func__", callback)
        module = getattr(function, "__module__", "") or ""
        if not module.startswith("extras.vo_"):
            continue
        stem = module[len("extras.vo_"):]
        if not (EXTRAS / ("%s.py" % (stem,))).exists():
            continue
        qualname = getattr(function, "__qualname__", "")
        parts = set(qualname.replace(".<locals>", "").split("."))
        relative, registrations = _registrations(stem)
        matches = [r for r in registrations if r[1] & parts]
        if not matches:
            failures.append("%s: vo_%s registers %s at runtime where scripts/check_actors.py can't find it; register "
                            "it so the scan sees it" % (relative, stem, qualname))
            continue
        for line, _names, lacking in matches:
            if lacking:
                failures.append("%s:%d: vo_%s's %s runs at runtime and acts without a '# vo-actor:' line"
                                % (relative, line, stem, qualname))
    return sorted(set(failures))
