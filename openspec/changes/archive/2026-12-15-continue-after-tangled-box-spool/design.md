## Context

QIDI's `box_autofeed` counts each Box feed that ends with the buffer switch still asking for filament, and from the eighth in a row calls the spool wrapped (harness, 2026-12-16, the Max 4, Plus 5, and Smart 5 builds). It then stops auto-feed on the slot, sends `!! Code:QDE_004_013` to the console, and, while a print is printing or paused with filament at the slot's inlet, runs `PAUSE` from a reactor callback. It sets no sub status and saves nothing. The filament stays in the toolhead and the hub.

## Decisions

- Recognise the pause by the console line, then the main status changing to `pausing`, within 60 s. QIDI can find a tangle during a resume's load and pause once that resume ends, so the report outlives the resume that far.
- Treat it as a runout of the tool's slot with `cause` `tangled`, so the backup order, the runout setting, the choices, and the pause alert work as they do for a runout. Remember the slot from when the print paused, since a load during the pause now moves the tool.
- Unload the tangled slot with `UNLOAD_FILAMENT_CONTROL` before the chosen slot loads, and go on only when the toolhead and hub sensors read clear. QIDI's resume then finds the hub clear and loads the chosen slot. Both unloads in the field log cleared with the spool still caught.
- Save Tangled slots in `vo_box_tangled`, so the mark survives a restart. Resuming from the slot clears it, since the operator freed it and chose it.
- Move the running tool after a Box card load during a pause. QIDI's resume skips its unload and load when the tool's slot is loaded and synced at the toolhead.

## Risks

A tangle the unload can't pull back leaves the print paused with QIDI's flow paused on its unload step, as an unload from the Box card does today.
