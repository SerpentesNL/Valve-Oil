# Spec Delta

## ADDED Requirements

### Requirement: Only Home offers two independently editable views
Valve Oil UI SHALL offer layout editing only on Home. Normal SHALL start with the familiar arrangement. Switching between Normal and Compact or resetting one SHALL NOT erase changes in the other or change any other page.

#### Scenario: Visit another page after editing Home
- **WHEN** an operator saves a different Home, then visits Files, Filaments with a Box, Control, Console, Tune, History, System, Settings or Updates
- **THEN** each page still offers its own tools without Home's layout controls, shortcuts or display limits
- **AND** returning to Home shows the saved view

#### Scenario: Follow a link into a tool
- **WHEN** an operator follows a direct link to a file preview, configuration editor, settings section or available tool tab and uses Back and Forward
- **THEN** each destination opens the requested item or section and the operator can return without losing the selected Home view

#### Scenario: Check an update during reconnection
- **WHEN** an operator opens Updates while the printer connection is down
- **THEN** the operator can see the available update progress or reconnection status without waiting for Home or opening its editor

#### Scenario: An operator chooses a starting point
- **WHEN** an operator opens Home for the first time and then chooses Compact
- **THEN** Home starts with the familiar arrangement for that screen size, then puts the job and temperatures first and offers Macros and Console as tabs

#### Scenario: Choose a view or start editing
- **WHEN** an operator opens Home outside Edit
- **THEN** the top bar offers a Home view menu with Normal, Compact and, when editing can start, Edit Home
- **AND** Home's cards start directly below the top bar, with no row of layout controls above them

#### Scenario: Leave the first edit without making a change
- **WHEN** an operator enters and exits Edit on a fresh or reset Normal view
- **THEN** the cards keep their order, folds and proportions at that screen size without restarting a visible camera

#### Scenario: Restore one view
- **WHEN** an operator customizes both views, resets Compact, saves and reloads
- **THEN** Compact opens with its original widgets and placement, and switching to Normal restores the operator's changes there

### Requirement: Home panels can be arranged and fitted
Home SHALL let operators move and resize panels, and fit a panel to its contents without overlapping or losing controls. Operators SHALL be able to do this with a pointer, by touch without dragging and with the keyboard. Home SHALL choose the grid automatically in both views and SHALL NOT offer controls for column count or spacing.

#### Scenario: The available width changes

- **WHEN** the Home container reaches 600px or 1100px, or shrinks below either threshold
- **THEN** Home uses one track below 600px, six from 600px and twelve from 1100px, with equal track widths, 16px gaps and 64px edit rows
- **AND** resizing alone does not save a layout

#### Scenario: Normal on a wide screen

- **WHEN** Home shows Normal at twelve tracks
- **THEN** the last open card in each lane reaches the bottom of the tallest lane
- **AND** Macros and Console sit at the bottom of the fourth lane and Recent files takes the rows between Print and Macros, scrolling its list when the files don't fit

#### Scenario: Resize only Console

- **WHEN** an operator enters Edit with Console folded or expanded
- **THEN** the panel frames retain their current sizes and positions relative to the grid
- **WHEN** the operator resizes only Console into free space
- **THEN** only Console changes size and every other visible panel keeps its rectangle through Preview, Save, reload and the next Edit
- **AND** undo restores the starting arrangement and redo restores the resize without changing the fold choice

#### Scenario: Change one panel while another is folded
- **WHEN** an operator folds QIDI Box, resizes Recent files or changes its row count, saves, reloads and expands QIDI Box
- **THEN** QIDI Box grows to fit its contents and shrinks again when the contents get shorter
- **AND** a manual height on another card and gaps left by the operator survive these changes

#### Scenario: Change Console's display options, then fold it
- **WHEN** an operator changes Console's timestamps or line count, saves and later folds Console
- **THEN** Console's panel shrinks to its heading, because only a manual resize or an explicit fit fixes a panel's height
- **AND** a widget added in Edit grows and shrinks with its contents in the same way

#### Scenario: A placed widget becomes unavailable
- **WHEN** a saved layout places the camera or Spoolman above other cards and that widget becomes unavailable
- **THEN** the cards below it move up into its rows instead of leaving an empty gap
- **AND** the widget returns to its saved place when it is available again

#### Scenario: A camera frame arrives during editing
- **WHEN** the first frame changes the camera aspect ratio after Edit opens
- **THEN** the panel frames and resize handles stay where they were in Edit and Preview, even before the first gesture
- **AND** the frame does not create an edit or a saved size

#### Scenario: Rearrange several panels
- **WHEN** an operator selects several panels and moves them over another panel
- **THEN** Home previews the result, keeps the selected panels together and makes room for them, or leaves the whole arrangement unchanged if the move cannot fit
- **AND** one undo reverses the whole move and one redo restores it

#### Scenario: Change screen size
- **WHEN** an operator narrows Home, reorders panels on a phone and returns to a wide screen
- **THEN** the phone shows one column in the chosen order, the wide placement is preserved and neither view needs sideways page scrolling

#### Scenario: Fit a panel after a manual resize
- **WHEN** an operator chooses Fit to content
- **THEN** the panel grows or shrinks in height to fit its current content at the chosen width, including its title and tabs
- **AND** a long list stays scrollable at the height limit, and later readings do not undo a manual resize

### Requirement: Home widgets can be added, grouped and configured
Home SHALL let operators add missing widgets, remove optional ones individually or together, combine eligible panels into tabs and separate them again. A widget SHALL offer only its applicable display settings, with a reset that affects only that widget.

#### Scenario: Remove and restore widgets
- **WHEN** an operator removes several optional panels and adds a missing widget back
- **THEN** it appears once in free space, is no longer offered for addition and has not lost its display choices
- **AND** removing a panel does not delete files, camera definitions, presets or printer configuration

#### Scenario: A selection contains a required widget
- **WHEN** an operator selects Print or Filament together with optional widgets
- **THEN** the operator can move them together but cannot remove them or combine them into tabs, and no part of the selection is silently changed

#### Scenario: Edit a widget within a panel
- **WHEN** an operator combines two panels, reorders the tabs, changes the number of recent files shown and splits the panel again
- **THEN** the new limit follows Recent files, the other widget keeps its settings and all files remain accessible in Files

#### Scenario: Settings depend on the widget
- **WHEN** an operator selects Console in a group and opens its settings
- **THEN** the operator can limit the messages shown on Home without changing the full Console
- **AND** a widget without display choices offers no empty settings form

#### Scenario: Equipment changes
- **WHEN** an integration becomes unavailable and later returns
- **THEN** Home restores its widget in the chosen place unless the operator removed it, without creating a duplicate or offering commands for unavailable equipment

### Requirement: Home edits are reversible and local
Home SHALL keep edits in a draft until Save. Cancel SHALL restore the last saved view. A save SHALL affect only this browser at this printer address and SHALL report a failure rather than claim success.

#### Scenario: Abandon a change
- **WHEN** an operator moves a panel, removes a widget and cancels editing
- **THEN** the previous positions, widgets, groups and display choices return together

#### Scenario: Arrange a card without changing another card's settings

- **WHEN** an operator enters Edit, drags a card or resizes it from its bottom-right corner
- **THEN** the panels and dashed empty cells share the same grid, the proposed bounds snap to it and only the inert content behind the controls is blurred
- **AND** opening a widget's settings affects only that widget, even with multiple panels selected
- **AND** the toolbar offers view reset directly, outside selection-wide actions

#### Scenario: Browser storage fails
- **WHEN** the browser refuses a save
- **THEN** the operator can retry or cancel without losing the previous saved view

#### Scenario: Another tab saves first
- **WHEN** a draft is based on a view that another tab has since changed
- **THEN** saving offers a choice between loading the newer change and explicitly replacing it

#### Scenario: Stored layout cannot be used
- **WHEN** Home cannot recognize a stored arrangement
- **THEN** Home opens the affected view with its built-in arrangement, or Normal if the choice is unreadable, and the operator can reset it without losing a valid other view or unrelated preferences

### Requirement: Arranging Home cannot operate the printer or hide recovery
Home SHALL keep the job and applicable filament controls reachable outside tab groups. Editing gestures SHALL NOT send commands or start uploads. Warnings, connection status and emergency stop SHALL remain independent of the editor.

#### Scenario: Interact with a control during editing
- **WHEN** an operator selects, drags or resizes a panel over a heater, jog control, macro, upload target or print action
- **THEN** only the arrangement can change, and leaving edit mode restores the existing controls, restrictions and confirmations

#### Scenario: Edit or preview the layout
- **WHEN** an operator edits or previews Home while the printer is idle or printing
- **THEN** the toolbar offers no shortcut to print controls

#### Scenario: A print needs attention
- **WHEN** a print starts or pauses, filament runs out, a spool choice is needed or power-loss recovery is offered during editing
- **THEN** Home suspends editing without saving, shows the current job or recovery offer and gives access to the applicable actions without requiring a layout decision
- **AND** the operator can resume the draft after the interruption or discard it

#### Scenario: Connection drops or a service restarts
- **WHEN** Klipper or Moonraker becomes unavailable during a print, a pause or between jobs and later reconnects
- **THEN** Home retains the arrangement, identifies stale status and keeps printer actions gated until ready
- **AND** the current state returns without replaying an action, losing the draft or resetting the view
