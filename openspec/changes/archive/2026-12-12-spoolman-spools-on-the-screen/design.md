## Context

The VO screen already learns from `server.info` whether Moonraker has its Spoolman component, reads the active spool through `server.spoolman.get_spool_id` and the proxy, and reads it again on `notify_active_spool_set`. Home's Loaded card shows what's left on it. VO UI's Spoolman card (`ui/src/components/spoolman/`) does the rest. It lists Spoolman's spools through Moonraker's proxy, sets the active spool with `server.spoolman.post_spool_id`, gives a slot its spool with `VO_SPOOLMAN_SLOT SLOT=<n> SPOOL=<id|0>`, and reads `vo_spoolman`'s `spools`, `needs_spool`, and `loaded_slot`. QIDI ships Moonraker 0.9.3, whose `server.spoolman.proxy` takes `GET`, `POST`, `PATCH`, `PUT`, and `DELETE`, a `query`, and a `body`, for paths under `/v1/`.

Memory is the screen's tightest budget, and a large Spoolman inventory is a few hundred kilobytes of JSON.

## Goals / Non-Goals

**Goals:**
- The screen's spool choice sends what VO UI sends, so the printer sees nothing new.
- The spool list costs memory only while the spool page shows.

**Non-Goals:**
- Spoolman's websocket on the screen.
- A screen setting for VO UI's length unit.

## Decisions

### The spool page is a Box tab page

The page is a `qbox::Page::Spool`, like the filament page. Home's Loaded card opens it for the loaded slot through a Box action, as Home's Load and Unload already switch to the Box tab, and Back returns to the slots. A Box page already has the back button, the title, the scrolling list drawn under the frame, and the keypad and questions drawn over it.

### Which command a choice sends

The page always targets a slot. It sends `VO_SPOOLMAN_SLOT SLOT=<n> SPOOL=<id>`, or `SPOOL=0` for none, which is what VO UI's slot rows send. Home's link targets the loaded slot. Only when Klipper has no `vo_spoolman` object does Home's link fall back to `server.spoolman.post_spool_id`, VO UI's Change spool without slots. Sending `post_spool_id` for the loaded slot would come to the same thing through Moonraker's patch, but the slot command keeps one path for every slot and needs no Moonraker round trip to Klipper.

### The list is read when the page opens, and dropped when it's left

The page asks the proxy for `/v1/spool`, which leaves out archived spools as VO UI filters them, and parses it straight into compact rows (ID, name as VO UI builds it, material, color, weights, location, last used, comment). Search, the material filter, and sort run on those rows, ported from VO UI's `matchesSearch`, `materials`, `sortSpools`, and `spoolChecks` with tests against the same cases. Leaving the page, the tab, or the connection drops the rows.

The spools the slots hold, and the active spool, are kept apart in a map of at most one per slot plus the active one. They're read one at a time with `/v1/spool/<id>` when the Box tab or the spool page opens, when `vo_spoolman`'s spools change, and on `notify_active_spool_set`, and kept current from the list while the page shows. `vo_spoolman` joins the subscription with only its three fields.

### Sort order and checks follow Fluidd's settings

The page reads Fluidd's `uiSettings.spoolman` once when it opens, for the sort order VO UI shares with Fluidd and the two warning switches, and writes the sort order back when it changes there, as VO UI does. The checks before a change during a print use the job file's metadata the screen already holds.

### One tap chooses, and the keypad sets the weight

A row tap is the choice, since the touchscreen has no Select button to aim for and No spool is its own row. The questions VO UI asks come first. Setting the filament left uses the keypad with up to five digits. It sends `PATCH /v1/spool/<id>` with `remaining_weight`, which Spoolman accepts only when it knows the initial weight, so the pencil shows only then. The reply is the updated spool, which replaces the row and the slot's entry.

VO UI puts the same pencil on the row its Spool selection opened on, beside the row rather than inside its button, and opens a small dialog with a number field.

## Risks / Trade-offs

- [A large inventory takes time to parse on the printer] → The list is parsed once per opening, into rows without the nested filament and vendor objects, and dropped on leaving. The page shows "Loading…" until then.
- [A weight changed elsewhere shows late on the screen] → Every spool on show is read again when the Box tab or the spool page opens, and when the active spool changes.
- [The materials don't fit in one row] → The material chips are drawn while they fit. Otherwise one button opens the picker with every material.
