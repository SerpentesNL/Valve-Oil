## Context

The slot and filament editor share each interface's slot actions. They check whether the Box is idle but not whether filament is loaded.

## Goals / Non-Goals

Explain the prerequisite before a tap. Do not unload or retry on the operator's behalf.

## Decisions

Check the controller's loaded path in each slot model. Use the existing slot label, not the selected slot. Show the explanation in both views and keep the dispatch check. Keep the legacy reader path unchanged.

## Risks / Trade-offs

A saved last slot alone may be stale. Use live hub occupancy or the loaded slot, and don't guess when the source is unknown.
