## Why

Issue #662 asks for the QIDI Box slots a print doesn't use to stay usable while it prints. Today every Box slot action is locked during a print. Filament inserted into an unused slot mid-print stays at the inlet, because QIDI's inlet callback sends `RELOAD_ALL RFID=1 FIRST=<n>` with `M400` through Klipper's G-code queue and `RELOAD_ALL` returns at once while printing. Several spools inserted between prints load one after another, each with a full run to the hub inside the G-code command, which is slow. QIDI's eject is a Box flow that holds the G-code queue, so it can't run beside a print.

## What Changes

- Filament inserted into a Box slot grabs at once, 50 mm in with QIDI's grab profile, during a print and between prints, on Valve Oil's own motion queues, so neither the G-code queue nor the toolhead waits. Between prints every inserted slot grabs together. While printing one slot motor moves at a time, since the Box's supply and CPU with several are unmeasured and a Box reset fails the print. QIDI's inlet callback still does its own bookkeeping, and no longer sends `RELOAD_ALL` or `M400`.
- A paused print keeps QIDI's own insert handling, since a resume after a runout relies on it.
- Between prints, with QIDI's tag read on insertion (`auto_read_rfid`) on and the hub clear, each slot grabbed then runs to the hub and parks, one at a time in slot order, reading its tag as QIDI's `RELOAD_ALL` does. A slot grabbed during a print, or with filament at the hub, stays grabbed with its tag unread.
- `VO_BOX_SLOT_EJECT SLOT=<n>` ejects, while a print prints, a slot with filament at its inlet that the print doesn't use and can't switch to. It backs the filament out in 100 mm moves until the inlet sensor clears and 50 mm further, without holding the print, and stops at QIDI's 3000 mm with the slot saved as failed.
- `vo_box_spare_slots` publishes `print_slots` (the slots the print uses or may switch to), `moving`, and `queued`.
- QIDI's own slot motions wait for Valve Oil's slot moves to end, since every slot motor stops on the shared hub and toolhead endstops.
- Valve Oil UI and the VO screen offer Edit and Eject, while printing, for a slot that has filament, isn't in `print_slots`, isn't loaded, and isn't at the hub. A paused print and the time between prints keep today's actions.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `qidi-box-filament`: inserts grab at once, and a slot the print doesn't use ejects while it prints.
- `valve-oil-ui`: the Box card's slot actions while printing.
- `valve-oil-screen`: the Box tab's slot actions while printing.

## What this leaves out

- Tag reads during a print. A read turns the spool a long way toward the hub, which holds the printing filament, and QIDI's read refuses with filament at the hub.
- Loads to the hub or toolhead during a print. The hub sensor is shared, and the printing filament holds it.
- Ejecting while paused or between prints with Valve Oil's eject. QIDI's eject already runs then, from the same buttons.
- The Fluidd fork's Box card. Fluidd is to be dropped in favor of Valve Oil UI.

## Impact

- `installer/klipper/extras/box_spare_slots.py` and `installer/klipper/macros/box_spare_slots.cfg`, installed as `vo_box_spare_slots` by `installer/package.yaml`.
- `installer/klipper/extras/box_spool_roll.py` shares its slot motor handling, leaves a slot this module holds alone, and waits while this module moves a slot motor. `box_slot_jog.py` and `motors_off.py` wait while a slot moves.
- `installer/tests/klipper/test_box_spare_slots.py`, `installer/tests/gcode_flow/test_box_spare_slots.py`, and the QIDI stand-ins in `installer/tests/gcode_flow/qidi.py` and `hardware.py`.
- `ui/src/state/box-model.ts`, `ui/src/components/box/`, and their tests.
- `rust/crates/vo-screen/src/data/box_model.rs`, `src/screens/qbox/`, and a fixture.
- `docs/qidi-box.md`, `docs/settings.md`, `docs/valve-oil-ui.md`, `CHANGELOG.md`.
