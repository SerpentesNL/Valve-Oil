## Context

The SD reset clears the filename. A slip count can outlive a print and doesn't say whether the monitor paused or cancelled it.

## Goals / Non-Goals

Identify the interrupted run without changing printer commands or relying on history ordering. No record across a Klipper restart.

## Decisions

Keep one report in the step-loss monitor. Capture the triggering motor, cycles and file at the guarded action. Use print state changes to retire the report when another print starts. Keep navigation local to the panel and keyed to the event, not the filename. Keep details on the print screen. Change only the status label for the matching cancelled history entry on Home.

## Risks / Trade-offs

A delayed or failed stop must not look complete while the print is running. A disconnect must not hide a printer fault. When the monitor isn't available, leave normal print handling alone.
