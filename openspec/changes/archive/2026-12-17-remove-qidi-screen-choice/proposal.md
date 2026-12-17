## Why

Issue #770. A new install puts the VO screen on the touchscreen, but QIDI's touchscreen app is still a choice. The
installer asks **Use the VO screen?**, `--keep-stock-screen` keeps QIDI's app, and VO UI's **Settings → Touchscreen**
and the VO screen's **Settings → Screen** switch between the two. Keeping QIDI's app a choice means supporting the
printer from two touchscreen apps. When the VO screen keeps stopping, QIDI's app takes the touchscreen until the next
boot, so the second app is still needed for that, and on a touchscreen the VO screen can't draw on, QIDI's app stays.

## What Changes

- While Valve Oil is installed, QIDI's app never runs on the touchscreen. Going back to it means uninstalling Valve Oil,
  which gives the touchscreen back to QIDI's app as it does now.
- The **Use the VO screen?** question, `--use-vo-screen` and `--keep-stock-screen`, and the switch in VO UI and on the
  VO screen are removed.
- An install or update moves a printer that chose QIDI's app to the VO screen, and says so.
- When the VO screen keeps stopping, or can't draw on the panel, a fallback screen takes the touchscreen in place of
  QIDI's app. It says the VO screen stopped, shows its last error, and says to open Valve Oil UI at the printer's address
  or restart the printer. VO UI still shows the failure and still offers **Try again**.
- An install or update refuses, before it changes anything, a printer whose touchscreen the VO screen can't draw on.

## Capabilities

### Modified Capabilities

- `valve-oil-screen`: one touchscreen app while Valve Oil is installed, the fallback screen in place of QIDI's app, and
  no touchscreen switch among the status service's actions.
- `install-and-update`: the panel refusal, and the USB installer returning the touchscreen to the VO screen.
- `host-optimizations`: the touchscreen app restarted after Moonraker is the VO screen.
- `installer-core`: the touchscreen app that shows after a boot.
- `fluidd`: Fluidd starting QIDI's app while Valve Oil is installed.

## Impact

The installer's touchscreen code, the start check and the fallback unit it runs, the install questions and flags, the
status service's `screen` block and `POST api/screen`, the VO screen's Settings → Screen, VO UI's Settings →
Touchscreen, the safety property for the screen's start, and the VO screen docs.

Left out:

- The patches to QIDI's app stay. QIDI's app is still on the printer, runs during an install before the VO screen is in
  place, and runs again after an uninstall.
- The fallback screen is in English only. It reads nothing from Moonraker, so it can't know the language chosen.
