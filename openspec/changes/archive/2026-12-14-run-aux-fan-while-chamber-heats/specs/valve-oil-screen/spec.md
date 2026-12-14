## ADDED Requirements

### Requirement: Chamber auxiliary fan setting on the touchscreen
Settings → Printer on the VO screen SHALL offer `vo_chamber_heat_aux_fan` as a row of choices, Off, 25, 50, 75, and 100%, on the printers where VO UI's Settings → Printer offers it, saved with VO UI's command while Klipper is ready.

#### Scenario: Choosing a speed
- **WHEN** an operator picks 75% for the auxiliary fan while the chamber heats on the VO screen
- **THEN** the printer saves the same variable as from VO UI, and VO UI shows 75%

## MODIFIED Requirements

### Requirement: The VO screen looks like VO UI
The VO screen SHALL use VO UI's dark theme: its colors, type, spacing, corner radii, and components, and the same layout for a thing both show. Each screen SHALL fit and stay readable and tappable on every supported printer's panel, including the smaller glass of the Plus 5 and Smart 5. Settings → Screen SHALL show Language as a full-width row below Brightness. Settings → Screen and Printer SHALL scroll every lower row into the 800×480 content viewport without leaving hidden controls tappable.

#### Scenario: The same thing in both UIs
- **WHEN** an operator looks at a Box slot, a heater, or the print card on the VO screen and in VO UI
- **THEN** both show it with the same colors, type, and layout

#### Scenario: Smaller glass
- **WHEN** the VO screen runs on a Smart 5
- **THEN** every screen fits its panel, its text is readable, and its buttons are large enough to tap with a finger

#### Scenario: Scrolling in Settings
- **WHEN** an operator swipes through Screen, Printer, Time zone or Timelapse in Settings
- **THEN** the rows scroll without a scrollbar, as in Files
- **AND** while more Time zone or Timelapse rows lie below, the last shown row fades into the card

#### Scenario: Language row and lower Screen settings
- **WHEN** an operator opens Settings → Screen on the 800×480 panel
- **THEN** Language is a full-width row below Brightness, and a drag reveals every lower Screen setting, warning, printer-name control, and accent swatch without exposing touch targets outside the visible content area

#### Scenario: Lower Printer settings
- **WHEN** an operator opens Settings → Printer on a printer with a chamber heater, a Box, the load alert, and the timelapse, in English or Russian
- **THEN** a drag reveals Timelapse and every other row without exposing touch targets outside the visible content area, and the tune list over the rows doesn't scroll them

#### Scenario: Russian action and status labels fit their controls
- **WHEN** Russian is selected on Box, movement, idle, printing, paused, resuming, finished or object-exclusion screens
- **THEN** tag-reading, all-axis homing, repeat-print and resume controls keep their complete labels and icons inside their bounds with readable spacing, object statuses do not overlap exclusion controls, and main and auxiliary fan readings remain inside their tile without truncation or smaller type
- **AND** homing is named «Базирование», distinct from navigation «Главная», while commands, enabled states and confirmation behavior remain unchanged
