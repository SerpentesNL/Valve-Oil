## Context

The external spool bypasses the Box hub. A fed slot uses QIDI's controller read, unlike a spool resting on the rollers.

## Decisions

Check for a loaded Box slot or an occupied hub in both action models. Keep the existing guard for a print or pause.

Show the printer's saved registration setting alongside spool selection. Both clients use the same command. Turning creation off keeps the starting weight. An explicit starting weight overrides the catalog. Without either weight, stop before creating inventory and keep manual selection available. The read identifier still protects against stale replies, but operators never have to enter it.

## Risks

Only recognize complete, released Moonraker patches and the current patch. Preserve unknown edits rather than overwriting them.
