# Design

## Decisions

- Use the validated orders from the current status update for the active tool. Commands still read their own orders. The remaining order for this print takes priority, even when exhausted.
- Filter the picker with the same predicate for drawing and dragging. Use the resulting row count and current viewport for both scroll bounds and the scrollbar. Do not sort or clone rows to count them.
- Refresh web assignments when the loaded slot, slot-to-spool mapping or unassigned tags change, not when just the registration switch or weight changes. Keep the connection and picker reads, notifications and the fallback for older Moonraker versions.

## Risks

Sharing data beyond one status update or one frame could hide a change. Compare full status responses, rendered images on both panels and catalog requests after a real assignment change.
