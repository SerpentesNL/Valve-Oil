## 1. VO UI

- [x] 1.1 Add `setSpoolWeight(id, grams)` to `ui/src/components/spoolman/store.ts`, sending `PATCH /v1/spool/<id>` with `remaining_weight` through `server.spoolman.proxy` and putting the reply in the list. Make `ui/dev/fake/spoolman.mjs` answer the `PATCH`. Add store tests for the request, the list update, and a refused write. Verify with `npm test` in `ui/`.
- [x] 1.2 In `SpoolSelectionDialog`, put a pencil beside the row the dialog opened on when that spool has an initial weight, opening a Filament left dialog with a whole-gram field from 0 to the initial weight, Cancel, and Set. Add the strings in en, es, and ru. Add a component test that Set sends the weight and the dialog shows it. Verify with `npm test` and the i18n check.

## 2. VO screen data

- [x] 2.1 Add `rust/crates/vo-screen/src/data/spoolman.rs` with compact spool rows parsed from Spoolman's JSON, `vo_spoolman`'s slot spools, and ports of VO UI's search, materials, sort, and `spoolChecks`, with tests on the cases VO UI's tests use. Verify with `cargo test -p vo-screen`.
- [x] 2.2 Subscribe `vo_spoolman`'s `spools`, `needs_spool`, and `loaded_slot`, keep a map of the slots' and the active spool's rows read through the proxy when the Box tab or spool page opens, when the slot spools change, and on `notify_active_spool_set`, and drop it with the connection. Add app tests for what is read when. Verify with `cargo test -p vo-screen`.

## 3. VO screen pages

- [x] 3.1 Add the spool page as a Box tab page with the material chips or picker, sort picker, search through the keyboard, the scrolling list with No spool first, one-tap choice through `VO_SPOOLMAN_SLOT` (or `post_spool_id` without `vo_spoolman`), VO UI's questions, "Loading…", "No spools found", and Spoolman not available. Read Fluidd's `uiSettings.spoolman` when it opens and save a changed sort order. Add `qbox/tests.rs` cases for each command sent and each question. Verify with `cargo test -p vo-screen`.
- [x] 3.2 Add the pencil on the slot's spool row and the keypad up to the initial weight, sending the `PATCH` and showing Spoolman's error as a toast. Add tests for the request and a refused write. Verify with `cargo test -p vo-screen`.
- [x] 3.3 Give Home's Loaded card the spool link or Choose spool, and the Box tab's tiles the weight left and its panel the spool button, with the New spool state. Verify with `cargo test -p vo-screen`.
- [x] 3.4 Add Russian text, and fixtures `spoolman-home`, `spoolman-home-none`, `spoolman-box`, `spoolman-box-new-tag`, `spoolman-pick`, `spoolman-pick-petg`, `spoolman-pick-search`, `spoolman-pick-confirm`, `spoolman-weight`, and `spoolman-pick-ru`. Verify by rendering each against its mockup in `ui/dev/vo-screen/spoolman.tsx` and with `tests/redraw.rs` on both panel sizes.
- [x] 3.5 Rebuild the committed `vo-services` with `python3 scripts/build_vo_services.py --install`. Verify with the `rust` check.

## 4. Docs and integration

- [x] 4.1 Update `docs/spoolman.md` and `docs/vo-screen.md` for choosing spools on the screen and setting the filament left in both UIs, and the module comments. Verify by reading them against the screens.
- [x] 4.2 Add the change to the unreleased section of `CHANGELOG.md` in operator terms. Verify with `python3 scripts/check_changed.py`.

## Workflow follow-up

- Sync the delta into `openspec/specs/qidi-box-heat-and-spools/spec.md` and archive the change in the same branch before the PR.
