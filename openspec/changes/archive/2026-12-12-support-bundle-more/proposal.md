## Why

Each of these would have saved a round of questions on a recent issue.

- #680: the THR restore's failure was in `snapshot.stderr`, which the reporter had to read out over SSH.
- #653 and the "I changed printer.cfg" box on the bug report form: the bundle had no config, so an operator's own changes and other mods showed only when their errors reached the logs.
- #594: an out-of-memory kill showed only because the reporter looked for it. The bundle kept only the kernel's USB messages, so a serial port losing bytes or a storage error was missing too.
- #380: the file had been sliced with the wrong filament. The form asks for the slicer settings, and reporters often leave them out.
- A full disk or a service that keeps restarting shows in the logs only by its effects.

## What Changes

The support bundle adds:

- `board-firmware/<run>/`: what each board firmware tool (THR, mainboard, Box) printed and reported in its three newest runs. Board images are left out.
- `config/`: the `.cfg` files in the config folder and in `vo-macros/` and `klipper-macros-qd/`. Klipper's SAVE_CONFIG backups, other files such as `moonraker.conf`, and links are left out.
- `logs/kernel-warnings.log`: the kernel's warnings and errors since the printer started, and its messages about memory and serial ports at any level.
- `last-print/`: the last print's record in Moonraker's history and its slicer settings. That's a `.gcode.3mf`'s project settings and slice info, or a G-code file's first 64 KB and the config block the slicer writes at its end.
- `system.txt`: uptime, load, free space on `/`, the printer's data, and `/tmp`, and the state and restart count of Klipper, Moonraker, nginx, QIDI's touchscreen app, and Valve Oil's services.

## What's left out

- `moonraker.conf` and other config that isn't Klipper's, which can hold other services' addresses and keys.
- The whole print file. A G-code file can be hundreds of MB, and its start and config block carry the slicer settings.
- The systemd journal. Reading it may need a group the service doesn't have, and the service states and restart counts cover what reports have needed.

## Capabilities

### Modified Capabilities

- `install-and-update`: the support bundle holds more.

## Impact

- `rust/vo-services/src/status/support_extras.rs` (new) and `support.rs`. The QIDI agent's `.gcode.3mf` reader is shared.
- `docs/troubleshooting.md`: what the bundle holds.
