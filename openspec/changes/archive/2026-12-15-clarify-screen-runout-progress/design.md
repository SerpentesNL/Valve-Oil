# Design

## Context

The pause header already identifies what ran out. On a replacement attempt the card repeats it, leaves inactive alternatives in view and puts a second status in a third of the footer. The continuation handler sets `continuing` around `RESUME`, so `resuming` and `continuing` can be true together for one operation. This explains the competing labels. A still frame cannot establish whether the event loop also stalled.

## Goals / Non-Goals

Make the accepted tap visible before a network reply and keep the selected source obvious while the printer works. Do not infer filament movement from a target temperature. Do not change printer control, safety checks, source ranking or ordinary paused printing.

## Decisions

- Use the existing runout card in two states. Page the offered Box slots in a two by two grid with their material, color and slot. Mark the Suggested match and a replacement in the original slot. Keep external loading on its own row. The web card has room for a longer list, so this layout is specific to the panel. Keep the distinct Resume route for retrying the original source. Leave Tune and Cancel in stable positions on both views. Measure the complete translated label with icon, gap and padding rather than shrinking the font.
- Once a choice or Resume is accepted replace the source list and retry control with one full-width status, not another modal. Remove their hit targets. Name the requested source immediately and show waiting until there is printer evidence. A reported continuation takes precedence over a local request or simultaneous resume. A plain resume must not assert a new loading step.
- Use the current active task step only when attributable to this attempt. Show nozzle readings only from valid telemetry. Otherwise use a neutral continuation status. Show the hot-nozzle instruction only for a load from the external spool. A Box slot or a plain Resume never shows it. A successful reply alone ends nothing. The card waits two seconds after it for the printer to report the work, since `continuing` and the resumed state can reach the screen after the reply, and then offers the choices again if the print is still paused.
- Use a small moving arc for activity, not percentage completion. Invalidate only the indicator at a bounded cadence while the operation is visible and fresh. Never speed up status polling. Suspend on sleep, navigation, covering overlays, stale state and terminal outcomes.
- Reconcile local pending markers with replies and live job state. After the existing 120-second timeout with no answer and no reported work, drop the request and show the choices under a warning that the printer hasn't confirmed it, so the operator can still resume at the printer. A late answer replaces the warning. A refused resubscribe keeps a request Moonraker hasn't answered, and a lost connection forgets it. On reported failure restore eligible sources and the reason. On reconnection or restart read the current job before offering another try. Never replay a tap.

- Valve Oil UI keeps its inline list, with a spinner on the chosen source and the others disabled until the reply. Its runout card sits among Home's other cards, and the Box card beside it shows the step and the nozzle. On the panel the runout card is the whole Home view, with no Box card in view. So it pages the list and swaps it for one progress view that carries the step and the nozzle reading. Both use the same Suggested label and the same commands, and both offer the choices again once the printer has answered and nothing is loading.

## Risks / Trade-offs

Hiding choices during an attempt makes clear they cannot be selected. Keep safety controls visible and verify that rapid taps at old coordinates cannot trigger a new action. Compare touch to first paint independently of command duration. Test the same sequence with a delayed reply and no status change, both flags set, a failed load and a lost connection. A simulated panel is not evidence of physical input latency.
