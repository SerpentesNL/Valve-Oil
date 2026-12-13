## Why

An operator who doesn't use QIDI's app asked to change Spoolman spools on the VO screen, since today they walk away from the printer to do it in Valve Oil UI. The VO screen shows what's left on the active spool, but it can't choose a spool for a slot, and neither UI can correct how much filament Spoolman thinks is left after the spool is weighed.

## What Changes

- The VO screen chooses a Box slot's or the external spool's Spoolman spool. Home's Loaded card names the loaded slot's spool and opens its spool page. The Box tab shows what's left on each slot's spool and gives the selected slot a spool button, which asks for a spool when a new tag has none. The spool page lists Spoolman's unarchived spools with VO UI's material filter, sort, and search, and one tap gives the slot that spool or none.
- Before a spool changes for the loaded slot during a print, the VO screen asks VO UI's questions when the material doesn't match the file or the spool may not have enough left. Choosing no spool asks first, as in VO UI.
- VO UI and the VO screen set the filament left on a slot's spool, the active spool in VO UI's Spool selection, from a pencil on that spool's row. Spoolman records the new weight, between none and the spool's initial weight, and both UIs show it. A spool whose initial weight Spoolman doesn't know offers no pencil.
- The spool page reads Spoolman's list when it opens and lets it go when it's left.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `qidi-box-heat-and-spools`: a new requirement for choosing a slot's spool and setting the filament left on it from VO UI and the VO screen.

## Impact

- `rust/crates/vo-screen/`: a Spoolman data module (spools, search, sort, materials, and VO UI's checks), the Box tab's spool page with its keypad, Home's Loaded card, the Box tab's slot tiles and panel, `vo_spoolman` in the subscription, Russian text, fixtures, and the committed `vo-services` build.
- `ui/src/components/spoolman/`: the pencil and the filament left dialog in the Spool selection, a Spoolman write through Moonraker's proxy, and translations in `ui/src/i18n/locales/{en,es,ru}/spoolman.json`. `ui/dev/fake/spoolman.mjs` answers the write.
- `ui/dev/vo-screen/spoolman.tsx`: the approved mockups.
- `docs/` and `CHANGELOG.md`.
- Nothing changes on the printer. Both UIs send the commands VO UI sends today (`VO_SPOOLMAN_SLOT`, `server.spoolman.post_spool_id`) and Moonraker 0.9.3's Spoolman proxy, which QIDI ships.

## Left out

- The VO screen doesn't open Spoolman's websocket. It reads a slot's spool again when the Box tab or the spool page opens and when Moonraker says the active spool changed, so a weight Spoolman changes from elsewhere can lag until then.
- Editing other spool fields (location, lot, comment) and adding spools stay in Spoolman's own UI. Nobody has asked for them at the printer.
- VO UI's length unit for the spool list (`remainingFilamentUnit`) isn't followed on the screen, which shows weight only, as its Home card already does.
