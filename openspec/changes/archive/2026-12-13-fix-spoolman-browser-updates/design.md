# Design

## Context

Moonraker already has a working HTTPS connection to Spoolman and receives its spool events. The UI reads inventory through Moonraker's proxy, but opens a second WebSocket from the browser to the protected Spoolman site. The proxy's authentication layer rejects that second connection before Spoolman can apply its CORS setting. See proposal.md for the observed failure.

## Goals / Non-Goals

**Goals:** Use Moonraker's authenticated, existing connection for instant spool changes. Keep inventory readable with older/unpatched Moonraker, and distinguish server disconnection from a denied browser-origin request.

**Non-Goals:** Expose Spoolman's API publicly, change its authentication or origin allowlist, or alter filament accounting and assignments.

## Decisions

- Extend Valve Oil's existing guarded Moonraker Spoolman patch to publish the upstream spool event to Moonraker clients without replacing its existing deletion handling. The browser already trusts and receives Moonraker notifications. Alternative: a Caddy bypass would expose inventory to unauthenticated requests and still depend on browser cookie behavior.
- Remove the second browser-to-Spoolman WebSocket and its diagnostic fetch. The UI applies Moonraker's spool events using the existing spool event reducer, and reloads the list when either connection recovers. Alternative: keep a parallel direct WebSocket, which still emits browser errors on this installation and duplicates updates.
- Refresh the proxy inventory at the existing 30-second pacing while the tab is visible, including individually loaded archived spools. This covers older Moonraker builds without the new notification without adding a capability probe or version-specific branch. Event updates remain immediate on updated builds.
- Make the guarded patch recognize stock, the earlier patch without tag lookup, and the current patch with tag lookup. Reject unexpected partial or vendor-diverged files. Run its host tests and UI tests, then use the existing installer/update path to replace the on-printer patch. Alternative: writing the installed Moonraker file directly would bypass guarded restoration and version checks.

## Risks / Trade-offs

- [Older Moonraker lacks the event] → Its UI still refreshes through the proxy within 30 seconds; documentation states this limit.
- [A guarded patch fails recognition] → The installer leaves Moonraker unchanged and the proxy refresh continues; no print path is blocked.
- [Moonraker restarts during a print] → The existing install/update safety gates control service restarts; this change adds no independent restart.

## Migration Plan

Deliver the source through the existing Valve Oil release path. The guarded installer applies the revised Moonraker patch on install/update and restarts Moonraker only under its normal safety gates. Rollback uses the prior release's guarded restore path; the UI continues to operate with an older Moonraker through proxy refreshes.
