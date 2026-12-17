## MODIFIED Requirements

### Requirement: Install from a USB drive on the touchscreen
Each release SHALL publish one USB drive image that an operator extracts to a USB drive and starts from the touchscreen of any supported printer, without SSH or a network, from QIDI's app's offline update or from the VO screen. It SHALL run the package's install on the touchscreen with the same firmware gate, printer-state checks, backup, rollback, and firmware safeguards as an install started over SSH, and SHALL return the touchscreen to the VO screen, or to QIDI's app on a printer without Valve Oil, when the operator quits.

#### Scenario: First install from USB
- **WHEN** an operator starts the USB installer on a supported printer without Valve Oil and confirms the summary
- **THEN** the printer ends with the same installed state as an SSH install with the same answers, and the finish screen says what to do next

#### Scenario: Valve Oil takes the touchscreen when QIDI's app restarts
- **WHEN** QIDI's app has installed the drive's package and restarted
- **THEN** the touchscreen shows Valve Oil's starting screen within seconds, before the bundle is unpacked or Klipper is ready, and keeps showing Valve Oil's screens until the operator quits or the run ends
- **AND** QIDI's app starts again when the starting screen can't be drawn, or when the installer ends or never starts without having taken the app over

#### Scenario: Started from the VO screen
- **WHEN** an operator starts the USB installer from the VO screen
- **THEN** the drive's release runs the installer without QIDI's app or its package install, and QIDI's update folder is left as it was
- **AND** the touchscreen shows Valve Oil's starting screen from the moment the VO screen stops until the installer draws its own
- **AND** when the drive's bundle doesn't match its zip's pin, or the installer never takes the touchscreen over, nothing is installed, the VO screen starts again and says why, and the log is on the drive

#### Scenario: One drive for every printer
- **WHEN** the same drive is plugged into a Max 4, a Plus 5, a Smart 5, or a Q2
- **THEN** that printer's offline update page, and its VO screen, offer only the Valve Oil package for that printer

#### Scenario: The Q2's smaller touchscreen
- **WHEN** the USB installer runs on a Q2, whose framebuffer is 480x272
- **THEN** each screen is the 800x480 screen shrunk by 9/16 to 450x270 and centred, without QR codes, and a tap lands on the button drawn under it
- **AND** a screen left untouched for 10 minutes ends the session without choosing any of its buttons, changes nothing more, and returns the touchscreen to QIDI's app

#### Scenario: The installer's screen can't be used
- **WHEN** the installer's first screen can't be drawn with its buttons, or touches can't be read
- **THEN** the installer changes nothing, says why in its log on the drive, and returns the touchscreen to QIDI's app

#### Scenario: A touchscreen of another size
- **WHEN** the hand-off starts on a printer whose framebuffer is of a size or pixel format the screens aren't drawn for, such as a turned 272x480
- **THEN** the launcher stops before it grants sudo, unpacks the bundle, or starts the installer, and removes the hand-off package's record, the copied bundle, and the hand-off's status file
- **AND** its log on the drive gives the screen size, says to install over SSH, and says nothing was changed when the hand-off put the files of QIDI's update folder back, or that the folder was left empty when it didn't
- **AND** QIDI's app keeps the touchscreen

#### Scenario: Printer already has Valve Oil
- **WHEN** an operator starts the USB installer on a printer with Valve Oil installed
- **THEN** the first screen shows the installed version and the drive's version, and offers updating with the install's current settings

#### Scenario: Unsupported firmware or busy printer
- **WHEN** the printer's firmware is unsupported, a print is running or paused, or a heater has a target
- **THEN** the installer changes nothing in the package's managed state, says why on the touchscreen, and returns the touchscreen to the VO screen, or to QIDI's app on a printer without Valve Oil, when the operator quits

#### Scenario: Install finishes
- **WHEN** a USB install finishes
- **THEN** the log is on the drive before the finish screen shows, and the printer restarts when the drive is taken out or the operator chooses to restart with it in
- **AND** when the printer wouldn't start again, the touchscreen says it wasn't restarted and what was found, checks again when the operator taps Try again, and returns the touchscreen to the VO screen, or to QIDI's app on a printer without Valve Oil, without restarting when the operator quits

#### Scenario: Install stops
- **WHEN** a USB install stops with an error
- **THEN** the touchscreen names the step and the error, and says what the install left: nothing changed when it stopped before writing anything, everything put back when its rollback restored the files it wrote, or Valve Oil installed with the step left to run again when it stopped after its state was written

#### Scenario: Older supported firmware with no network
- **WHEN** a USB install runs on a printer whose QIDI firmware the release updates from and the printer has no network
- **THEN** the QIDI firmware update uses the package on the drive once it matches the pinned size and SHA-256, and the install continues as it would after a downloaded update

#### Scenario: A board is not admitted
- **WHEN** a new install from USB finds a board the release does not admit
- **THEN** nothing is installed, and the touchscreen names the board and, on the other printers, shows the printer-support issue link, filled in as an SSH install's is, as a code a phone can scan
- **AND** on the Q2, which shows no code, it says the link is in the log on the drive

#### Scenario: A touchscreen the screens are drawn for
- **WHEN** the USB installer starts on a touchscreen of 800x480, upright or turned, or on the Q2's 480x272
- **THEN** it runs there, and on the Q2's the screens are shrunk to fit

#### Scenario: Older firmware the release doesn't update from
- **WHEN** the USB installer starts on a printer whose QIDI firmware is older than the printer's target firmware and isn't one the release lists, such as a Q2 on `01.01.03.02`, whether or not QIDI's Offline Update emptied the update folder
- **THEN** nothing is installed, and the touchscreen names the firmware the printer runs and the firmware the release supports on it, and says to update the printer to the target firmware with QIDI's update first, then run the drive again
