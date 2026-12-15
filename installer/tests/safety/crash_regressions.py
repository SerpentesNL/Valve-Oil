"""The rank-1 regressions: each patch under installer/tests/safety/regressions/rank1/ takes out a fix the crash-point
check must catch. Its header names the property the patched code must break, the scenario that shows it, and, to keep
the run short, the call stacks to cut in and fail commands from:

    # Property: S1.5
    # Run: auto_update-max4-installed
    # Cuts: installer/runtime/auto_update.py:\\d+ in _replace_bundle

`Cuts` is a regular expression searched for in each change's and command's call stack (`file:line in function`
frames). The run cuts power before and after each change it matches and fails each command it matches. `Cuts: none`
runs the uncut case alone, and without `Cuts` the run takes the scenario's cases at PR depth. The uncut run is always
checked.

run() applies each patch to a temporary git worktree of HEAD and runs the selected cases there twice: without the
patch, where the property must hold, and with it, where it must fail. A failure known.yaml lists counts for neither.
Regressions the stand-ins can't express are in NOT_EXPRESSIBLE, with why, and in the contract README's "Not covered".

    python3 -m installer.tests.safety.crash_regressions [name ...]
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path

from installer.tests.helpers import REPO_ROOT
from installer.tests.safety.report import Options, Report

PATCHES = REPO_ROOT / "installer/tests/safety/regressions/rank1"
NOT_EXPRESSIBLE = {
    "/sbin replaced (PR #334)": "the start state, QIDI's Format External Storage having unpacked dosfstools over /, "
    "can't start before Valve Oil runs, and only an install repairs it; uninstall, restore, and the name migration "
    "from it leave it unable to start, so S1.1 fails there on QIDI's breakage until the maintainer decides whether "
    "those runs repair /sbin too",
    "#390 (a rollback of a host file patched under the tltg names)": "the tltg-era start state has this release's "
    "host patches under the current names; an earlier release's patched spoolman.py or print_stats_manager.py would "
    "need that release's patcher",
    "#445 (unmarked earlier update-check units)": "S1.6 compares an uninstall with the uncut run's, which the bug "
    "leaves the same units in, and the boot skips units the start state had as they were",
    "PR #439 (host changes left after QIDI's update deleted the state)": "S1.6 compares an uninstall with the uncut "
    "run's, which the bug leaves the same changes in",
    "PR #527 (Klipper config committed before the system changes)": "a failed system change puts back the Valve Oil "
    "Klipper the printer had, and every installed start state has this release's, so the new config still loads",
    "window (c) (bootstrap.copy_bundle's double rename)": "settle_installed_bundle copies the bundle only at the "
    "printer's own paths (/home/qidi/printer_data), which no fake root has, so no scenario reaches copy_bundle",
}
DEFAULT_JOBS = 8


@dataclass
class Regression:
    name: str
    path: Path
    property: str
    scenario: str
    cuts: str


def regressions() -> list[Regression]:
    found = []
    for path in sorted(PATCHES.glob("*.patch")):
        fields = {}
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.startswith("# "):
                break
            key, _, value = line[2:].partition(": ")
            if key in ("Property", "Run", "Cuts"):
                fields[key] = value.strip()
        found.append(Regression(path.stem, path, fields["Property"], fields["Run"], fields.get("Cuts", "")))
    return found


def run(options: Options = Options(), *, names=None, out=sys.stdout) -> Report:
    report = Report()
    jobs = options.jobs or DEFAULT_JOBS
    for regression in regressions():
        if names and regression.name not in names:
            continue
        started = time.monotonic()
        before, after, output = check(regression, jobs)
        verdict = ("fails as it must" if after and not before else
                   "DOESN'T fail" if not after else "fails without the patch too")
        line = f"{regression.name}: {regression.property} on {regression.scenario} {verdict} " \
               f"({time.monotonic() - started:.0f} s)"
        out.write(line + "\n")
        out.flush()
        report.lines.append(line)
        if not after or before:
            shown = "\n".join(f"  {item}" for item in (before or after)[:5])
            report.failures.append(f"rank-1 regression {regression.name} ({regression.path.relative_to(REPO_ROOT)}): "
                                   f"{regression.property} {verdict}.\n{shown}\n{output[-3000:]}")
    for name, why in NOT_EXPRESSIBLE.items():
        report.lines.append(f"rank-1 regression not expressible: {name}: {why}")
    return report


def check(regression: Regression, jobs: int) -> tuple[list[str], list[str], str]:
    """The property's failures in the selected cases without the patch and with it, and the runs' output."""
    folder = Path(tempfile.mkdtemp(prefix="vo-regression-"))
    worktree = folder / "tree"
    try:
        subprocess.run(["git", "worktree", "add", "--detach", "--quiet", str(worktree), "HEAD"], cwd=REPO_ROOT,
                       check=True, capture_output=True)
        found, harness, output = _find_in(worktree, regression, jobs)
        before = found + harness  # without the patch the selected cases must all run and hold
        applied = subprocess.run(["git", "apply", str(regression.path)], cwd=worktree, capture_output=True, text=True)
        if applied.returncode:
            return before, [], f"git apply failed: {applied.stderr}"
        after, _harness, patched = _find_in(worktree, regression, jobs)
        return before, after, output + patched
    finally:
        subprocess.run(["git", "worktree", "remove", "--force", str(worktree)], cwd=REPO_ROOT, capture_output=True)
        folder.rmdir()


def _find_in(tree: Path, regression: Regression, jobs: int) -> tuple[list[str], list[str], str]:
    result = subprocess.run([sys.executable, "-m", "installer.tests.safety.crash_regressions", "--find",
                             regression.scenario, "--property", regression.property, "--cuts", regression.cuts,
                             "--jobs", str(jobs)], cwd=tree, capture_output=True, text=True)
    output = result.stdout + result.stderr
    for line in reversed(result.stdout.splitlines()):
        if line.startswith("{"):
            data = json.loads(line)
            return data["found"], data["harness"], output
    return [], [f"the run printed no result: {output.strip()[-300:]}"], output


def find(scenario_id: str, prop: str, cuts: str, jobs: int) -> list[str]:
    """The cases of `scenario_id` that `cuts` selects whose `prop` fails, other than as known.yaml lists, each as
    `<case id>: <first line>`."""
    from installer.tests.safety import crash, scenarios

    sys.dont_write_bytecode = True
    scenario = scenarios.by_id(scenario_id)
    context = crash._prepare(scenario, {})
    listed = crash._parallel(context, [crash.Case("uncut", scenario.id)], 1)[0]
    results = [listed]
    if listed.baseline is not None and not any(name == "harness" for name, _ in listed.problems):
        context.listed = listed
        context.baseline = listed.baseline
        crash._warm(context, listed)
        if cuts == "none":
            cut_points, failures = [], []
        elif cuts:
            pattern = re.compile(cuts)

            def matches(step) -> bool:
                return any(pattern.search(frame) for frame in (*step.stack, step.site))

            chosen = [step.seq for step in listed.steps if matches(step)]
            cut_points = sorted({*chosen, *(seq + 1 for seq in chosen)})
            failures = [command.seq for command in listed.commands if matches(command)]
        else:
            cut_points, failures = crash.pr_cuts(listed.steps), crash.pr_failures(listed.commands)
        cases = [crash.Case("cut", scenario.id, k) for k in cut_points]
        cases += [crash.Case("fail", scenario.id, i) for i in failures]
        print(f"{scenario.id}: {len(cut_points)} cuts and {len(failures)} command failures", flush=True)
        results += crash._parallel(context, cases, jobs)
    known = [entry for entry in crash.load_known() if str(entry.get("id", "")).startswith(f"crash/{scenario.id}/")
             and entry.get("property") == prop and entry.get("found")]
    found = []
    for result in results:
        for name, text in result.problems:
            first = text.splitlines()[0] if text else ""
            if name == "harness":
                found.append(f"{result.case.id}: harness: {first}")
            elif name == prop and not any(re.search(entry["found"], first) for entry in known):
                found.append(f"{result.case.id}: {first}")
    return found


def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("names", nargs="*", help="run only these regressions")
    parser.add_argument("--find", metavar="SCENARIO", help=argparse.SUPPRESS)
    parser.add_argument("--property", help=argparse.SUPPRESS)
    parser.add_argument("--cuts", default="", help=argparse.SUPPRESS)
    parser.add_argument("--jobs", type=int, default=None)
    args = parser.parse_args(argv)
    if args.find:
        found = find(args.find, args.property, args.cuts, args.jobs or DEFAULT_JOBS)
        print(json.dumps({"found": [item for item in found if ": harness: " not in item],
                          "harness": [item for item in found if ": harness: " in item]}))
        return 0
    report = run(Options(jobs=args.jobs), names=args.names)
    for failure in report.failures:
        print(failure)
    return 1 if report.failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
