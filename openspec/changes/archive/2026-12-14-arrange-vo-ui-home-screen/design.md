# Design

## Context

`ui/src/lib/router.ts` defines ten routes. `App.tsx` maps them to screen functions in `SCREENS`, renders Updates separately before the connection checks and chooses a different content wrapper for Home. Shared cards and headers do not describe page placement. `GcodePreview.tsx` belongs to Files, not an eleventh route.

`HomeScreen` in `ui/src/screens/Home.tsx` builds fixed columns. `home-deck/deck.css` switches from one column to two at 768px and four at 100rem. The camera spans the first two. `App.tsx` owns the navigation, warnings, connection strips, emergency stop and upload progress outside Home. Leave those there.

### What the reference does

| Thingport source | Behavior | Choice for Valve Oil |
| --- | --- | --- |
| [Grid and placement](https://github.com/TautvydasDerzinskas/Thingport/blob/845ec0e8d6bc5f22a4a26c087610c93f3dfe67a3/frontend/src/pages/DashboardPage/templates.ts#L18-L195) | 12/6/1 tracks at container widths of 1100/600/0px, 64px rows, 16px gaps. Equal panels swap at half overlap. Narrow views inherit until edited. | Use the same container thresholds, equal tracks and cell dimensions in both views. The grid is not a preference. |
| [Panel commands](https://github.com/TautvydasDerzinskas/Thingport/blob/845ec0e8d6bc5f22a4a26c087610c93f3dfe67a3/frontend/src/pages/DashboardPage/index.tsx#L105-L160) and [selection](https://github.com/TautvydasDerzinskas/Thingport/blob/845ec0e8d6bc5f22a4a26c087610c93f3dfe67a3/frontend/src/hooks/useSelection.ts#L51-L95) | Toggle, range, select all, remove, merge and split. A widget can live inside a tabbed panel. | Reuse the interaction, add moving a selection as a unit and protect recovery panels. |
| [Fit](https://github.com/TautvydasDerzinskas/Thingport/blob/845ec0e8d6bc5f22a4a26c087610c93f3dfe67a3/frontend/src/pages/DashboardPage/DashboardGrid.tsx#L141-L168) and [measurement](https://github.com/TautvydasDerzinskas/Thingport/blob/845ec0e8d6bc5f22a4a26c087610c93f3dfe67a3/frontend/src/pages/DashboardPage/DashboardGrid.tsx#L345-L377) | Measure the active content, including overflow, for a short time after a request. Not a permanent auto-resize. | Measure once content settles. Bound long lists and never resize on every status update. |
| [Widget settings](https://github.com/TautvydasDerzinskas/Thingport/blob/845ec0e8d6bc5f22a4a26c087610c93f3dfe67a3/frontend/src/pages/DashboardPage/index.tsx#L441-L460) and [saving](https://github.com/TautvydasDerzinskas/Thingport/blob/845ec0e8d6bc5f22a4a26c087610c93f3dfe67a3/frontend/src/hooks/useDashboardConfig.ts#L60-L85) | Settings belong to a widget instance. Changes schedule a whole-config save to the [user account](https://github.com/TautvydasDerzinskas/Thingport/blob/845ec0e8d6bc5f22a4a26c087610c93f3dfe67a3/backend/src/routes/settings.ts#L1044-L1057) after 600 ms. | Use a draft and explicit Save in this browser. Cancel must not need a compensating write. |

### Editing a panel

In the reference DashboardGrid at 1200px, twelve columns leave 16px between cells. A three-column, two-row panel measures 288 × 144px. Dragging its lower-right corner down by one step makes the proposed height 224px. The grid paints every cell behind the panels and adds three empty rows at the bottom. Shrinking a panel reveals cells without changing the horizontal spacing or moving a separate background. Use the same grid tracks for those cells, the dashed proposed bounds and the saved rectangle.

DashboardPanel puts the selection mark, widget labels, gear and menu above a 2px blur. Its 2px dashed outline turns solid on selection. A short press selects; moving past the drag threshold must not toggle the panel on release. The visible corner is an 18px right angle inset 2px, with a 3px stroke. Expand only its hit target on touch. Keep ordinary vertical scrolling over the body on phones. A gear opens the current widget directly, even when other cards are selected. No instructional keyboard section is needed to use the shortcuts.

## Goals / Non-Goals

Give every routed page one source of placement. Keep one live copy of each active widget and one way to operate the printer. Reuse React, CSS Grid, pointer capture, dialogs and the domain controls. Only Home needs user layouts. The ten-widget limit belongs to Home, not to the page model. No plugin code, account sync, user-authored templates, new printer APIs or changes to the physical touchscreen.

## Decisions

### One renderer for every route

`DashboardPage → DashboardGrid → widget or block`. A template is data that names the blocks and their positions, not a component that can draw a different page. Keep the shared types, resolver, `DashboardPage` and `DashboardGrid` in `ui/src/dashboard/`. Keep each page's templates and registrations beside its feature. Use an exhaustive `Record<Route, …>` of page definitions or loaders, not another list of route strings. Keep Home and Updates available on entry and load the other definitions on demand. A shared registry must not import every tool into the startup bundle.

| Contract | Responsibility |
| --- | --- |
| `PageDefinition` | Route, title and actions, width and scroll policy, permitted block kinds, template selection by subpath and capability. Only `home` can supply editor commands and a layout preference store. |
| `LayoutTemplate` | Immutable grid rules and ordered placements keyed by stable block ID for each size and page variant. No JSX, callbacks or printer state in saved data. |
| `Block` | A registered widget, a bounded group of widget IDs or a named region such as a toolbar, list, status notice or workspace. Distinguish instance ID from kind. A group cannot contain another group. |
| `WidgetRegistry` | Map kinds to typed React components, availability, sizing, allowed settings and operations. Register by page using one contract. The Home catalog lists only its allowed widget kinds, never a route or arbitrary component. |
| `ResolvedLayout` | The single ordered set of visible blocks with their spans, sizing and reading order. Resolve a template against current route state, width and, only for Home, validated overrides or an in-memory draft. |

`DashboardPage` selects the definition for the effective route, binds the existing feature state once and passes the resolved layout to `DashboardGrid`. The grid owns sibling placement, spacing and responsive order. Use content-sized rows for forms and lists, a remaining-height region for a console or editor, and spans for adjacent regions. Home also permits explicit cell rectangles. These are sizing rules in the same grid, not page-specific renderers. Keep the same keyed children under one parent across size changes. Controls own their internal markup, scrolling within a table or editor, focus, form state, subscriptions, command checks and confirmations. The grid never sends commands or subscribes to telemetry to decide placement.

A full-width preview is a valid workspace. A block that calls a former screen to arrange all its siblings is not. For example, Settings declares its section list and active section separately. The grid decides whether they appear side by side or one at a time. A section still owns its fields. On Console, flipping the input changes the order of the input and output blocks without mounting another input or losing typed text.

### Route migration and acceptance map

| Route | Template regions and behavior to retain |
| --- | --- |
| `home` | Normal and Compact use the widgets below. Keep the job and filament positions through state changes. Only this page loads layout preferences and exposes Edit. |
| `files` | Root selector, browser and file actions, or a preview or configuration editor workspace. Keep encoded paths, lazy loading, large-file prompts, unsaved edits and return navigation. |
| `filaments` | Back action, notices, library search and actions, results and edit/import dialogs. Preserve the Box availability check and return to Home. |
| `control` | Tab selector, contextual actions and the active move, temperatures, outputs, macros or limits regions. Preserve command restrictions and holds. |
| `console` | Search and filters, output and command input. Preserve flip, scroll, command history and focus. Home's mini console cannot limit the full output. |
| `tune` | Homing status, available tabs, save notice and full, bed, probe or motion regions. Preserve the active calibration phase and camera visibility. |
| `history` | Available tabs, statistics and jobs, queue or timelapse. Preserve availability, filters and empty states. |
| `system` | Tab navigation and overview, services, logs or diagnostics regions. Keep requests tied to the active tool. |
| `settings` | Section navigation, Updates link, waiting state and selected section. Preserve the wide split, phone drill-down, Back and component availability. |
| `updates` | Waiting or reconnecting status, installation progress, release, boards and logs as applicable. Preserve warnings and access before normal printer readiness. |

The shell still resolves hash navigation, Box availability, startup and connection gates. Apply the Updates exception to **readiness**, not to rendering. Both a direct Updates link and navigation from Settings use the same page definition. A ready printer without a Box still resolves Filaments to Home. Keep navigation, global alerts, emergency stop, upload progress, the printer window and the uninstall takeover at shell level. They are not editable pages. Keep the existing route and subpath semantics, including Back and Forward. Do not retain a second route table to interpret links.

### Replacement boundary

Build the contracts and definitions, then switch the route host and remove the superseded composition in the same change. Remove `SCREENS` callbacks, the separate `UpdatesScreen` mount, the `cockpit` placement branch, Home's `twoColumns` JSX, `.deck-4`, `.half-cols` and obsolete column and stretch selectors. Move card-local rules still in use to their owners. Move shared camera hooks, types and rendering out of `screens/Home` and update Home, Tune and their tests. Preserve the shared readers and the existing `DONT_POWER_OFF` warning wherever consumed. Remove other replaced screen wrappers, imports and obsolete fixtures, not the domain actions they contained.

Do not ship a Home-only first release, a feature switch, an old-screen adapter, hidden duplicate trees or an exception for unedited, offline or invalid layouts. A failed preference read selects built-in data through the same resolver. A failed lazy load must not mount another renderer. Roll back by reverting the release, not by shipping two versions. Require the complete route map and the deletion checks in [tasks](tasks.md) before acceptance.

### Home views and widgets

Each Home widget represents one card position, even when the active card changes. A panel holds one widget or an ordered set of tabs. A view owns the panels, display settings and placement for each screen size. Switching views recalls the last saved version of that view. Reset replaces only the current view's draft, across all sizes, and can be undone.

- **Normal** describes the familiar arrangement in template data. On phones use Camera, Filament, Spoolman, Fans and lights, Toolhead, Temperatures, Print, Recent files, Macros and Console in that order. On tablets put the camera across both stacks. The left stack holds Filament, Spoolman, Toolhead, Print and Macros. The right holds Fans and lights, Temperatures, Recent files and Console. On desktops use four lanes. The camera spans the first two. Below it, put Filament and Spoolman in the first lane and Fans and lights in the second. The third holds Toolhead and Temperatures, the fourth Print, Recent files, Macros and Console. On desktops the last open card in each lane stretches to the bottom of the tallest lane, and Recent files takes the rows Print, Macros and Console leave in the fourth lane so Macros and Console stay at the bottom and its list scrolls. Preserve camera proportions and phone folds.
- **Compact** starts with the job and temperatures, then camera, filament, toolhead, fans and lights, Spoolman, Recent files and a Macros/Console tab group. On desktop give the first two panels a quarter each and the camera the other half. On tablet pair the first two above a full-width camera. On phones use that same reading order in one column. Show five recent files, not smaller text or touch targets.

| Widget | Availability and behavior |
| --- | --- |
| Print | One required position for `JobCard` or `ReadyCard`, including start stages, pause, runout, spool choice and power-loss recovery. |
| Filament | One required position for `BoxDeck` or `ExternalSpoolDeck` when applicable. Home owns the Box switch and slot actions. |
| Camera / Layers | Keep `CameraDeck`'s selected cameras, aspect ratio, printing fallback and large-file prompt. No camera and no job means no live card. |
| Spoolman | Respect the existing lazy integration check. Removing it never unlinks a spool. |
| Fans and lights | Keep the built-in tabs, power controls, label wrapping and effect visibility rules. |
| Toolhead | Keep jog, homing and per-print section state. Never treat a jog distance as a layout setting. |
| Temperatures | Keep heater controls, chart and history. No targets in the layout. |
| Recent files | Choose 5, 10 or 20 rows (Normal defaults to 20). Apply the same limit to loading space and loaded results. |
| Macros | Keep the existing categories, confirmations and fold choice. |
| Console | Use the existing mini console. Offer timestamps and a visible history limit of 50, 100 or 150 lines (default 150, timestamps off). Do not change the full Console. |

Only offer Settings for supported options. In groups choose the widget first. Validate before applying to the draft, let Cancel close just the form and refit the affected visible panel on Apply. Keep existing in-card preferences, including camera choices, output tabs and folds, with their current owners rather than creating duplicate settings. A group supplies its own heading instead of a second collapsed title inside the active tab.

### Home grid and placement

Both templates start with intrinsic heights, lane spans and optional stretch. The grid resolves those constraints using the available width after shell padding. Resolve the mounted cards to cell bounds before showing the editor. Use the same rectangles in normal use, Edit and Preview. Measure the live content, including folded headings, rather than substituting template row counts. Dormant widgets must not displace visible cards when these bounds are first saved. Opening Edit adds controls without changing placement or writing to storage. For a spatial change, use those bounds, apply the operation and store the resulting geometry only for the affected sizes. Cancel restores the prior constraints. Keep the starting measurements stable in Edit and Preview. On return to normal use, measure automatic cards again. A saved rectangle records placement, not a request to fix the height of every card. Only a height change or an explicit fit fixes that panel's rows. The fit Home runs after adding a widget or changing a display option keeps the panel automatic. Store only fixed heights, and reject a stored grid other than the automatic one. When automatic content grows or shrinks, preserve gaps relative to the preceding cards in the same tracks. An unavailable widget gives its rows to the cards below it and keeps its saved place for when it returns. A reset replaces that view's overrides with the built-in values on Save. Never make a separate layout from a second measurement tree.

Use integer cells `(x, y, width, height)` from the top left. Choose the grid from the measured Home content width as above, not the viewport. Draw dashed cells and three spare rows only while arranging. Determine minimum spans from the available grid width and each card's usable minimum in the approved mockup. A group takes the largest minimum of its members plus the tab strip. If space runs short, wrap controls and use full width rather than shrinking labels.

The usable minimum widths, measured on the live cards with English and Russian labels, are 263px for Toolhead, 230px for Print, Temperatures, Filament and Fans and lights, 260px for the camera, 240px for Console and 220px for the rest. At 263px Toolhead's X, Y and Z readout wraps Z onto its own row rather than clipping the numbers. Below 250px, and below 280px in Russian, heater and fan names end in an ellipsis and the Fans and Lights tabs wrap onto two lines. Nothing clips without an ellipsis. With a running, paused or interrupted print, the print actions, navigation, warnings and emergency stop stay on screen at 320px to 1728px, in Edit and out of it.

- Panel rectangles are per size. Panel membership, tab order and settings are shared across sizes of the same view. Use each built-in arrangement until the operator changes placement. After a wide edit, derive unedited smaller sizes in row, column, then stable ID order. Never overwrite an explicitly edited size. Changing size alone never writes a layout. Cancel an unfinished drag on rotation.
- When deriving a narrower layout, scale left and right edges proportionally, enforce minimums and keep panels inside the grid. Place in reading order, moving collisions down to the first free row. A phone uses vertical reorder and height only. A new panel takes the first free rectangle in each saved size, scanning rows from the left.
- Snap a move or resize to cells. Keep the starting canvas height available until release so shrinking a bottom card cannot scroll the pointer away from its starting row. Reserve the proposed rectangle or selection first. Swap two equal single panels at half overlap, otherwise push intersecting neighbors down in reading order. Preserve deliberate gaps elsewhere. A group moves by one common offset, never by resizing its members separately. On a phone, move the selected panels as an ordered block. Preview all displacement. Reject an impossible operation as a whole with a reason. Keep the focus and reading order consistent with the result.
- **Fit to content** keeps width and measures the active widget at that width without the editor controls or stretch. Include the heading, tabs, padding, borders and scrollable content exactly once. Use `ceil((height + 16) / 80)` rows (64px per row plus a 16px gap), clamped to the panel minimum and 40 rows. Fit on add, display-setting changes and explicit request. Wait for a non-placeholder measurement with a short, bounded observer, then disconnect. Keep the old size if unavailable. Fit a selection in one step, measuring each visible active widget separately. Explain unavailable measurements and leave the selection unchanged if any are missing. Cancel pending fits on a manual resize, undo, removal or exit. Repeated fit at the same width and content must be stable. Keep long bodies scrollable under their headings and never bury recovery actions in a clipped region.

### Editor commands

1. Outside Edit, put the view choice and Edit in one Home view menu in the top bar, shown only on Home, so Home's cards start directly below the top bar. Offer Edit only when editing can start. Show a row on the page only for an interrupted draft or a message to act on. Return focus to the menu after leaving Edit. Use the full Home content area for Edit and its preview, without hiding shell controls. Show the grid, active size, view, Add, reset, undo/redo when applicable, Save and Cancel. Keep actions reachable above mobile navigation. Do not cover the printer bar. Use the existing dialog and focus handling for settings and confirmations.
2. Tap a named panel selector or press Space or Enter to toggle it. Shift selects a range in reading order. Offer Select all and Clear, show the count and announce changes. Drag the panel to move the selection. The bottom-right corner resizes only that panel. Arrows move, Shift+arrows resize. Provide equivalent step buttons without dragging. On touch, capture the top grip or corner and allow scrolling over the body. Suppress the click after a drag.
3. The settings gear belongs to the active widget. Its dialog offers only that widget's choices, Reset settings and Done. Omit the gear when there are no options. The card menu fits, detaches or removes only its own contents. Put selection actions and view reset in the toolbar, never in a widget dialog. Offer only applicable group actions. Print and Filament can move and fit but cannot be removed or grouped. For a mixed selection hide removal and merge rather than silently acting on a subset. Confirm removal with the affected names. Keep options for re-addition. Remove an individual tab or a whole group by name. The catalog excludes widgets already present, including inactive tabs. After adding, scroll to the new panel and focus it. After a batch action clear selection and stay in Edit. If all applicable widgets are present, say so in the catalog.
4. Merge eligible panels into tabs at the first selected position in reading order. Drag a tab to reorder, transfer to another eligible panel or detach into free space. Offer the same actions from the menu. Split one or more groups back into individual panels. Drop empty groups and unwrap singletons. Update all affected sizes together. Switching tabs in use does not rearrange Home.
5. Record each committed gesture or command as one undo step, including displaced neighbors and automatic fitting. A new edit clears redo. Unlike the reference, which applies edits immediately, this history lasts only until Save or Discard. Escape closes the innermost menu or cancels a gesture before clearing selection or leaving. For dirty drafts, switching view, navigating away or cancelling offers Save, Discard or Keep editing. Restore focus to the initiating control or nearest surviving panel. Never intercept shortcuts in inputs.

### Printer state takes priority

Make card bodies inert in Edit. Put named handles and selection controls beside them, not around buttons. Guard file drops and keyboard handlers too. Do not enter with an active hold, pending command confirmation or unfinished control input. Keep live status, the top bar and warnings independent. A single action returns to operating the printer without losing the draft.

On print start, pause, runout, spool choice, recovery or a connection loss, cancel any pointer capture and pending fit, dismiss editor surfaces, suppress the trailing activation and suspend the draft. Reveal the saved operating view and bring the relevant alert and actions into view. Do not steal focus on every status update. Do not allow editing while paused, offline or awaiting an operator decision. A steady running print allows editing. Keep the toolbar focused on the layout, even during a print. On reconnect use the existing readiness checks and current job, never replay commands or automatically re-enter editing. After the interruption, offer Resume editing or Discard. Keep the draft in memory only.

Use stable widget keys and move the panel frame, not a cloned component. Never mount a live widget in the catalog, a drag image or a preset preview. Inactive tabs and removed cards must not keep camera streams, preview animations or card-only subscriptions running. Keep existing shared status, file and history readers. Preserve positions through transient disconnects. Skip unavailable content in the operating view without changing saved membership, and allow removal of a dormant optional widget in Edit.

### Saving and recovery

Only Home reads or writes layout preferences. Never take a route, editor permission or widget implementation from storage. Use a single versioned local record per browser origin with the active view and overrides for Normal and Compact. Store only widget IDs, groups, display options and per-size panel geometry. No camera URLs, file paths, commands or printer snapshots. Validate the version, known IDs, uniqueness, required panels, option ranges, integer bounds and non-overlap on read and before Save. Bound the number of widgets by the catalog and rows by what they can occupy. Reject invalid views independently, using that view's template. Use Normal if the active choice is unreadable. Never silently overwrite unreadable data while loading.

`ui/src/lib/browser.ts` currently swallows failed writes. Return a success flag from `saveLocal` without changing existing callers' fallback. Save one complete validated record before leaving Edit. On failure keep the draft and previous saved value. A view switch outside Edit persists only the active choice. If another tab changed the saved record during editing, offer to reload or explicitly overwrite rather than silently losing changes.

## Risks / Trade-offs

- Browser storage keeps operators independent across devices, but clearing site data loses customization. State the scope in the operator guide. Older UI builds ignore the new key, so rollback needs no printer migration.
- A stale measurement can overwrite a later edit. Associate it with the current panel, width and draft revision. Do not poll telemetry or rewrite geometry while loading or reconnecting.
- A dense view can hide a warning or move controls under a finger. Keep critical panels standalone, reserve space as data loads and verify the actual touch and keyboard paths with the existing fake printer before review.
