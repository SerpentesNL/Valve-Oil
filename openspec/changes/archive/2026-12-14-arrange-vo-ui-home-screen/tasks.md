# Tasks

## 1. Agree on the route migration and Home layout

- [x] 1.1 Confirm the ten-route map and the single replacement with the maintainer. Make a dark-theme mockup in `ui/dev/`. Compare Normal with Home at phone, tablet and desktop widths. Get maintainer approval for Compact, then the editing controls, one decision at a time.
- [x] 1.2 Record usable minimum sizes in the approved mockup with long labels, a paused job and a recovery offer. Verify that navigation, warnings and emergency stop remain reachable at each width.

## 2. Shared page and grid contracts

- [x] 2.1 Define `PageDefinition`, `LayoutTemplate`, `Block`, `WidgetRegistry` and `ResolvedLayout` under `ui/src/dashboard/`. Cover every `Route` at compile time. Reject unknown or duplicate IDs, invalid groups and blocks outside the page's allowlist. Only Home may bind layout storage and editing.
- [x] 2.2 Implement `DashboardPage` and `DashboardGrid` with keyed regions, intrinsic, fill and cell sizing, width constraints and responsive reading order. Test one mounted instance across reflow, stable focus and correct scroll ownership for lists, forms and editors.
- [x] 2.3 Extract shared camera state, types and rendering from `screens/Home`. Migrate Home, Tune and test imports together. Verify visibility and stream cleanup without a second camera subscription.

## 3. Migrate the ten routes together

- [x] 3.1 Define Home's regions and the two templates in section 4. Replace the fixed columns and preserve each card's actions and local preferences. Compare the first visit, Edit without changes, Cancel, reset and failed preference reads at every size.
- [x] 3.2 Move Files and Filaments to registered regions. Exercise root changes, encoded paths, preview, editor drafts and return, library search, import and edit, and navigation with and without a Box.
- [x] 3.3 Move Control, Console and Tune to registered regions. Check contextual actions, restrictions, Console flip with text in progress, tab links, calibration state and save notices.
- [x] 3.4 Move History, System and Settings to registered regions. Check optional tabs, service and log views, waiting states, wide and narrow section navigation and Back and Forward.
- [x] 3.5 Move Updates to the same grid. Check initial loading, progress and warnings during reconnect, direct links without a printer connection and entry from Settings.
- [x] 3.6 Switch `App.tsx` to the exhaustive page map. Preserve lazy loading, startup and readiness rules, global warnings, emergency stop, upload progress and uninstall takeover. Remove the old screen dispatch, direct Updates mount and layout branches in the same change. Do not release a partial migration.

## 4. Home views and browser storage

- [x] 4.1 Register the ten Home widget IDs and define Normal and Compact as data for the shared grid. Test that both include each widget once, Print and Filament stay standalone and alternate printer states use the same positions.
- [x] 4.2 Implement validation and versioned browser storage with detectable write failures. Test missing, malformed, duplicate, overlapping, out-of-bounds and unsupported records, refused writes and conflicting tabs. Verify unrelated preferences survive.
- [x] 4.3 Add the localized view picker in Home. Use the same grid for built-in, edited and restored views. Verify reload, independent customization and reset with the fake printer. Document the two views and browser scope in `docs/valve-oil-ui.md` and add the operator change to `CHANGELOG.md`.

## 5. Placement and edit mode

- [x] 5.1 Implement per-size panel placement on the automatic grid. Test inherited and edited widths, minimum sizes, equal-size swaps, collision chains, rejected group moves and phone reorder with Vitest.
- [x] 5.2 Add the isolated draft, undo/redo, Save, Cancel and dirty navigation handling. Test atomic undo, redo invalidation, reset, retry after failed save and preservation of the other view.
- [x] 5.3 Add full-page editing with preview, localized controls, dashed grid cells, blurred inactive content, corner resizing, keyboard and touch step controls. Verify range selection, select all, clear, group motion, focus order and cancelling a drag on rotation. Document editing and cancellation in the Home guide.
- [x] 5.4 Guard printer inputs, holds, shortcuts and file drops in Edit. With the fake printer, interrupt a drag with a pause and a disconnect. Verify no commands or uploads, no trailing click and immediate access to the operating view and draft recovery.

## 6. Widgets, groups and sizing

- [x] 6.1 Add the catalog, confirmed single and bulk removal, and re-addition. Test protected selections, missing equipment, dormant widgets and deduplication across tabs. Verify removal preserves settings and printer data.
- [x] 6.2 Implement merge, tab reorder, transfer, detach and split with pointer and non-drag actions. Test order and settings across sizes and undo, including singleton and empty group cleanup. Verify keyboard tab navigation.
- [x] 6.3 Add conditional localized widget settings for Recent files and Console, with local reset. Verify defaults, invalid values, Done and dismissal against the rendered cards, loading placeholders and independent Files and Console behavior.
- [x] 6.4 Implement Fit to content for one or several panels, on add and after settings changes. Test row rounding, shrink and growth, tabs, overflow, late data, repeated fits and manual resize winning over pending measurement. Document widget, tab and fit actions in the Home guide.

## 7. Integration checks

- [x] 7.1 Exercise both views and the editor against the fake printer at 320px, both sides of the Home container thresholds, and a wide desktop. Check long translations, focus return, touch targets, folds, camera proportions and no clipped controls or horizontal page scroll.
- [x] 7.2 Replay idle, print start, printing, pause, runout, spool choice, power-loss recovery, completion and the next job, including Klipper and Moonraker restarts. Verify current actions and confirmations, preserved drafts and no duplicate streams, subscriptions or file reads during rearrangement.
- [x] 7.3 Exercise every route in the [migration map](design.md#route-migration-and-acceptance-map) with the fake printer at phone, tablet and desktop widths. Assert the expected independent regions in one page and grid, including subpaths and reconnect states. Verify that none of the nine fixed pages reads or writes Home layout data, registers edit shortcuts or offers layout actions.
- [x] 7.4 Audit the route host, imports, styles, tests and documentation. Remove former screen wrappers, `twoColumns`, `.deck-4`, `.half-cols`, obsolete column rules and stale references. Reject whole-screen widgets, competing placement rules, fallback renderers, hidden copies and feature flags. Check lazy chunks and active subscriptions after navigation. Require all ten routes and the complete Home editor before acceptance.
- [x] 7.5 Run `npm test` and `npm run build` in `ui/`, then `openspec validate arrange-vo-ui-home-screen --strict --no-interactive` and `python3 scripts/check_changed.py` from the repository root. Resolve failures before review.

## 8. Revisit the editor against the working reference

- [x] 8.1 Measure the reference grid and resize target in a browser. Record the row pitch, spare cells, selection, blur and widget settings in the design. Reproduce the mismatch in the original editor.
- [x] 8.2 Finish the direct manipulation and visual pass. Compare the drag and resize preview with the snapped destination, scrolling on touch, label placement and toolbar height on short screens. A card menu must never act on the rest of the selection. Check the active tab’s gear and local reset against the reference.
- [x] 8.3 Verify the combined change in both views with real browser gestures, including a narrow Russian layout, multi-selection, fit, save, reload, legacy spacing and interrupted edits. Record remaining differences and provide screenshots for visual acceptance. Run the project checks against the final tree.
- [x] 8.4 Remove the Print controls shortcut from Edit and Preview in both the app and the study. Check idle and printing states and verify that a pause still reveals the job and preserves the draft.
- [x] 8.5 Use the reference container breakpoints and fixed cells for both views. Remove grid controls and editing commands, adapt existing saved placements and verify threshold crossings, gestures and reload.
- [x] 8.6 Keep the live panel rectangles through Edit and Preview, even when the first camera frame arrives. Resize each panel in turn. Check undo, redo, save, reload and re-entry with and without optional widgets. Untouched cards still fold and grow after another card changes size or settings.
- [x] 8.7 Keep a panel automatic after a display change or an add, so a folded Console shrinks to its heading. Give an unavailable widget's rows to the cards below it. Store only fixed heights and reject a stored grid other than the automatic one. Wrap Toolhead's readout at its minimum width.
- [x] 8.8 Move the view choice and Edit Home into a Home view menu in the top bar. Show a page row only for an interrupted draft or a message to act on. Check the menu, entering and leaving Edit, and focus return at desktop and phone widths.
- [x] 8.9 Stay in Edit when the view changes there. Keep 44px targets in the editor for touch screens only and name the sizes Wide, Medium and Narrow layout with their widths in a tooltip. In wide Normal, end every lane together, keep Macros and Console at the bottom and let Recent files fill the rows above them and scroll.

## Workflow follow-up

- After implementation and acceptance, sync the spec and archive this change on the same branch before marking the draft ready for review.
