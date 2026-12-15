## 1. Firmware

- [x] 1.1 Bound the four CS1237 waits in both THR manifests at 150 ms, shutting down with `CS1237 timeout`, and add the string to the data dictionary.
- [x] 1.2 Mask interrupts around the `02.02.01.08` load-cell trigger's `trsync_do_trigger` call.
- [x] 1.3 Version the builds `-valve-oil.2` and list the `-valve-oil.1` builds as superseded.
- [x] 1.4 Emulation checks: the CS1237 commands and each wait match stock while the load cell answers, a load cell that never answers shuts the THR down with `CS1237 timeout` at the limit, and the trigger runs masked with the same result.

## 2. Installer

- [x] 2.1 Update a THR on an earlier build to the new one, and restore QIDI's image from either build, with tests.

## 3. Release

- [x] 3.1 `firmware/README.md`, `firmware/FLASHING.md`, `firmware/CHANGELOG.md`, and `docs/firmware.md`.
- [x] 3.2 `CHANGELOG.md` entry under the unreleased package version.
- [x] 3.3 Sync the spec, archive the change, and run `scripts/check_changed.py`.
