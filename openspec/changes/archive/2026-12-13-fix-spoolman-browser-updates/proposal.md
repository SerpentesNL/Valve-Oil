# Proposal

## Why

Moonraker could read the inventory, but the browser's WebSocket failed and its diagnostic request received HTTP 401. Adding the browser origin in Spoolman did not make the inventory accessible through the sign-in page.

## What Changes

- Deliver Spoolman spool changes to Valve Oil UI over its existing Moonraker connection, without requiring the browser to authenticate separately to Spoolman.
- Keep the spool inventory current after a Moonraker reconnect or when an older/unpatched Moonraker cannot send spool changes, without describing working proxied inventory as broken.
- Correct the Spoolman setup documentation and release notes to distinguish direct instant updates from a working proxied connection.
- Leave Spoolman authentication, HTTPS, printer motion, and spool assignment behavior unchanged.

## Capabilities

### Modified Capabilities

- `qidi-box-heat-and-spools`: Spoolman inventory changes reach the Valve Oil UI through Moonraker and recover after connection loss.

## Impact

The existing guarded Moonraker Spoolman patch, the Valve Oil UI Spoolman store and tests, its documentation, and release notes. The printer's Moonraker service needs the updated guarded patch at the next Valve Oil install/update; the UI continues to work with older Moonraker instances.
