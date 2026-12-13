# Design

## Context

The printer subscribes to spool events, not vendor or filament edits. An unmodified Moonraker can serve proxy reads without those events. The proxy also serves archived spools individually.

## Goals / Non-Goals

Keep immediate spool events and recover missing changes without a second browser connection. Do not change how Moonraker selects or charges a spool.

## Decisions

- Share one subscription across mounted cards. Retire its requests on disconnect or last unmount. Treat the optional management address separately from inventory access.
- Read a snapshot on connection and when the picker needs it. Otherwise refresh only active and assigned IDs. Stop polling in hidden tabs and retry failed reads with a delay.
- During a read keep the last valid event per ID, including deletions. Merge by ID rather than replaying an unbounded sequence. Never publish partial spool records.

## Risks / Trade-offs

A fully populated Box can have many assigned IDs. Bound individual lookups by current assignments, not every spool ever seen. Unmodified printers may show changes at the next refresh rather than immediately.
