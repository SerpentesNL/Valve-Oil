## 1. Bundle

- [x] 1.1 The board firmware tools' three newest runs, their output and reports without board images.
- [x] 1.2 The Klipper config files, without SAVE_CONFIG backups, other files, or links.
- [x] 1.3 The kernel's warnings and errors, and its memory and serial port messages.
- [x] 1.4 The last print's history record, and its slicer settings from a `.gcode.3mf` or a G-code file, only from inside the G-code folder.
- [x] 1.5 Uptime, load, free disk space, and the services' states and restarts.
- [x] 1.6 Tests: each part in a bundle, what's left out, a `.gcode.3mf` and a G-code last print, and a history file name outside the G-code folder.

## 2. Release

- [x] 2.1 `docs/troubleshooting.md` lists what the bundle holds.
- [x] 2.2 A `CHANGELOG.md` line.
- [x] 2.3 Sync the spec, archive the change, and run `scripts/check_changed.py`.
