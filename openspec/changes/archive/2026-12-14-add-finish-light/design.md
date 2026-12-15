## Context

`VO_LIGHT_EFFECT` (`installer/klipper/macros/lights.cfg`) keeps the RGB light's effect and colors in its variables, which Valve Oil UI and the VO screen show. The accent is kept only in Moonraker's database, which Klipper can't read from its config or macros.

## Decisions

- **A Klipper module, not slicer G-code.** `vo_finish_light` watches `print_stats` once a second, so it works for every print file, stock G-code included, and adds nothing to the slicer's end G-code.
- **The accent is read from Moonraker's Unix socket as the print completes**, on a thread of its own, with a 2 s timeout, and the light is set back on Klipper's reactor. Klipper never waits on Moonraker, nothing copies the accent into saved variables, and a changed accent is used at the next finish. Without an answer the light uses Valve Oil's amber.
- **Only over the status light.** The module lights only when `VO_LIGHT_EFFECT`'s effect is `status`, and puts back only while the effect and color are still the ones it set. It keeps the colors from before and passes them back with `EFFECT=status`, so a later Solid or Breathe picked from either UI starts from the operator's color, not the accent. When the light is turned off while it breathes, the module sets `last_effect` and the colors back, so `EFFECT=on` brings back the status light.
- **Klipper restarting** puts `VO_LIGHT_EFFECT` back to status, and the module starts from the print state it finds, so a restart after a finish doesn't light.
