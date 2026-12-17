## Why

Issue #769. Valve Oil installs its own Klipper beside QIDI's, but QIDI's Klipper is still a choice in Settings → Klipper, with `VO_KLIPPER USE=QIDI`, and in `~/printer_data/.vo_klipper.json`. The launcher also starts QIDI's Klipper whenever Valve Oil's can't run. Every Klipper change, fix, and bug report has to hold for two Klipper trees.

## What Changes

- Klipper always runs Valve Oil's Klipper on a printer with Valve Oil installed. The Klipper setting in Valve Oil UI, `VO_KLIPPER USE=`, the status service's switch, and the choice file go away. An install or update drops a choice an earlier release saved and says so when it chose QIDI's Klipper.
- The launcher never starts QIDI's Klipper. When Valve Oil's Klipper no longer matches what was installed (its files, the firmware, or QIDI's compiled modules changed), it still starts, and a printer warning says to install again. It keeps no installer hold and no QIDI firmware update hold.
- An install over an existing installation repairs a Klipper that isn't ready, halted on an error, shut down, or failing to start, by installing Valve Oil's Klipper with its files and host changes before it restarts Klipper. A Klipper that still isn't ready puts everything back, as before.
- An install or update refuses, changing nothing, where it can't install Valve Oil's Klipper. That covers firmware without a checked module list, QIDI modules that differ from that list, a `klipper.service` the launcher wasn't made for, and a `~/vo-klipper` that isn't Valve Oil's.
- During Valve Oil's QIDI firmware update, the install step runs on Valve Oil's Klipper from the earlier firmware and installs the new one.
- Uninstall still gives the printer back QIDI's Klipper.

## Capabilities

### Modified Capabilities

- `klipper`: Valve Oil's Klipper is the only Klipper an installed printer runs, and installs refuse where it can't be installed.
- `installer-core`: the halted Klipper repair covers a Klipper that is shut down or failing to start, and installs Valve Oil's Klipper before the restart.
- `valve-oil-ui`: no Settings → Klipper.
- `install-and-update`: an automatic update's once-more install also repairs Valve Oil's Klipper failing to start.

## Impact

The launcher, the installer's Klipper tree, halted repair, and preflight, the QIDI firmware update's install step, the `vo_klipper` Klipper extra and printer warnings, the status service's Klipper status, Valve Oil UI's settings, the docs, and the safety checks.

Left out. Valve Oil's modules and patches still installed into QIDI's `~/klipper`, and the code in Valve Oil's Klipper modules that handles QIDI's Klipper, stay for now. A printer installed by an earlier release keeps QIDI's Klipper until an update can install Valve Oil's, and uninstall puts QIDI's Klipper back. Removing them is a change of its own once no supported path runs QIDI's Klipper with Valve Oil's files.
