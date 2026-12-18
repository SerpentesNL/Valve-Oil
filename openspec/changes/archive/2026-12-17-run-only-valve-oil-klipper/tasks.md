## 1. Launcher and Klipper

- [x] 1.1 Make the launcher start Valve Oil's Klipper at every start, record the start, its unacknowledged starts, and any mismatch, and drop the choice, the installer hold, and the firmware update hold.
- [x] 1.2 Make `vo_klipper` report the running Klipper and the recorded mismatch, raise the printer warning for it, and drop `VO_KLIPPER USE=`.

## 2. Installer

- [x] 2.1 Refuse an install or update, before it changes anything, where Valve Oil's Klipper can't be installed, and keep the modules report and issue link.
- [x] 2.2 Drop an earlier release's Klipper choice file at install and update, saying so when it chose QIDI's Klipper, and drop the installer hold.
- [x] 2.3 Count a Klipper shut down, or failing to start through the launcher, as halted for the repair, and restart it inside the host transaction after Valve Oil's Klipper is installed, with a firmware restart for a shut-down board.
- [x] 2.4 Keep the hourly reconcile's report where Valve Oil's Klipper can't be installed, leaving the installed tree.

## 3. Status service and Valve Oil UI

- [x] 3.1 Drop the status service's Klipper switch, choice, and launcher check, and report the running version and recorded mismatch from the start record.
- [x] 3.2 Remove Settings → Klipper and its translations from Valve Oil UI and its dev server.

## 4. Checks, docs, and release

- [x] 4.1 Update the launcher, installer, extra, status service, lifecycle, and safety tests and the safety contracts.
- [x] 4.2 Update the Klipper, settings, install, fixes, and under-the-hood docs.
- [x] 4.3 Add the CHANGELOG.md lines and bump the version.
- [x] 4.4 Sync the specs and archive the change.
