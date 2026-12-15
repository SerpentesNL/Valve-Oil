# Safety

What must never happen, in the maintainer's order:

1. A printer that can't start or can't be recovered.
2. A print that Valve Oil fails.

Everything else, the UI included, ranks below both. When the safe choice for one property breaks another, the higher rank wins, and `properties.yaml` records the exception and why.

`scripts/check_safety.py` holds the code to these properties. It runs as the `safety` check in `scripts/check_changed.py`, and its deep run gates each release. When it fails, fix the code. Never weaken a property, or add an exception or a known counterexample, to make it pass. Bring the counterexample to the maintainer instead.

## Files

- `properties.yaml`: each property with its id, rank, and plain sentence, and the exceptions with their reasons.
- `start-states.yaml`: the lifecycle operations, and the states operators reach that every operation and flow starts from, each with the builder that makes it.
- `unreached.yaml`: installer call sites that can change the printer and that no scenario reaches, each with the reason.
- `known.yaml`: counterexamples whose fixes are still landing, each with its replay id and issue. The check warns on each and fails once one stops happening, so the entry goes with its fix.

The code owner reviews every change to these files.

## What the checks do

- **Crash points.** Each lifecycle operation runs on each printer from each start state. Power is cut before each change it makes, everything not yet flushed to storage is lost, and the fake printer boots and runs the next run. Then the rank-1 properties are checked. Each operation also runs once with each command it starts failing.
- **Orderings.** Each print, Box, and calibration flow runs on each printer from each start state, with Klipper's background timers running. At each point where something could arrive on the printer, one event is injected and the rank-2 properties are checked. The event can be a timer or handler the printer registered, an operator command, a sensor, or a failure.
- **Regressions.** Bugs that shipped are put back one at a time from `installer/tests/safety/regressions/`, and each must fail its property.
- **Coverage.** An installer call site no scenario reaches fails unless `unreached.yaml` lists it. A command with no stand-in fails. A Klipper background actor without a `# vo-actor:` line fails `scripts/check_actors.py`.

A pass holds only as far as the stand-ins match QIDI's code and the printer's hardware. Each property names the stand-ins it rests on. A pass never means safe on hardware.

## Replaying a failure

Each failure prints a replay id. `python3 scripts/check_safety.py --replay <id>` runs that case alone.

## Not covered

- Host stalls and timing, such as a slow main loop, a late MCU reply, or a full Box move queue.
- QIDI behavior the stand-ins get wrong. The real-module harness that checks them needs QIDI's binaries and stays off CI.
- QIDI's Klipper. The checks run Valve Oil's Klipper, the default.
- The Rust services' own file writes, which are atomic and flushed and are reviewed in each change.
