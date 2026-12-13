# Proposal

## Why

The card stops retrying after one failed list request because only a connected card can poll. Every healthy page keeps fetching the whole inventory even after leaving Home. A late archived spool read can also undo a deletion or cross a reconnect.

## What Changes

Tie reads to the visible card and picker, recover without a page reload, and keep late replies out of current assignments. Use the same printer connection for LAN and remote browsers.

## Capabilities

### Modified Capabilities
- `qidi-box-heat-and-spools`: Keep visible inventory current across temporary failures and changes of connection.

## Impact

Valve Oil browser UI, its development printer and tests. The VO screen and Fluidd have separate clients. No change to their connections, printer configuration, or usage reporting.
