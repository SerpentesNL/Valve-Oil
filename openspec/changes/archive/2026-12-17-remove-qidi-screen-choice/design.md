## Context

`installer/runtime/touchscreen.py` keeps the operator's choice in `~/printer_data/.vo_screen.json`, and the start check
(`installer/system/vo_screen_check.py`) that both units run as `ExecCondition=` lets only the chosen app start. When
the VO screen's unit gives up restarting it, its `OnFailure=` unit, `vo-screen-fallback.service`, records why in
`/run/vo-screen-fallback.json` and starts QIDI's app. On a touchscreen that is neither 800x480 nor 480x272 upright, the
install leaves the VO screen's host patches out and records QIDI's app (`system_optimizations._left_to_qidi`).

## Goals / Non-Goals

**Goals:** QIDI's app never runs while the VO screen is installed. The touchscreen is never left without something
drawn on it, and says what to do when the VO screen can't run. A printer whose panel the VO screen can't draw on keeps
the touchscreen it has.

**Non-Goals:** removing QIDI's app or its patches, which uninstall and the part of an install before the VO screen is in
place still need. Translating the fallback screen.

## Decisions

### Which app may start

The start check drops the choice. The VO screen may start while it is installed (its unit, its program, and the link
`systemctl enable` makes) and hasn't fallen back this boot. QIDI's app may start only while the VO screen isn't
installed, as partway through an install, a rollback, or an uninstall. An error reading the files still lets QIDI's app
start and keeps the VO screen from starting, so the screen never has neither app.

The choice record goes. Every install and update removes `.vo_screen.json`, and says
`The touchscreen shows the VO screen now. QIDI's app comes back only if Valve Oil is uninstalled.` when it held QIDI's
app. A release before this one reads a missing record as the VO screen, so a rollback keeps the VO screen too. Uninstall
still removes the file, for a printer an earlier release left one on.

### The fallback screen

`vo-screen-fallback.service` stays the VO screen's `OnFailure=` unit and runs `vo_screen_check.py fallback` as root.
It keeps the record it writes now, and then draws the fallback screen instead of starting QIDI's app. With
`RemainAfterExit=yes` the unit stays active while its screen is up, so `touchscreen.running`, `stop`, and `start` treat
it as the app on the screen: firmware work and an install's hold stop it and start it again, which draws it again.
`touchscreen.chosen_unit` is the VO screen while it is installed and hasn't fallen back, the fallback unit while it is
installed and has, and QIDI's app while it isn't installed. `START_SHELL`, which the install's root watcher runs, starts
the fallback unit when the record is there. The fallback unit counts as running only while its unit file is in place,
so an uninstall that removed it gives the screen to QIDI's app.

Started again with no record and the VO screen not failed, the fallback records nothing and exits 1, so the unit isn't
left active over a screen it didn't draw.

The drawing lives in the start check rather than a program of its own, since the check is already the program the
fallback unit runs and its host patch already exists. It uses only Python's standard library, as the boot animation
player does:

- the framebuffer's geometry and pixel format as the boot animation player reads them, of any size, 16, 24, or 32 bits,
  and turned on a portrait framebuffer;
- the backlight (`/sys/class/backlight/*/brightness`) set to its maximum, since the VO screen may have stopped asleep;
- text in Montserrat from the install screens' glyphs (`installer/system/touchscreen/touch-ui.bin`), cut to three
  styles and carried in the installed check in place of its `FONT = None` line, as the boot animation carries its
  frames. Larger styles where the upright screen is at least 400 px tall, smaller ones below. Text is wrapped to the
  width, and a character with no glyph is drawn as `?`;
- the framebuffer's mode set again with `FB_ACTIVATE_FORCE`, which Rockchip's kernel needs before it shows it.

What it says:

- title: `The VO screen stopped`, or `The VO screen can't use this touchscreen` for an unknown panel;
- body: `Open Valve Oil UI at http://<address>/valve-oil/ to see why and start it again. Restarting the printer also
  starts it again.` The address is the first IPv4 address `hostname -I` gives. Without one, the body names Valve Oil UI
  without an address;
- the VO screen's last error from the record, in the error colour, when there is one.

The installer checks that the installed check compiles with the glyphs in it. Tests draw the screen on 800x480,
480x800, 480x272, and other sizes in each pixel format.

### Refusing an unknown panel

`vo_screen_service.unsupported_reason`, which reads the framebuffer as the VO screen does, is checked at the start of
an install or update (`cli._install_held`), before the boards are read or a QIDI firmware update starts. A dry run says
it too. A framebuffer that can't be read doesn't refuse, as now. With that, every VO screen host patch goes in on every
install, so `_left_to_qidi`, the retirement of a VO screen from an unknown panel, and the choice it wrote go.

### Try again

The `screen` installer mode becomes `screen --source ui|screen|console` with no `--use`. It keeps its refusals, stops
whatever runs on the touchscreen (the fallback screen), clears the fallback record and the VO screen's failed starts,
and starts the VO screen. With the VO screen already running and no record, it does nothing.

### The status service's contract

`screen` in the status:

```json
{
  "installed": true,
  "running": "valve_oil" | "fallback" | "qidi" | null,
  "fallback": {"reason": "failed" | "unsupported_panel", "error": "…" | null, "at": "…" | null} | null,
  "retry": {"allowed": true, "blocked_by": [{"code": "…", "message": "…"}]}
}
```

`running` is `fallback` while `vo-screen-fallback.service` is active and its unit file is in place. `retry` holds the
refusals of the old switch to the VO screen (`printing`, `printer_state_unknown`, `run_in_progress`, `installer_busy`,
`check_running`, `firmware_update_pending`, `vo_screen_unavailable`, `installer_missing`, `recovery_required`).
`selected` and `switch` go. `POST api/screen` takes `{"source": "ui" | "screen"}` (default `ui`) and runs
`bootstrap.py screen --plain --source <source>` as the `screen` job, refused with `retry`'s blockers. The status schema
number stays, since VO UI and the VO screen ship with the service.

### The two UIs

VO UI's Settings → Touchscreen keeps its state line, the fallback notice with the last error and **Try again**, and the
display settings, and loses the app choice. **Try again** shows only while the fallback is up. The VO screen's Settings
→ Screen loses its Touchscreen app row. It has no Try again, since it isn't running while the fallback is up.

## Risks / Trade-offs

- [A printer whose panel an earlier release left to QIDI's app can't update] → It keeps the version it has and QIDI's
  app, and the refusal says why. No supported printer has such a panel.
- [The fallback screen itself fails] → Its record still lets VO UI show the failure and offer Try again. The program
  uses no module outside Python's standard library, the installer refuses a check that doesn't compile, and tests draw
  it on every framebuffer the player handles.
- [The VO screen hangs without exiting] → As now, systemd sees no failure and the fallback doesn't run.
