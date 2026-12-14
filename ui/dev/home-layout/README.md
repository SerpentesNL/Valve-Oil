# Home layout study

A development-only, dark-theme study of Normal, Compact and Edit Home. It uses Valve Oil's React 19, TypeScript, shared stylesheet, Montserrat, Lucide icons, `Dialog` and pure `Spool` drawing. It has no printer connection or production entry point.

## Open

From `ui/`, after `npm ci --prefer-offline --no-audit` when needed:

```sh
VO_PRINTER=http://127.0.0.1:1 npm run dev -- --host 127.0.0.1 --port 5199 --strictPort
```

Open `/dev/home-layout/` on that server. No fake Moonraker is needed for the study. Use a free local port if 5199 is occupied. No new dependency or package-script change is required.

Useful starting points:

- `/dev/home-layout/` opens Normal.
- `/dev/home-layout/?view=compact` opens Compact.
- `/dev/home-layout/?view=compact&edit=1` opens the editor sample.
- `/dev/home-layout/?view=normal&state=paused&long=1` opens a paused job with long labels.
- `state=recovery` and `state=offline` open the other attention samples.

Resize the actual browser viewport. The study does not scale a desktop canvas into a phone. Expand **Home layout study** to choose a sample state, loading or empty data, long labels and panel measurements. These controls belong to the development harness, not to the proposed product UI.

## User and task

The operator watches a print, chooses which information comes first and adjusts Home without operating the printer accidentally. The developer uses this study to inspect that reading order, discover the editing controls and check the room each card needs.

The current-state evidence is Home at commit `0a83a2d6408634543d592f9701fd2080b3efef1a`, specifically `Home.tsx`, `home-deck/deck.css`, the card implementations and the shell in `App.tsx`. The proposed arrangement follows `openspec/changes/arrange-vo-ui-home-screen/design.md`. This is a design study, not a user-research result or upstream maintainer approval.

| Stage | Operator action | Visible response | Recovery |
| --- | --- | --- | --- |
| Watch | Open Home, choose Normal or Compact | One layout and one copy of each shown panel | Each view keeps its own sample changes |
| Arrange | Enter Edit and select named panels | Selection, panel controls and inert card bodies | Clear, Undo, Redo and Cancel |
| Adjust | Move up/down, add height, fit, change a display option | The same visible fixture tree reflows | Settings Cancel leaves the draft unchanged |
| Review | Open Preview | The draft without selection controls, still inert | Back to editor |
| Finish | Save or Cancel | Save keeps the sample until reload; dirty Cancel asks | Save, Discard changes or Keep editing |
| Attend | Select pause, recovery or offline in the harness | Editing is suspended, the saved layout and Print are revealed | After the printing sample returns, Resume editing or Discard draft |

Keyboard selection uses native buttons. Space or Enter toggles a selector, Shift-click selects a range, Up/Down moves a selection and Shift+Up/Down changes one panel's extra height. The same operations have buttons. The phone and tablet footer opens Panel controls without scrolling to the end of Home. Print controls is always available in the editor footer. Emergency stop and navigation remain outside the scrollable Home region.

## Placement

The breakpoints are viewport widths, as in the original Home. Actual placement uses the content width after the rail, padding and scrollbar. Normal has 14px gaps. Compact has 8px gaps, not smaller type or smaller editor touch targets.

| Size | Normal | Compact |
| --- | --- | --- |
| Below 768px | Camera, Filament, Spoolman, Fans and lights, Toolhead, Temperatures, Print, Recent files, Macros, Console | Print, Temperatures, Camera, Filament, Toolhead, Fans and lights, Spoolman, Recent files, Macros + Console |
| 768px to below 100rem | Camera across both lanes. Left stack has Filament, Spoolman, Toolhead, Print, Macros. Right has Fans and lights, Temperatures, Recent files, Console | Print and Temperatures side by side, then full-width Camera. Left stack has Filament, Fans and lights, Recent files. Right has Toolhead, Spoolman, Macros + Console |
| From 100rem | Camera spans lanes 1–2. Under it, Filament then Spoolman in lane 1, Fans and lights in lane 2. Toolhead then Temperatures in lane 3. Print, Recent files, Macros, Console in lane 4 | Lane 1 has Print, Filament, Recent files. Lane 2 has Temperatures, Toolhead, Macros + Console. Camera spans lanes 3–4 above Fans and lights and Spoolman |

Normal preserves the original desktop lane weights `1 / 1 / 1.05 / 1`. Unfolded final cards stretch to the longest stack; folded Console does not stretch. Macros and Console begin folded in Normal. The optional card folds are available on phones. Print and Camera are not fold buttons.

The desktop inspector is 296px wide, outside the panel grid. If its presence leaves less than four useful 272px panels plus gaps, the study uses two panel lanes. The phone and tablet use the footer's Panel controls dialog instead of squeezing a permanent inspector beside the cards. Safe-area insets and footer height are outside Home's scroll area.

## Normal compared with the source

The source was viewed with the repository's unmodified fake Moonraker in its printing scenario, isolated on loopback. The comparison covers 390×844, 900×1200 and 1728×1240. `verification.json` records the measured bounds.

| Viewport | Source Camera | Normal Camera | Source and Normal lane widths |
| --- | --- | --- | --- |
| 390×844 | 347×265px | 347×266px | 347px |
| 900×1200 | 761×500px | 761×500px | 374px |
| 1728×1240 | 778×588px | 778×589px | 382 / 382 / 401 / 382px |

The one-pixel camera difference comes from rounding the measured grid rows. Camera keeps a 4:3 fixture viewport, with its illustration contained rather than stretched. Below 100rem its image viewport stops at `min(55vh, 480px)`, as the source does. A production camera must continue using its own configured ratio, not this fixture's 4:3 constant.

Normal matches the source's positions, breakpoint behavior, camera proportions, column widths and default folds. It is **not** a pixel-perfect replacement for every card body. The study adds a view toolbar and a development strip, so its cards start lower. Its fixture bodies use larger sample controls and shortened content. For example, at 390px the source Print is 347×382px and the sample is 347×373px. The source Box is taller than the sample. The study shows Spoolman to reserve its position, while the comparison fake has no connected Spoolman integration. Lower cards therefore have different vertical coordinates.

The study retains the heater table and mini history graphs from the Temperatures card. Keep the real card in production. Do not copy fixture readings, chart traces, body heights, action eligibility or the sample navigation into it.

## Useful minimums

**272px is the tested lower bound for an expanded panel in this study.** It is a fallback floor, not the preferred desktop width. The 320px browser viewport leaves 277px after phone padding and a classic scrollbar. A separate 315px probe gives exactly 272px. Do not reserve only a fraction of that width for a heater target, file action or protected panel. Use a full-width panel or fewer lanes instead.

The following expanded heights are measured at 272px with the long-label fixture. They include the heading, padding and borders once, but not editor selectors or the optional measurement label. They are conservative space budgets for these examples, **not immutable production min-heights**. Production must measure its real content at the current width. More Box units, heaters, recovery choices, larger text or translations can need more space. Never use these values as `max-height` on Print or Filament.

| Panel | Width floor | Expanded height budget | Reflow and overflow policy |
| --- | --- | --- | --- |
| Camera / Layers | 272px | 209px at 4:3 | Keep ratio. Overlay choices do not add another title row. No crop or distortion |
| Filament | 272px | 683px | Two Box examples. Material name and actions wrap. Four spool positions stay in one readable row. Additional Boxes grow vertically |
| Spoolman | 272px | 184px | Material name wraps, remaining mass stays together. No layout action unlinks a spool |
| Fans and lights | 272px | 562px | Quick actions wrap before tabs. Fan labels wrap beside their percentage; slider stays below the label |
| Toolhead | 272px | 299px folded sections | Position readout stays three columns. Opening Tune grows the body. Full movement/jog minimums must be measured on the real ToolheadCard |
| Temperatures | 272px | 663px | Heater name wraps; current and target retain their own columns. Sample history column appears only with 360px of inner table width. Sensor groups wrap to one column |
| Print | 272px | 481px printing, 553px paused, 573px recovery | Filename uses the source's two-line clamp and retains the complete accessible text and title. Actions wrap in reading order. Alert and recovery actions grow the card and never scroll inside a clipped body |
| Recent files | 272px | 414px for Normal; 394px for Compact | File names truncate within a bounded list and keep their full text in the DOM. Normal starts with 20 rows, Compact with 5. Each fixture row is 64px. List body is bounded at 340px and has its own keyboard-accessible scroll |
| Macros | 272px | 294px | Long macro names and action rows wrap. Normal starts folded at 74px in this study |
| Console | 272px | 399px | Output scrolls independently; command input and send affordance stay below it. Normal starts folded at 74px in this study |
| Macros + Console | 272px | 450px for the larger member | Use the larger active-body requirement plus the 51px tab strip. Do not count two card headings. Changing tabs does not change membership |

The generic source's folded heights are smaller, 59px for Macros and 52px for Console in the comparison. The study's 74px folded height reserves its larger title affordance. Do not replace the source's folds with these fixture heights.

For the proposed 32px-row editor, convert a settled outer content height `H` to `ceil((H + gap) / (32 + gap))` rows. The resulting outer height is `rows * 32 + (rows - 1) * gap`. Resolve minimum width spans from the available grid width, not the browser width. For `C` tracks and gap `g`, one track is `(availableWidth - (C - 1) * g) / C`, and the minimum span is `ceil((minimumWidth + g) / (trackWidth + g))`.

The study's `layout.ts` measures one fixture tree and places built-in lanes with integer-pixel grid rows. It is not the production 12/6/1-track resolver. Its Move commands demonstrate reading-order changes, and its height buttons add 32px of space. Fit removes that extra space. The real editor must use its shared geometry model, collision rules, per-size history and bounded one-shot fitting. Do not import this study into `src/`.

## What the sample does and does not do

Working presentation interactions include view choice, folds, camera/layer and fan/light tabs, named selection, range selection, step movement, extra height, fit, undo/redo, grid gap, display settings, remove/re-add, preview, reset, dirty cancellation and pause interruption. Print and Filament cannot be removed. The catalog excludes present widgets, including inactive group members. Removing and re-adding Recent files keeps its row limit.

Save deliberately stays in memory. Reload restores the fixtures. Storage failures, concurrent tabs, pointer drag/resize, arbitrary merge/split/transfer, changing track counts, start-stage/runout/spool-choice variants, connection protocols and printer confirmations are not implemented here. They belong to the real editor, domain cards and integration tests. Console renders a bounded illustrative excerpt even when 50/100/150 lines is selected. It does not pretend to be a command terminal.

The pause, recovery and offline controls select visual fixtures only. They do not model printer state machines. No button sends a command or upload. `inert` covers fixture bodies in Edit and Preview; selection controls are separate siblings. Offline samples show stale status and no job actions. An interruption reveals Print after the measured lanes settle, so the first rough placement cannot leave its actions below the viewport. It does not automatically reopen editing afterward.

The shell navigation is visible and keyboard reachable. Home returns to the layout; More lists the remaining entries. Other destinations are explicitly outside this study. The ten-route migration still belongs to the production task. Nothing here confirms maintainer approval or marks OpenSpec tasks complete.

## Checks

From `ui/`:

```sh
./node_modules/.bin/tsc --noEmit -p dev/home-layout/tsconfig.json
./node_modules/.bin/vitest run --config dev/home-layout/vitest.config.ts --maxWorkers=2
npm test -- --maxWorkers=2
npm run build
```

The dedicated TypeScript and Vitest configs are needed because the app's normal configs include `src/`, not development mockups. The standard production build does not publish this page. `verification.json` contains the browser measurements and interaction assertions. The task's evidence attachment contains the actual screenshots.

The browser checks use Chromium and synthesized keyboard/touch input on local loopback. They do not establish Safari behavior, physical-device gestures, VoiceOver/TalkBack conformance, printer safety or camera subscription lifecycles. Recheck those on the integrated production implementation within its own test boundary.

## Assets

`camera.png` is a cropped printer illustration, not a camera image. The planter thumbnail is the repository's existing `dev/vo-screen/thumb-planter.svg`. The oil-can mark, font, icons and pure spool drawing are existing Valve Oil assets and components. No external image service or third-party dashboard code is used.
