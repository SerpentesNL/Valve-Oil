# Design

## Context

The filament sensor macro pauses before it invokes QIDI automatic reload. Valve Oil's existing automatic continuation runs later on the Box runout notification. Sorting only the manual choices cannot control that earlier decision.

## Goals / Non-Goals

Let the operator choose an ordered subset of same-type Box slots. Keep the existing manual picker, temperatures, load, recovery and tool remapping. Do not copy profiles or change global settings.

## Decisions

- Keep the order on the printer. Extend `vo_box_runout_continue` with `VO_BOX_BACKUPS SLOT=0 ORDER=3,1` (`ORDER=clear` removes it). Use zero-based physical slots. Publish `backup_orders` (source number as a string to ordered number array), `backup_candidates` (same shape, eligible choices), `backup_editable` (boolean) and `ordered_runout` (boolean for the active tool) on that object. Use existing subscriptions and save variables. The printer checks current sensors, type, range and idle state before a single save. Unknown or absent support never enables writes.
- An explicit order is an opt-in for its source. For that tool, route the runout to the existing Valve Oil pause path instead of QIDI's exact match. Keep the remaining suffix in memory per tool and expected feeding slot for the current print, including an exhausted suffix. Advance once the print resumes on the new slot, even if a step after the resume fails, and after the operator's pick too. A pick outside the order leaves an exhausted suffix. Clear when Klipper resets the print file before the next print, and on print end or cancellation. Never run through another source's order or a different tool's state. Do not schedule work on reconnect or startup. Recheck live eligibility before a load. Use existing one-attempt and failure handling. Keep the spare-slot guard aware of the remaining list, and recompute its slots when that list changes. Klipper polls the status several times a second, so recompute `backup_candidates` only when an inlet, a slot's filament or a spare move changes.
- Open from the selected slot. Show the source and numbered backups with slot, filament and color. Offer only compatible additions. Allow removal even for unavailable entries. Drag a handle to move a row. Support scrolling long lists, reversal, cancellation and keyboard controls on the web. Use a Box page on the VO screen. Keep the sidebar and top bar available on both panel sizes. Back returns to the slots without saving. Keep changes local until Save and show confirmed printer state afterwards. Do not add polling or recurring redraws.

## Risks / Trade-offs

A same-type spool may change color. Show it before saving. A failed load is not an empty slot. Pause for the operator rather than moving another spool. No saved order means no change to vendor or automatic selection. Keep the separate manual choice of related materials broader than automatic eligibility.
