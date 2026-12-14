# Design

## Context

Two slots share one reader. A tag seen while turning a loose spool may belong to its neighbor.

## Goals / Non-Goals

Keep confirmed controller reads and Spoolman reporting. Do not change tag writing, diagnostics, drying or runout.

## Decisions

Remove the two manual commands, temporary choices, expiration timer and eligibility updates from Klipper. Both clients use the existing inlet and hub state for reads. Neither keeps a pending choice to restore on reconnect.

## Risks / Trade-offs

A loose spool must be fed before the operator can read it. Keep the motor interlock because writes and diagnostic jobs also turn a spool.
