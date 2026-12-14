# Proposal

## Why

With saved Box backups, Klipper validates the same orders twice in one status update. The VO screen sorts the spool list three times per frame. In Valve Oil UI, changing automatic spool creation and its starting weight fetched the same 1,999 spools twice, about 2.5 MB of extra responses.

## What Changes

- Use the orders already read for this status to report whether the current tool has an order.
- Size the scrollbar from the displayed rows and count matches without sorting during a drag.
- Refresh assigned spools on assignment changes, not on changes to registration settings alone.

## Capabilities

The existing Box runout, Spoolman and screen requirements still apply.

## Impact

Only Klipper status and the two spool pickers change. Keep the existing candidate cache, print reset, command checks and inventory updates. No new polling or cross-frame cache.
