# Spec Delta

## MODIFIED Requirements

### Requirement: The VO screen's brightness and sleep are set from either UI
VO UI and the VO screen SHALL each set the VO screen's brightness (50% to 100%), its standby time (never, 5, 10, or 30 minutes), whether it may sleep during prints (default off), its screensaver, and whether sleeping turns off the case light (default on), kept on the printer, so a change made on either SHALL show on the other and SHALL hold across restarts, updates, and a reset of VO UI's preferences. A stored value out of range SHALL be used as the nearest allowed brightness, or as the clock.

#### Scenario: Brightness set in VO UI
- **WHEN** an operator changes the VO screen's brightness in VO UI
- **THEN** the VO screen's backlight changes to it, and the VO screen's own setting shows the new value

#### Scenario: Sleep set on the touchscreen
- **WHEN** an operator chooses a sleep time on the VO screen
- **THEN** VO UI shows that sleep time, and the VO screen shows its screensaver after that long without a touch between prints

#### Scenario: Screensaver set in VO UI
- **WHEN** an operator chooses Rain in VO UI
- **THEN** the VO screen's Settings shows Rain, and the VO screen shows Rain the next time it sleeps, or at once if it's asleep

#### Scenario: Preferences reset
- **WHEN** an operator resets VO UI's preferences in a browser
- **THEN** the VO screen's brightness, sleep time, and screensaver stay as they were

### Requirement: Nothing stays lit in one place
Every screensaver but Off and Custom image SHALL move or drift across the panel, so that no part of it stays in one place for more than a few minutes, and SHALL stay within the VO screen's CPU limits while it moves. Custom image SHALL stand still, as the operator chose it. Clock SHALL move its existing localized content diagonally with DVD-style reflections at the available area's edges, in steps of a few pixels at 4 frames per second, without increasing printer polling.

#### Scenario: Hours idle
- **WHEN** the clock shows for hours on an idle printer
- **THEN** its complete block moves diagonally at constant speed between edge reflections, remaining inside the screen padding rather than jumping once a minute

#### Scenario: A moving screensaver
- **WHEN** Logo, Rain, or Spools shows
- **THEN** only the parts that move are drawn again, once a second

#### Scenario: Clock within the idle budget
- **WHEN** the Clock screensaver shows on an idle printer
- **THEN** the VO screen uses under 1% of a CPU core, each frame redrawing only the pixels its text covers where it is and where it was

#### Scenario: Wake from the moving clock
- **WHEN** the operator touches the Clock screensaver
- **THEN** the screen wakes without activating the control beneath the touch, and the Clock animation deadline is removed

#### Scenario: Russian Clock and its preview
- **WHEN** Russian is selected and the Clock screensaver or its settings preview is rendered
- **THEN** heater labels and the wake hint are Russian while the printer name remains unchanged

## ADDED Requirements

### Requirement: The Custom image screensaver
The Custom image screensaver SHALL show a picture the operator chose in VO UI across the whole VO screen, with nothing over it. VO UI SHALL let the operator crop any picture the browser opens to the screen's shape and SHALL save it on the printer at the screen's size, where restarts and updates keep it. The VO screen SHALL offer Custom image once a picture is saved, and SHALL show the clock in its place when the picture is missing or unreadable.

#### Scenario: Choosing a picture
- **WHEN** an operator with no picture saved chooses Custom image in VO UI, picks a picture, and crops it
- **THEN** VO UI saves the cropped picture on the printer and chooses Custom image, and the VO screen offers Custom image on its screensaver page

#### Scenario: Sleeping on Custom image
- **WHEN** the screensaver is Custom image and the VO screen sleeps
- **THEN** it shows the operator's picture across the screen with nothing over it, and a picture replaced in VO UI meanwhile shows in its place

#### Scenario: The picture is gone
- **WHEN** the screensaver is Custom image and its picture has been deleted or can't be read
- **THEN** the VO screen shows the clock
