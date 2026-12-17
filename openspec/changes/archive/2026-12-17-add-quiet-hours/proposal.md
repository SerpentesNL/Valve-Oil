## Why

Issue #782. An operator running multi-day prints on a Q2 finds the printer too loud at night. They lower the speed and fans by hand before bed and raise them again in the morning, and the print's own fan and acceleration commands undo the fan and acceleration changes within minutes.

## What Changes

- Quiet hours, off by default, run every night between a start and an end hour on the printer's clock.
- During them, a running print moves at a share of its speed and acceleration, from 50% to 100%. Moves along Z or E alone keep their speed, and M220 stays the operator's.
- During them, the exhaust fan runs no faster than a limit, the lights stay off except during a print with timelapse on, and the beeper stays silent.
- Each is put back when they end, unless something changed it meanwhile.
- Valve Oil UI and the VO screen set them in Settings → Printer and say when they slow a print.

## Capabilities

### Modified Capabilities

- `motion-and-hardware`: quiet hours.
- `valve-oil-ui`: the in-print notice that quiet hours slow the print.
- `valve-oil-screen`: the quiet hours settings on the touchscreen.

## Impact

A new Klipper module and its section, hooks in the exhaust guard, the beeper, and the load alert, Valve Oil UI's and the VO screen's Settings → Printer and in-print Tune, the settings docs, and the changelog.

Left out:

- The part cooling, auxiliary, hotend, and board fans, since a print or the hardware needs them.
- Switching the X and Y drivers to a quieter mode, which risks skipped steps during a print.
- A switch that turns quiet on outside the window, and a Fluidd control. Nobody asked for the first, and Valve Oil UI replaces Fluidd.
