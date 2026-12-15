"""What every part of the safety check takes and returns (scripts/check_safety.py)."""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Options:
    deep: bool = False
    printer: str | None = None
    jobs: int | None = None
    # Fail on unreached call sites even while openspec/contracts/safety/unreached.yaml keeps the gate off.
    gate: bool = False
    # (k, n): run only the k-th of n even shares of the crash scenarios and of the ordering flows, from 1 (deep runs
    # split across jobs). The parts that don't split run in the first.
    shard: tuple[int, int] | None = None


@dataclass
class Report:
    """`lines` say what ran, `warnings` don't fail the check, and each of `failures` is printed as it is and fails it.
    `reached` is the installer lines the crash runs reached (`file:line`), for the unreached scan."""

    failures: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    lines: list[str] = field(default_factory=list)
    reached: set[str] = field(default_factory=set)
    scenarios: list[str] = field(default_factory=list)

    def add(self, other: "Report") -> None:
        self.failures += other.failures
        self.warnings += other.warnings
        self.lines += other.lines
        self.reached |= other.reached
        self.scenarios += [name for name in other.scenarios if name not in self.scenarios]
