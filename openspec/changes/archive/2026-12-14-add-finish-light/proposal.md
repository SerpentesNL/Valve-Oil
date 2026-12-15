## Why

When a print finishes, the RGB light gives no sign that it's done, so from across the room a finished print looks like one still running (issue #725). One operator sets the Max 4's light by hand at the end of each print to breathe purple, the accent they picked for Valve Oil UI.

## What Changes

- When a print completes, the RGB light breathes in the printer's accent color (`identity.color` in Moonraker's `valve_oil_ui` namespace, which Valve Oil UI and the VO screen set), or in Valve Oil's amber without one, through `VO_LIGHT_EFFECT EFFECT=breathe`, so both UIs show it as Breathe.
- It lights only over QIDI's status light. An effect the operator picked, or the light turned off, stays as it is.
- It goes back to the status light, with the colors `VO_LIGHT_EFFECT` had, when the next print starts or the setting is turned off. An effect or color set meanwhile from either UI or a macro is left as set. Turning the light off ends it, and turning it on again brings back the status light.
- `vo_finish_light` (on by default) turns it off, a switch in Settings → Printer in Valve Oil UI and on the VO screen, on printers with the RGB light (Max 4, Plus 5, Smart 5).

## What it leaves out

- A cancelled print, or one that stopped on an error, doesn't light. The operator cancelled it or the printer already reports the error, and the issue asks for a sign that a print is done.
- No timeout. The light breathes until the operator's next action, since the point is to be seen whenever someone looks, and the setting turns it off.
- No separate color setting. The accent is the printer's color already.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pause-cancel-and-resume`: the finished print light and its setting.
- `valve-oil-screen`: the setting on the touchscreen.

## Impact

- New Klipper module `installer/klipper/extras/finish_light.py` (`vo_finish_light`), its section in `installer/klipper/macros/lights.cfg`, `installer/package.yaml`, and its tests.
- `ui/src/state/vo-settings.ts` and translations.
- `rust/crates/vo-screen/src/screens/settings/printer.rs`, the settings action, fixtures, and the rebuilt `vo-services`.
- `docs/print-start.md`, `docs/settings.md`, `docs/valve-oil-ui.md`, `docs/vo-screen.md`, `CHANGELOG.md`.
