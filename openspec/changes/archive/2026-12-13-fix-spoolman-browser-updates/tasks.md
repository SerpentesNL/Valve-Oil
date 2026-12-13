# Tasks

## 1. Printer event path

- [x] 1.1 Extend the guarded Moonraker Spoolman patch to publish incoming spool changes and recognize stock and both prior patch versions. Verify fixture tests cover events, idempotency, and rejection of partial sources.

## 2. Valve Oil UI

- [x] 2.1 Consume Moonraker's spool events without a browser Spoolman connection, retain proxy refresh for older Moonraker and archived spools, and verify connected, disconnected, and reconnecting behavior in UI tests.
- [x] 2.2 Correct the Spoolman setup guide and add an operator-facing CHANGELOG line. Verify the docs and changelog checks.

## 3. Integration

- [x] 3.1 Run the repository's changed-path checks, validate the OpenSpec change, and verify the resulting build.
- [x] 3.2 Install the candidate on the Max 4 using the supported update path and verify in the printer's browser that Spoolman remains connected, its card works without a cross-origin request, and the printer remains ready.

## Workflow follow-up

- Sync and archive the change in this branch after the implementation and printer check are complete.
