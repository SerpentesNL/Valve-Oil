## Why

A Max 4 paused with `QDE_004_022` after 1A ran out (field log in PR #722). The operator had saved 1D as its backup, and both held PETG under different profiles. The USB Box saw the runout first, and QIDI's own pick, which needs the same filament and color, ignored the order. Valve Oil also had two runout settings that overlapped, QIDI's automatic reload and Valve Oil's automatic continue, and each picked a slot its own way.

## What Changes

- One setting, `vo_box_runout`, decides a Box slot runout without a backup order: Pause, Same type, or Same type and color. It replaces `vo_box_runout_auto_continue` and the Box dialog's automatic reload switch, and an update keeps what the operator had.
- Valve Oil keeps QIDI's automatic reload on and answers its pick, so the USB Box still purges the tail at the chute and then continues from the slot the backup order or the setting picks, or stays paused.
- When the toolhead sensor sees the runout first, the same pick continues the print.
- When a slot runs out just before a tool change, QIDI's purge still runs and the print still pauses on its Box code's bug, and the slot's tools now move to the same pick.
- Valve Oil UI and the VO screen offer the one setting and show what each slot continues from.

## Capabilities

### Modified Capabilities

- `pause-cancel-and-resume`: one runout setting, applied wherever the runout is seen.
- `qidi-box-filament`: the tool change that hits QIDI's runout bug moves the slot's tools to the pick, and the published print slots follow the setting.
- `valve-oil-ui` and `valve-oil-screen`: the setting row and the suggested runout choice.

## Impact

Klipper runout handling, the filament path contract, Valve Oil UI, the VO screen, the QIDI Box guide, and the settings page. The RS-485 Box's own reload runs entirely inside QIDI's code with no pick Valve Oil can answer, and no RS-485 Box has been seen in the field, so it is left as on stock. Fluidd's slot groups still follow QIDI's matching.
