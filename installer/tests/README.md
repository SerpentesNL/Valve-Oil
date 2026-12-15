# Installer tests

`python3 scripts/run_installer_core_tests.py` runs `scripts/check_gcode_paths.py`, checks that a test names each Klipper module in `installer/klipper/extras/`, then runs each test module in its own worker process, so a module's tests can't depend on another module having run. It runs under a Python with `requirements.txt`, setting up `build/test-venv` on first use. Modules start slowest first by their times last run (`build/test-durations.json`), and one that took 10 s or more runs a test per worker unless its tests share setup (`setUpModule`, or a `setUpClass` such as a listener on a fixed port).

## Layout

- `klipper/`: Valve Oil's Klipper modules and macros. Load a module with `klipper_fakes.load_extra` and reuse its `CommandError` and `Reactor`.
- `gcode_flow/`: slicer G-code run end to end. Each slicer pack's G-code runs through Klipper's own G-code and macro modules on a real install's config, on every printer, and the test checks what the printer did: where it purged, cuts, pauses, the state after. QIDI's compiled modules are stand-ins in `gcode_flow/qidi.py`, built only from recorded evidence (runtime, harness, or config) carried in each stand-in's docstring; a vendor command or branch that isn't recorded fails with "has no stand-in" until it's traced with `scripts/box_trace/`. See `openspec/observations/README.md` for how stand-ins replace observations.
- `firmware/`: board and QIDI firmware; the flows share `firmware/harness.py`.
- `host/`: services, screens, and host files.
- `interface/`: Valve Oil's services run as processes against a temporary printer, a fake Moonraker, and fake root commands, and check the vo-services program from outside ([`rust/README.md`](../../rust/README.md)). The `rust` check runs them against a host build.
- `lifecycle/`: install, update, uninstall, and USB.
- `safety/`: the safety checks `scripts/check_safety.py` runs, the crash-point check and the ordering check (`ordering/`). The properties they hold the code to are in [`openspec/contracts/safety/`](../../openspec/contracts/safety/README.md).

## What a test is for

- Durable behavior, safety boundaries, and release contracts, not implementation detail: not private helpers, call order, constants, exact status wording, standard-library behavior, or synthetic examples unless they enforce a security boundary.
- A change to what the printer does during a print (slicer packs, macros, Valve Oil's Klipper modules) gets a `gcode_flow/` scenario. Each test says why it's needed: the incident or risk it guards.
- Each module in `installer/klipper/extras/` has a test of what it must and must not do on the printer.
- Extend existing lifecycle, contract, matrix, or smoke coverage before adding a module; prefer end-to-end scenarios and parameterized firmware and source matrices. A new module needs a distinct boundary: an operator-visible behavior or safety invariant nothing else covers. Remove or merge tests a behavior change supersedes.
- Static invariants belong in `openspec/contracts/` or a standalone checker in `scripts/`; run checkers directly rather than wrapping them in tests.
- No test sleeps for real; tests move a fake clock.

## Adding to the safety checks

Run a case alone with `python3 scripts/check_safety.py --replay <id>`, and run one printer with `--printer`. A failing safety check is fixed in the code, never by weakening a property or adding an exception or a known counterexample ([`openspec/contracts/safety/README.md`](../../openspec/contracts/safety/README.md)).

- **A lifecycle operation.** Write its function in `safety/scenarios.py` and add it to `OPERATIONS` with the run the operator makes next. The module's docstring covers refusals and the operator's answers. Every printer and start state then runs it, and an installer call site it reaches comes out of `openspec/contracts/safety/unreached.yaml`.
- **A start state for the installer.** Write its builder in `safety/start_states.py`, starting from `build_stock`, and add it to `START_STATES` and `openspec/contracts/safety/start-states.yaml`. The two must agree.
- **A flow or flow start state for the ordering check.** Add it to `safety/ordering/flows.py`. A step that reaches QIDI code with no stand-in is reported as a gap and isn't judged.
- **A stand-in.** A command the installer runs as root goes in `host/commands.py`, doing inside the fake root what the command does on the printer. QIDI's Klipper code goes in `gcode_flow/qidi.py`, built from recorded evidence named in its docstring.
- **A regression.** A shipped bug goes back as a patch that takes its fix out, under `safety/regressions/rank1/` for the crash-point check or `rank2/` for the ordering check. The patch's header names the property it breaks and the run that shows it (`safety/crash_regressions.py` and `safety/ordering/regressions.py` describe the header). The patch must break its property, and a rank-1 regression must also hold without its patch. A regression the stand-ins can't express goes in `NOT_EXPRESSIBLE` and the contract README's "Not covered" list, with why.
