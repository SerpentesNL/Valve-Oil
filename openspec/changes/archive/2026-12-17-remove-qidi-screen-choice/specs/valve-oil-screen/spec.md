## REMOVED Requirements

### Requirement: One touchscreen app at a time, chosen by the operator
**Reason**: QIDI's app is no longer a choice while Valve Oil is installed (issue #770). The VO screen is the touchscreen app, and the fallback screen stands in for it when it can't run.
**Migration**: An install or update moves a printer that kept QIDI's app to the VO screen and says so. Uninstalling Valve Oil gives the touchscreen back to QIDI's app.

## ADDED Requirements

### Requirement: The VO screen is the touchscreen app
While Valve Oil is installed, the VO screen SHALL be the touchscreen app, and QIDI's app SHALL NOT run, whatever starts it. Nothing SHALL offer QIDI's app in its place, and the VO screen SHALL stay across reboots, updates, and power cuts. An install or update SHALL move a printer that kept QIDI's app to the VO screen and say so, and SHALL refuse a touchscreen other than 800x480 or 480x272, upright or turned, before it changes anything.

#### Scenario: Installed
- **WHEN** an install finishes and the printer reboots
- **THEN** the touchscreen shows the VO screen, QIDI's app is on the printer but not running, and the install asked nothing about the touchscreen

#### Scenario: A touchscreen of another size
- **WHEN** an install or update, from SSH, Update now, a USB drive, or an automatic update, finds a touchscreen that is neither 800x480 nor 480x272
- **THEN** it stops before it reads a board or updates QIDI firmware, says the VO screen can't draw on the touchscreen and gives its size, and changes nothing
- **AND** a touchscreen whose size can't be read doesn't stop it

#### Scenario: Updated from a release that kept QIDI's app
- **WHEN** a printer an earlier release left on QIDI's app updates, over SSH, from Update now, from a USB drive, or as an automatic update
- **THEN** the summary and the run say the VO screen takes the place of QIDI's app, and the VO screen takes the touchscreen when the update ends, never while a print is running, paused, or starting

#### Scenario: QIDI's app is started
- **WHEN** something starts or restarts QIDI's app, such as Fluidd's service control or a QIDI firmware update
- **THEN** QIDI's app does not start, and the VO screen or the fallback screen keeps the touchscreen

#### Scenario: Asked to keep QIDI's app
- **WHEN** an install is run with `--keep-stock-screen`
- **THEN** it stops before it changes anything and says that uninstalling Valve Oil gives the touchscreen back to QIDI's app

#### Scenario: Uninstall
- **WHEN** Valve Oil is uninstalled from SSH, VO UI, or the VO screen, with the VO screen or the fallback screen on the touchscreen
- **THEN** QIDI's app takes the touchscreen once the uninstall has finished its other work, and no VO screen service or fallback screen remains

## MODIFIED Requirements

### Requirement: The touchscreen is never left blank
When the VO screen can't run, a fallback screen SHALL take the touchscreen until the next boot or until VO UI's Try again starts the VO screen. It SHALL say the VO screen stopped, show its last error, and say to open VO UI at the printer's address or restart the printer. VO UI SHALL say why the VO screen failed and offer Try again only then. During QIDI firmware updates and board flashes the update's progress screen SHALL own the touchscreen, and the screen it replaced SHALL return after.

#### Scenario: The VO screen keeps failing
- **WHEN** the VO screen fails to start repeatedly, or doesn't support the printer's panel
- **THEN** the touchscreen shows the fallback screen with the VO screen's last error and VO UI's address, QIDI's app doesn't start, and VO UI shows the failure with the error and Try again

#### Scenario: Try again
- **WHEN** an operator taps Try again in VO UI while no print is running, paused, or starting
- **THEN** the VO screen starts again, and the fallback screen comes back if it fails again
- **AND** during a print, or while an install, update, or QIDI firmware update is in progress, Try again is refused with the reason and the fallback screen stays

#### Scenario: The next boot
- **WHEN** the printer restarts after the fallback screen took the touchscreen
- **THEN** the VO screen starts again

#### Scenario: Firmware work
- **WHEN** Valve Oil installs a QIDI firmware update or flashes a board while the VO screen or the fallback screen is on the touchscreen
- **THEN** it stops before the progress screen is drawn, takes no touches meanwhile, and starts again when the work ends

### Requirement: System actions go through Valve Oil's status service
The VO screen SHALL offer Valve Oil updates, update checks, uninstall, Wi-Fi, and the USB installer only through status-service actions, with VO UI's refusals and progress. The VO screen SHALL run no system commands itself and SHALL NOT run as root. Settings SHALL stop asking the status service for Valve Oil's status once the VO screen has gone its sleep time without a touch, whether it slept or a print kept it lit, and SHALL ask again at the next touch.

#### Scenario: Update from the VO screen
- **WHEN** an operator starts a Valve Oil update from the VO screen
- **THEN** the update runs as it would from VO UI, and both show its progress and result

#### Scenario: USB install from the VO screen
- **WHEN** an operator starts the USB installer from the VO screen
- **THEN** the status service starts it, and VO UI shows the install's progress and result as for an install started from QIDI's offline update

#### Scenario: Settings left open through a print
- **WHEN** Settings is left open during a print and nobody touches the VO screen for longer than its sleep time
- **THEN** the VO screen stops asking the status service for Valve Oil's status until the next touch, which asks at once
