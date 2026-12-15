"""The crash-point check: cut power at chosen changes of each lifecycle operation, boot, run what comes next, and check
the rank-1 properties (openspec/contracts/safety/properties.yaml).

For each scenario (scenarios.py) the runner:

1. builds the start state once (start_states.py) and runs the operation, its boot, its next run, and an uninstall
   without a cut, in a child, recording every change (recorder.py). That run lists the changes and the commands, is
   the reference the properties compare against, and must itself hold every property;
2. chooses cut points. At PR depth: before the first and the last change made from each distinct installer call
   stack (a flush is a change, so this cuts before the first and last flush from each), and after the last change.
   Deep: before every change, and, for each distinct recovery those cuts led to, again before the first and last
   change from each of its call stacks that no other recovery was cut at (`_recovery_cuts`);
3. runs each cut in a child of its own with a fresh copy of the start state: the operation runs until the cut, the
   power-loss rule is applied, and the child ends with os._exit. A second child boots the result (boot.py), loads
   Klipper's config, runs the scenario's next run, checks the properties, and uninstalls to check S1.6;
4. runs the operation once with each command the stand-ins carried out made to fail (at PR depth the first and last
   from each call stack), then the same boot, next run, and checks.

Children run in parallel, one per core. A failure prints the property, where the cut was, what was lost, what the boot
and next run did, and the command that replays it. A counterexample listed in openspec/contracts/safety/known.yaml
warns instead, and one listed that no longer happens fails. The call sites the runs reached go to
build/safety/reached.json for the unreached scan (unreached.py).

VO_SAFETY_DEBUG=1 keeps the children's stderr and prints what the installer said in each run, and VO_SAFETY_KEEP=1
keeps each case's fake printer, for a replay.

Case ids: `crash/<scenario>/cut-<k>` (before change k; k = N is after the last change),
`crash/<scenario>/fail-<i>` (command i fails), `crash/<scenario>/cut-<k>/recovery-cut-<m>` (deep), and
`crash/<scenario>/uncut`.
"""
from __future__ import annotations

import io
import json
import os
import pickle
import re
import signal
import sys
import tempfile
import time
import traceback
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from installer.tests.host.commands import HostCommands, Recorder, _Failed
from installer.tests.safety import boot as boot_module
from installer.tests.safety import properties, scenarios as scenario_module, start_states
from installer.tests.safety.recorder import CrashRecorder
from installer.tests.safety.report import Options, Report

REPO_ROOT = Path(__file__).resolve().parents[3]
KNOWN_FILE = REPO_ROOT / "openspec/contracts/safety/known.yaml"
BUILD = REPO_ROOT / "build/safety"
REACHED_FILE = BUILD / "reached.json"
CUT_EXIT, NOT_REACHED_EXIT, ERROR_EXIT = 77, 78, 79
CASE_SECONDS = 300
FIX_LINE = ("Fix the code so the property holds. Never weaken a property, or add an exception or a known "
            "counterexample, to make it pass (openspec/contracts/safety/README.md).")


# ---- what the runs record -------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Step:
    """A change or a command, as the report shows it."""

    seq: int
    kind: str
    paths: tuple[str, ...]
    site: str
    stack: tuple[str, ...]
    detail: str = ""

    def describe(self) -> str:
        what = f"{self.kind} {' -> '.join(self.paths)}".strip()
        return f"{what}{' (' + self.detail + ')' if self.detail else ''}"


def _steps(recorder: Recorder) -> list[Step]:
    steps = []
    for event in recorder.events:
        detail = {key: value for key, value in event.detail.items()
                  if key in ("created", "replaced", "exchange", "type", "verb", "units", "offset")}
        if event.command:
            detail["command"] = " ".join(event.command[:4])
        steps.append(Step(event.seq, event.kind, tuple(recorder.printer_path(path) for path in event.paths),
                          event.site, event.stack, ", ".join(f"{k}={v}" for k, v in detail.items())))
    return steps


def _commands(recorder: Recorder) -> list[Step]:
    return [Step(index, "command", (" ".join(ran.argv),), ran.site, ran.stack, "sudo" if ran.sudo else "")
            for index, ran in enumerate(recorder.commands)]


def _reached(*recorders: Recorder) -> set[str]:
    sites: set[str] = set()
    for recorder in recorders:
        for item in (*recorder.events, *recorder.commands):
            sites.update(item.stack)
            if item.site:
                sites.add(item.site)
    return {site.split(" in ")[0] for site in sites}


class FailingCommands(HostCommands):
    """The stand-ins, with the command at `fail_at` (counting every command run, from 0) failing with status 1."""

    def __init__(self, root: Path, *, fail_at: int, recorder: Recorder | None = None) -> None:
        super().__init__(root, recorder=recorder)
        self.fail_at = fail_at
        self._next = -1
        self.failed: str | None = None

    def __call__(self, command, **kwargs):
        self._next = len(self.recorder.commands)
        return super().__call__(command, **kwargs)

    def run(self, argv, *, sudo, input=None, binary=False):
        if self._next == self.fail_at:
            self._next = -1
            self.failed = " ".join(argv)
            raise _Failed(f"{argv[0]}: failed (the safety check's injected failure)", 1)
        self._next = -1
        return super().run(argv, sudo=sudo, input=input, binary=binary)


# ---- one case -------------------------------------------------------------------------------------------------------


@dataclass
class Case:
    kind: str  # "uncut", "cut", "fail", "recovery-cut"
    scenario_id: str
    index: int = -1
    second: int = -1

    @property
    def id(self) -> str:
        base = f"crash/{self.scenario_id}"
        if self.kind == "uncut":
            return f"{base}/uncut"
        if self.kind == "cut":
            return f"{base}/cut-{self.index}"
        if self.kind == "fail":
            return f"{base}/fail-{self.index}"
        return f"{base}/cut-{self.index}/recovery-cut-{self.second}"

    @staticmethod
    def parse(case_id: str) -> "Case":
        match = re.fullmatch(r"crash/([^/]+)/(?:(uncut)|cut-(\d+)(?:/recovery-cut-(\d+))?|fail-(\d+))", case_id)
        if not match:
            raise ValueError(f"Not a crash case id: {case_id}")
        scenario, uncut, cut, second, fail = match.groups()
        if uncut:
            return Case("uncut", scenario)
        if fail is not None:
            return Case("fail", scenario, int(fail))
        if second is not None:
            return Case("recovery-cut", scenario, int(cut), int(second))
        return Case("cut", scenario, int(cut))


@dataclass
class Result:
    case: Case
    problems: list[tuple[str, str]] = field(default_factory=list)
    lost: dict[str, list[str]] = field(default_factory=dict)
    log: list[str] = field(default_factory=list)
    next_run: str = ""
    steps: list[Step] = field(default_factory=list)
    commands: list[Step] = field(default_factory=list)
    recovery_steps: list[Step] = field(default_factory=list)
    reached: set[str] = field(default_factory=set)
    timings: dict[str, float] = field(default_factory=dict)
    failed_command: str = ""
    baseline: Any = None


class _Context:
    """What every case of a scenario shares, made in the parent before any child forks."""

    def __init__(self, scenario, fix) -> None:
        self.scenario = scenario
        self.fix = fix
        self.template = start_states.template(fix, scenario.start)
        start = start_states.Printer(self.template, fix.printer, fix.firmware, fix.manifest)
        self.baseline = properties.Baseline(start=properties.index_tree(self.template),
                                            start_operator=_start_operator(start))
        self.listed: Result | None = None


def _start_operator(printer) -> dict:
    import configparser

    data = properties.operator_data(printer)
    conf = printer.printer_data / "config/moonraker.conf"
    parser = configparser.ConfigParser(strict=False, interpolation=None)
    try:
        parser.read_string(conf.read_text(encoding="utf-8"))
        data["moonraker_sections"] = parser.sections()
    except (OSError, configparser.Error):
        data["moonraker_sections"] = []
    return data


def _fresh_root() -> Path:
    return Path(tempfile.mkdtemp(prefix="vo-crash-")) / "root"


_last_message = ""  # the whole message of the last operation that ended with an error, which may name its recovery


def _run_operation(function, printer, host) -> str:
    """Run an operation; what it ended with."""
    global _last_message
    run = scenario_module.Run(printer, host)
    try:
        function(run)
    except Exception as exc:  # noqa: BLE001 - an installer that stops with an error ended there
        message = getattr(exc, "message", None) or str(exc)
        _last_message = message
        return f"error: {type(exc).__name__}: {message.splitlines()[0][:300] if message else ''}"
    finally:
        if os.environ.get("VO_SAFETY_DEBUG"):
            # What the installer said, for a replay.
            sys.stderr.write(f"---- {function.__name__} said:\n{run.output.getvalue()}\n")
    return "finished"


def _cut_child(context: _Context, case: Case, root: Path, out: Path) -> None:
    """The first child: the operation until the cut, the power-loss rule, and an end with no cleanup."""
    printer = start_states.make_printer(context.fix, context.scenario.start, root)
    listed = context.listed.steps if context.listed else []

    def on_cut(recorder: CrashRecorder) -> None:
        drift = ""
        for index, (got, expected) in enumerate(zip(recorder.events, listed)):
            if got.kind != expected.kind or got.site != expected.site:
                drift = (f"the run took another path than the listed run: change {index} was {got.kind} "
                         f"{' -> '.join(recorder.printer_path(path) for path in got.paths)} at {got.site}, listed "
                         f"as {expected.describe()} at {expected.site}")
                break
        out.write_bytes(pickle.dumps({"lost": recorder.cut_lost, "drift": drift,
                                      "reached": _reached(recorder)}))
        os._exit(CUT_EXIT)

    recorder = CrashRecorder(root, cut_at=case.index, on_cut=on_cut)
    host = HostCommands(root, recorder=recorder)
    with recorder:
        _run_operation(context.scenario.run, printer, host)
    recorder.finish()
    os._exit(NOT_REACHED_EXIT)


def _fork(function, *args) -> int:
    pid = os.fork()
    if pid == 0:
        code = ERROR_EXIT
        try:
            _quiet()
            function(*args)
        except BaseException:  # noqa: BLE001
            traceback.print_exc()
        finally:
            os._exit(code)
    _, status = os.waitpid(pid, 0)
    return os.waitstatus_to_exitcode(status)


def _quiet() -> None:
    devnull = os.open(os.devnull, os.O_WRONLY)
    os.dup2(devnull, 1)
    if not os.environ.get("VO_SAFETY_DEBUG"):
        os.dup2(devnull, 2)
    os.close(devnull)


def run_case(context: _Context, case: Case, *, verbose: bool = False) -> Result:
    """One case, in this process (itself a child of the runner); the cut happens in a child of its own."""
    result = Result(case)
    scenario, fix = context.scenario, context.fix
    root = _fresh_root()
    started = time.monotonic()
    try:
        printer = None
        if case.kind in ("cut", "recovery-cut"):
            out = root.parent / "cut.pickle"
            code = _fork(_cut_child, context, case, root, out)
            if code != CUT_EXIT:
                result.problems.append(("harness", f"the operation never reached change {case.index} "
                                                   f"(the child ended with {code})"))
                return result
            cut = pickle.loads(out.read_bytes())
            result.lost, result.reached = cut["lost"], set(cut["reached"])
            if cut["drift"]:
                result.problems.append(("harness", cut["drift"]))
            printer = start_states.Printer(root, fix.printer, fix.firmware, fix.manifest)
        else:
            printer = start_states.make_printer(fix, scenario.start, root)
            recorder = CrashRecorder(root)
            if case.kind == "fail":
                host = FailingCommands(root, fail_at=case.index, recorder=recorder)
            else:
                host = HostCommands(root, recorder=recorder)
            with recorder:
                outcome = _run_operation(scenario.run, printer, host)
            result.log.append(f"{scenario.operation}: {outcome}")
            result.steps, result.commands = _steps(recorder), _commands(recorder)
            result.reached |= _reached(recorder)
            if case.kind == "fail":
                result.failed_command = getattr(host, "failed", None) or ""
                if not result.failed_command:
                    result.problems.append(("harness", f"the operation ran fewer than {case.index + 1} commands"))
                    return result
            elif outcome != "finished":
                result.problems.append(("harness", f"the uncut {scenario.operation} didn't finish: {outcome}"))
            if case.kind == "uncut":
                context.baseline.after_op = properties.index_tree(root)
                context.baseline.partitions = tuple(sorted({
                    step.paths[0].lstrip("/") for step in result.steps if step.kind == "write" and "offset=" in step.detail}))
        result.timings["operation"] = time.monotonic() - started
        _after_the_cut(context, case, printer, result, verbose=verbose)
    except BaseException as exc:  # noqa: BLE001
        if isinstance(exc, KeyboardInterrupt):
            raise
        result.problems.append(("harness", f"{type(exc).__name__}: {exc}\n{traceback.format_exc(limit=8)}"))
    finally:
        result.timings["total"] = time.monotonic() - started
        if not os.environ.get("VO_SAFETY_KEEP"):
            import shutil

            shutil.rmtree(root.parent, ignore_errors=True)
    return result


def _after_the_cut(context: _Context, case: Case, printer, result: Result, *, verbose: bool) -> None:
    """The second child's part: boot, load Klipper, run what comes next, check, and uninstall."""
    scenario = context.scenario
    baseline = context.baseline
    started = time.monotonic()
    report = boot_module.boot(printer, scenario, baseline)
    checked = properties.Checked(printer, scenario, baseline, report)
    properties.load_klipper(checked)
    result.timings["boot"] = time.monotonic() - started
    found = properties.check(checked)
    found += [(prop, text) for prop, text in report.problems if prop == "harness"]
    started = time.monotonic()
    second = case.second if case.kind == "recovery-cut" else None
    checked.next_run, recovery_recorder = _next_run(context, printer, result, second=second)
    result.timings["next"] = time.monotonic() - started
    if checked.next_run.outcome == "cut":
        # Deep: the recovery was cut too; boot again and run it once more to the end.
        report = boot_module.boot(printer, scenario, baseline)
        checked.boot = report
        found += [(prop, f"after the recovery's cut: {text}") for prop, text in properties.check(checked, {"S1.1", "S1.2", "S1.3"})]
        checked.next_run, _ = _next_run(context, printer, result, second=None)
    checked.stage = "next"
    if case.kind == "uncut":
        baseline.after_next_operator = properties.operator_data(printer)
    found += [(prop, text) for prop, text in properties.check(checked) if prop in ("S1.4", "S1.5", "harness")]
    started = time.monotonic()
    recorder = CrashRecorder(printer.root)
    with recorder:
        outcome = _run_operation(scenario_module.uninstall, printer, HostCommands(printer.root, recorder=recorder))
    result.reached |= _reached(recorder)
    checked.uninstall = properties.NextRun("finished" if outcome == "finished" else "failed", outcome)
    checked.stage = "uninstalled"
    if case.kind == "uncut":
        baseline.after_uninstall = properties.index_tree(printer.root)
    found += properties.check(checked, {"S1.6"})
    result.timings["uninstall"] = time.monotonic() - started
    result.log += report.log
    result.next_run = _describe_next(checked.next_run)
    result.problems += found
    result.recovery_steps = _steps(recovery_recorder) if recovery_recorder is not None else []
    if case.kind == "uncut":
        result.baseline = baseline


def _describe_next(run: properties.NextRun) -> str:
    text = f"{run.outcome}" + (f": {run.detail}" if run.detail else "")
    if run.recovery:
        text += f"; recovery {run.recovery}"
    return text


def _next_run(context: _Context, printer, result: Result, *, second: int | None):
    scenario = context.scenario
    if second is not None:
        out = printer.root.parent / "recovery-cut.pickle"

        def child():
            def on_cut(recorder):
                out.write_bytes(pickle.dumps({"lost": recorder.cut_lost, "reached": _reached(recorder)}))
                os._exit(CUT_EXIT)
            recorder = CrashRecorder(printer.root, cut_at=second, on_cut=on_cut)
            with recorder:
                _run_operation(scenario.next_run, printer, HostCommands(printer.root, recorder=recorder))
            recorder.finish()
            os._exit(NOT_REACHED_EXIT)

        code = _fork(child)
        if code == CUT_EXIT:
            cut = pickle.loads(out.read_bytes())
            result.reached |= set(cut["reached"])
            result.log.append(f"recovery cut before its change {second}; lost {_lost_summary(cut['lost'])}")
            return properties.NextRun("cut"), None
        result.problems.append(("harness", f"the recovery never reached change {second}"))
    recorder = CrashRecorder(printer.root)
    with recorder:
        outcome = _run_operation(scenario.next_run, printer, HostCommands(printer.root, recorder=recorder))
    result.reached |= _reached(recorder)
    if outcome == "finished":
        return properties.NextRun("finished"), recorder
    if not _is_refusal(outcome):
        return properties.NextRun("failed", outcome), recorder
    refused = properties.NextRun("refused", outcome)
    # S1.5: the refusal names a documented recovery, and that recovery finishes.
    named = scenario_module.named_recovery(_last_message)
    if named is None:
        refused.recovery = "it names no documented recovery (" + ", ".join(scenario_module.RECOVERIES) + ")"
        return refused, recorder
    recovery = _run_operation(named, printer, HostCommands(printer.root))
    refused.recovery = recovery
    if recovery == "finished":
        again = _run_operation(scenario.next_run, printer, HostCommands(printer.root))
        if again != "finished":
            refused.recovery = f"finished, then the {scenario.next_run.__name__} again: {again}"
    return refused, recorder


def _is_refusal(outcome: str) -> bool:
    """An InstallerError, which says what to do; anything else is a crash."""
    from installer.runtime import errors

    names = {name for name, value in vars(errors).items() if isinstance(value, type) and issubclass(value, Exception)}
    match = re.match(r"error: (\w+):", outcome)
    return bool(match and (match.group(1) in names or match.group(1).endswith("Error")
                           and match.group(1) not in ("OSError", "ValueError", "KeyError", "TypeError",
                                                      "AttributeError", "FileNotFoundError", "IndexError",
                                                      "RuntimeError", "AssertionError", "UnicodeDecodeError")))


def _lost_summary(lost: dict) -> str:
    parts = []
    for key, label in (("empty", "emptied"), ("undone", "undone"), ("reverted", "back to earlier data"),
                       ("partitions", "partitions with old bytes")):
        items = lost.get(key) or []
        if items:
            shown = ", ".join(items[:6]) + (f", and {len(items) - 6} more" if len(items) > 6 else "")
            parts.append(f"{len(items)} {label} ({shown})")
    return "; ".join(parts) or "nothing"


# ---- choosing cuts --------------------------------------------------------------------------------------------------


def pr_cuts(steps: list[Step]) -> list[int]:
    """Before the first and the last change from each distinct call stack, and after the last change."""
    first: dict[tuple, int] = {}
    last: dict[tuple, int] = {}
    for step in steps:
        key = (step.stack or (step.site,), step.kind)
        first.setdefault(key, step.seq)
        last[key] = step.seq
    return sorted(set(first.values()) | set(last.values()) | {len(steps)})


def pr_failures(commands: list[Step]) -> list[int]:
    first: dict[tuple, int] = {}
    last: dict[tuple, int] = {}
    for command in commands:
        key = (command.stack or (command.site,), command.paths[0].split(" ")[0])
        first.setdefault(key, command.seq)
        last[key] = command.seq
    return sorted(set(first.values()) | set(last.values()))


# ---- running cases in parallel --------------------------------------------------------------------------------------


def _parallel(context: _Context, cases: list[Case], jobs: int, progress=None) -> list[Result]:
    folder = Path(tempfile.mkdtemp(prefix="vo-crash-results-"))
    pending = list(enumerate(cases))
    running: dict[int, tuple[int, Case, float]] = {}
    results: dict[int, Result] = {}
    try:
        while pending or running:
            while pending and len(running) < jobs:
                number, case = pending.pop(0)
                out = folder / f"{number}.pickle"
                pid = os.fork()
                if pid == 0:
                    code = 0
                    try:
                        _quiet()
                        signal.signal(signal.SIGALRM, _timed_out)
                        signal.alarm(CASE_SECONDS)
                        result = run_case(context, case)
                        out.write_bytes(pickle.dumps(result))
                    except BaseException:  # noqa: BLE001
                        code = ERROR_EXIT
                    finally:
                        os._exit(code)
                running[pid] = (number, case, time.monotonic())
            pid, status = os.waitpid(-1, 0)
            if pid not in running:
                continue
            number, case, _ = running.pop(pid)
            out = folder / f"{number}.pickle"
            if out.exists():
                results[number] = pickle.loads(out.read_bytes())
            else:
                results[number] = Result(case, problems=[("harness", f"the case's process ended with "
                                                                    f"{os.waitstatus_to_exitcode(status)} and no result")])
            if progress:
                progress(len(results), len(cases))
    finally:
        for pid in running:
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass
        import shutil

        shutil.rmtree(folder, ignore_errors=True)
    return [results[number] for number in range(len(cases))]


def _timed_out(signum, frame):
    raise TimeoutError(f"the case took longer than {CASE_SECONDS} s")


# ---- the check ------------------------------------------------------------------------------------------------------


def load_known() -> list[dict]:
    import yaml

    data = yaml.safe_load(KNOWN_FILE.read_text(encoding="utf-8")) or {}
    return list(data.get("known") or [])


def _prepare(scenario, fixtures: dict) -> _Context:
    key = (scenario.printer, scenario.firmware_version)
    if key not in fixtures:
        fixtures[key] = start_states.fixture(scenario.printer, scenario.firmware_version)
        fixtures[key].active().__enter__()  # held for the whole check; children inherit it
    return _Context(scenario, fixtures[key])


def _warm(context: _Context, listed: Result) -> None:
    """Import and compile in the parent what every child would, so children start warm: Klipper's modules and the
    macros' templates, loaded from an installed printer."""
    import shutil

    root = _fresh_root()
    try:
        printer = start_states.make_printer(context.fix, context.scenario.start, root)
        host = HostCommands(root)
        pid = os.fork()
        if pid == 0:
            try:
                _quiet()
                _run_operation(context.scenario.run, printer, host)
            finally:
                os._exit(0)
        os.waitpid(pid, 0)
        from installer.tests.gcode_flow import printer as flow, qidi

        try:
            flow.FlowPrinter(printer.printer, box=qidi.BoxSetup(), printer_data=printer.printer_data,
                             klipper_root=printer.root / start_states.KLIPPER, firmware=printer.firmware)
        except BaseException:  # noqa: BLE001 - only warming
            pass
    finally:
        shutil.rmtree(root.parent, ignore_errors=True)


def run(options: Options = Options(), *, out=sys.stdout, scenario_ids: list[str] | None = None) -> Report:
    sys.dont_write_bytecode = True
    deep, printer = options.deep, options.printer
    jobs = options.jobs or os.cpu_count() or 4
    report = Report()
    sentences = properties.sentences()
    known = load_known()
    fixtures: dict = {}
    for scenario in scenario_module.scenarios():
        if printer and scenario.printer != printer:
            continue
        if scenario_ids and scenario.id not in scenario_ids:
            continue
        report.scenarios.append(scenario.id)
        started = time.monotonic()
        context = _prepare(scenario, fixtures)
        listed = _parallel(context, [Case("uncut", scenario.id)], 1)[0]
        context.listed = listed
        if listed.baseline is not None:
            context.baseline = listed.baseline
        report.reached |= listed.reached
        if any(prop == "harness" for prop, _ in listed.problems) or listed.baseline is None:
            _record_results(report, context, [listed], sentences, known)
            report.failures.append(f"{scenario.id}: the uncut run failed, so no cut was run")
            continue
        _warm(context, listed)
        steps, commands = listed.steps, listed.commands
        cuts = list(range(len(steps) + 1)) if deep else pr_cuts(steps)
        failures = list(range(len(commands))) if deep else pr_failures(commands)
        cases = [Case("cut", scenario.id, k) for k in cuts] + [Case("fail", scenario.id, i) for i in failures]
        listing = time.monotonic() - started
        out.write(f"{scenario.id}: {len(steps)} changes and {len(commands)} commands; {len(cuts)} cuts and "
                  f"{len(failures)} command failures {'(deep)' if deep else 'at PR depth'} on {jobs} cores\n")
        out.flush()
        started = time.monotonic()
        results = _parallel(context, cases, jobs)
        if deep:
            results += _recovery_cuts(context, results, jobs, out)
        elapsed = time.monotonic() - started
        for result in results:
            report.reached |= result.reached
        _record_results(report, context, [listed, *results], sentences, known, stale=lambda entry: True)
        per_case = sum(result.timings.get("total", 0.0) for result in results) / max(1, len(results))
        parts = {name: sum(result.timings.get(name, 0.0) for result in results) / max(1, len(results))
                 for name in ("operation", "boot", "next", "uninstall")}
        report.lines.append(
            f"{scenario.id}: N={len(steps)} changes, {len(commands)} commands; {len(results)} cases "
            f"({len(cuts)} cuts, {len(failures)} command failures) in {elapsed:.0f} s on {jobs} cores after "
            f"{listing:.1f} s listing; {per_case:.2f} s per case (operation to cut {parts['operation']:.2f}, boot "
            f"and Klipper load {parts['boot']:.2f}, next run {parts['next']:.2f}, uninstall {parts['uninstall']:.2f})")
    _write_reached(report)
    return report


def _recovery_cuts(context: _Context, results: list[Result], jobs: int, out) -> list[Result]:
    """Deep: cut the recoveries the first cuts led to. Each distinct recovery is cut at PR depth, before the first and
    last change from each of its call stacks, and a change from a call stack an earlier recovery was already cut at is
    skipped: the recoveries are the same next install from different states, and cutting each at every stack took
    hours for one scenario."""
    seen: dict[tuple, Case] = {}
    steps_of: dict[tuple, list[Step]] = {}
    for result in results:
        if result.case.kind != "cut" or not result.recovery_steps:
            continue
        signature = tuple((step.kind, step.stack or (step.site,)) for step in result.recovery_steps)
        if signature not in seen:
            seen[signature] = result.case
            steps_of[signature] = result.recovery_steps
    cut_keys: set[tuple] = set()
    cases = []
    for signature, case in seen.items():
        steps = steps_of[signature]
        for second in pr_cuts(steps)[:-1]:
            key = (steps[second].kind, steps[second].stack or (steps[second].site,))
            if key in cut_keys:
                continue
            cut_keys.add(key)
            cases.append(Case("recovery-cut", case.scenario_id, case.index, second))
    out.write(f"{context.scenario.id}: {len(seen)} distinct recoveries, {len(cases)} recovery cuts\n")
    return _parallel(context, cases, jobs)


def _write_reached(report: Report) -> None:
    BUILD.mkdir(parents=True, exist_ok=True)
    REACHED_FILE.write_text(json.dumps({"scenarios": sorted(report.scenarios), "sites": sorted(report.reached)},
                                       indent=0) + "\n", encoding="utf-8")


def _record_results(report: Report, context: _Context, results: list[Result], sentences, known, *,
                    stale=lambda entry: False) -> None:
    """Group the failures, and warn on those known.yaml lists. `stale(entry)` says whether these results are every case
    an entry's counterexample could show in, so an entry none of them matched no longer happens."""
    scenario = context.scenario
    known_here = [entry for entry in known if str(entry.get("id", "")).startswith(f"crash/{scenario.id}/")]
    matched: dict[int, list[str]] = {}
    groups: dict[tuple, list[tuple[Result, list[str]]]] = {}
    for result in results:
        by_property: dict[str, list[str]] = {}
        for prop, text in result.problems:
            by_property.setdefault(prop, []).append(text)
        for prop, texts in by_property.items():
            unknown = []
            for text in texts:
                entry = next((index for index, entry in enumerate(known_here) if entry.get("property") == prop
                              and entry.get("found") and re.search(entry["found"], text.splitlines()[0])), None)
                if entry is None:
                    unknown.append(text)
                else:
                    matched.setdefault(entry, []).append(result.case.id)
            if unknown:
                groups.setdefault((prop, _normalise(unknown[0])), []).append((result, unknown))
    for index, entry in enumerate(known_here):
        cases = sorted(set(matched.get(index, ())), key=lambda case_id: [int(n) for n in re.findall(r"\d+", case_id)])
        if cases:
            shown = ", ".join(cases[:5]) + (f", and {len(cases) - 5} more" if len(cases) > 5 else "")
            report.warnings.append(f"known counterexample {entry.get('id')} ({entry.get('property')}, issue "
                                   f"{entry.get('issue')}): {entry.get('summary', '').strip()} Seen at {shown}.")
        elif stale(entry):
            report.failures.append(
                f"{entry.get('id')}: listed in openspec/contracts/safety/known.yaml for {entry.get('property')} "
                f"({entry.get('found')!r}), which no longer happens. Remove its entry with the fix.")
    for (prop, _), members in groups.items():
        result, texts = members[0]
        report.failures.append(format_failure(context, result, prop, texts, sentences,
                                              others=[member.case.id for member, _ in members[1:]]))


def _normalise(text: str) -> str:
    # Temporary names (fs_atomic's, the guarded patches' uuids) and numbers differ from cut to cut.
    return re.sub(r"\.vo-[0-9a-f]{32}\.tmp|\.[a-z0-9_]{8}\b|\d+", "#", text.splitlines()[0])[:200]


def format_failure(context: _Context, result: Result, prop: str, texts: list[str], sentences,
                   others: list[str] = ()) -> str:
    scenario = context.scenario
    listed = context.listed
    sentence = sentences.get(prop, "Harness: the check itself must run" if prop == "harness" else prop)
    lines = [f"{prop} {sentence}",
             f"  operation: {scenario.operation}; printer: {scenario.printer}; firmware: "
             f"{scenario.firmware_version}; start state: {scenario.start}"]
    case = result.case
    steps = listed.steps if listed else []
    if case.kind in ("cut", "recovery-cut"):
        if case.index < len(steps):
            step = steps[case.index]
            lines.append(f"  cut point: change {case.index} of {len(steps)}, before {step.describe()}")
            lines += [f"    at {frame}" for frame in (step.stack[:4] or (step.site,))]
        else:
            lines.append(f"  cut point: change {case.index} of {len(steps)}, after the last change")
        if case.kind == "recovery-cut":
            lines.append(f"  and the recovery cut before its change {case.second}")
        lines.append(f"  lost: {_lost_summary(result.lost)}")
    elif case.kind == "fail":
        command = listed.commands[case.index] if listed and case.index < len(listed.commands) else None
        lines.append(f"  failed command: {case.index} of {len(listed.commands) if listed else '?'}, "
                     f"{result.failed_command or (command.paths[0] if command else '?')}")
        if command:
            lines += [f"    at {frame}" for frame in (command.stack[:4] or (command.site,))]
    else:
        lines.append("  cut point: none (the run without a cut)")
    boot_lines = [line for line in result.log if not line.startswith(("S1.", "harness"))]
    lines.append("  boot: " + ("; ".join(boot_lines[:12]) or "nothing ran"))
    lines.append(f"  next run: {result.next_run or 'not reached'}")
    for text in texts[:8]:
        first, *rest = text.splitlines()
        lines.append(f"  found: {first}")
        lines += [f"    {line}" for line in rest[:12]]
    if len(texts) > 8:
        lines.append(f"  found: and {len(texts) - 8} more")
    lines.append(f"  replay: python3 scripts/check_safety.py --replay {case.id}")
    if others:
        shown = ", ".join(others[:15]) + (f", and {len(others) - 15} more" if len(others) > 15 else "")
        lines.append(f"  same at: {shown}")
    lines.append(f"  {FIX_LINE}")
    return "\n".join(lines)


def replay(case_id: str, *, out=sys.stdout) -> Report:
    """Run one case alone, and show it in full."""
    sys.dont_write_bytecode = True
    case = Case.parse(case_id)
    scenario = scenario_module.by_id(case.scenario_id)
    context = _prepare(scenario, {})
    listed = _parallel(context, [Case("uncut", scenario.id)], 1)[0]
    context.listed = listed
    if listed.baseline is not None:
        context.baseline = listed.baseline
    report = Report(scenarios=[scenario.id])
    if case.kind == "uncut":
        result = listed
    else:
        result = _parallel(context, [case], 1)[0]
    steps = listed.steps
    if case.kind in ("cut", "recovery-cut"):
        out.write(f"{case.id}: the changes around the cut\n")
        for step in steps[max(0, case.index - 4):case.index + 2]:
            marker = ">>" if step.seq == case.index else "  "
            out.write(f"{marker} {step.seq}: {step.describe()} at {step.site}\n")
        out.write(f"lost: {_lost_summary(result.lost)}\n")
    out.write("boot and next run:\n" + "".join(f"  {line}\n" for line in result.log))
    out.write(f"next run: {result.next_run}\n")
    _record_results(report, context, [result], properties.sentences(), load_known(),
                    stale=lambda entry: entry.get("id") == case_id)
    if not result.problems:
        report.lines.append(f"{case.id}: every property holds")
    return report
