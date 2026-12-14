# Proposal

## Why

[Issue #703](https://github.com/thelegendtubaguy/Valve-Oil/issues/703) asks to move information on Home. An operator watching a print may want the job and temperatures first on a phone but a large camera beside the controls on a desktop. Today Home chooses those positions. Folding a card does not move it or make room for a different one.

The ten browser routes each arrange their own content. Keeping the fixed Home for first use and adding a grid for edited views would force two implementations to agree on where controls belong after a save, reset or screen size change.

## What Changes

- Use `DashboardPage → DashboardGrid → widgets and blocks` on all ten web routes. A template describes each arrangement. Replace screen-specific placement rather than wrapping the existing screens or keeping a second renderer in reserve.
- Only Home offers layout editing. Keep the other nine pages under application control, including file previews, settings sections and Updates while the printer reconnects.

- Offer two editable views. The Normal template reproduces today's arrangement by default. Compact puts the job and temperatures first and groups secondary tools into tabs. Keep each view's changes separately.
- Let operators move and resize panels on an automatic grid, fit their height to content, add or remove widgets and edit the display options a widget supports.
- Support selection, group moves, merging into tabs, splitting, undo and redo with a mouse, touch or keyboard. Preview changes before saving them in this browser.
- Keep print status and recovery available in every view. Editing Home must never operate the printer.

The [Thingport dashboard](https://github.com/TautvydasDerzinskas/Thingport/blob/845ec0e8d6bc5f22a4a26c087610c93f3dfe67a3/docs/features/dashboard.md#make-it-your-own) is the interaction reference. Home uses Valve Oil's own widgets, not third-party scripts or a general dashboard service. The VO touchscreen has a fixed physical layout, so the browser editor does not change it. Printer actions stay the same on both surfaces.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `valve-oil-ui`: one layout model across the web UI, with independent Home views and the existing navigation and printer actions on every screen.

## Impact

The implementation affects `ui/src/App.tsx`, all routes under `ui/src/screens/`, shared dashboard components and page definitions, Home cards, browser preferences, translations, UI tests, `docs/valve-oil-ui.md` and the changelog. It needs no new printer API or shared setting. The [design](design.md) and [implementation plan](tasks.md) start with a dark-theme mockup for maintainer approval. This proposal changes no running UI.
