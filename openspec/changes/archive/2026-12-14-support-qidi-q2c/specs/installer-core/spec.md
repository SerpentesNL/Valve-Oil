## MODIFIED Requirements

### Requirement: QIDI Q2 support
The installer SHALL admit QIDI Q2 firmware `01.01.03.04` under firmware key `q2-01.01.03.04`, and the Q2C, a Q2 without the chamber heater, on firmware `01.01.03.04` under `q2c-01.01.03.04`, each with its stock snapshot, source-patch expectations, guarded-patch variants, and the Q2's macro folder. It SHALL apply firmware and host fixes built for other printers to a Q2 only where that Q2's hardware, firmware image, bootloader, or kernel is recognized for them.

#### Scenario: Q2 firmware selects the Q2 baseline
- **WHEN** installation starts on firmware `01.01.03.04` whose firmware manifest SOC file starts with `QD_Q2_SOC_`
- **THEN** the Q2 stock snapshot, the Q2 variant of every guarded patch, the Q2 `homing.py` source patch, and `installer/klipper/printers/q2/` are used
- **AND** a guarded patch with no Q2 variant leaves the Q2's value unchanged
- **AND** QIDI's Q2 `RESUME`, `PAUSE`, `CANCEL_PRINT`, `CUT_FILAMENT_1`, `MOVE_TO_TRASH`, `M106`, `M107`, `M84`, `homing_override`, `_lazy_home_inner`, `save_zoffset`, `set_zoffset`, `SHAPER_CALIBRATE`, `M603`, and `M604` are removed from `gcode_macro.cfg` by guarded deletions and provided by Valve Oil's macros and the Q2 compatibility file, its `filament_switch_sensor` is removed from `printer.cfg` as on the other printers, and uninstall puts them back

#### Scenario: Q2C firmware selects the Q2C baseline
- **WHEN** installation starts on firmware `01.01.03.04` whose firmware manifest SOC file starts with `QD_Q2C_SOC_`
- **THEN** the installer names the printer the QIDI Q2C, says it is community-supported, and uses the Q2C stock snapshot, the Q2C variant of every guarded patch, the Q2's `homing.py` source patch, and `installer/klipper/printers/q2/`
- **AND** the same QIDI macros and sensor are removed as on a Q2, and uninstall puts back the Q2C's own text
- **AND** QIDI's Q2C touchscreen app is patched for the same duties as the Q2's, its USB Boxes get `box.cfg` in the Q2's layout, and its THR and Boxes get the Q2's images
- **AND** what these specs require of the Q2 they require of the Q2C, except where it needs the chamber heater

#### Scenario: Pausing a print on a printer without a chamber heater
- **WHEN** a print pauses on a Q2C
- **THEN** it pauses as on a Q2, and saves no chamber target for resume, as QIDI's Q2C `PAUSE` does

#### Scenario: The Q2's camera entry streams
- **WHEN** Moonraker's camera entry on a Q2 is QIDI's, named `Qidi` where the other printers' is `qidi`, with QIDI's snapshot-polling viewer
- **THEN** install switches its viewer to the MJPEG stream, and uninstall puts QIDI's viewer back, as on the other printers

#### Scenario: Q2 on older firmware is refused
- **WHEN** an install over SSH or from a USB drive, or an automatic update, runs on a Q2 on firmware `01.01.03.02`, which the release doesn't list and QIDI's Q2 package mirror doesn't hold
- **THEN** nothing is installed and QIDI's firmware isn't updated
- **AND** the installer says the Q2 runs `01.01.03.02`, that the release supports `01.01.03.04` on it, and to update the printer to `01.01.03.04` with QIDI's update on its touchscreen first, then install Valve Oil again

#### Scenario: Q2 stock macro names the other printers' library provides
- **WHEN** the common macros, the project's Q2 slicer packs, or QIDI's Q2 macros call a stock macro name that the Q2's stock configuration does not define
- **THEN** the Q2 macro folder's compatibility file defines it, so no call reaches a name nothing defines

#### Scenario: Q2 tree holds every common macro file
- **WHEN** install or update builds the Q2's managed macro tree
- **THEN** every common macro file, the RFID and BOX485 modules included, is installed as on the other printers

#### Scenario: Q2 boards and host fixes
- **WHEN** install, update, or a firmware tool runs on a Q2
- **THEN** its THR gets the FIFO fix built from QIDI's `02.02.01.08` image, the image the Q2 package carries
- **AND** the mainboard is not read or flashed, and the mainboard firmware tool stops on it without touching it
- **AND** USB Boxes are not read or flashed, and `box-firmware.sh` stops on it without touching them
- **AND** zram modules load only on a kernel build declared for them

#### Scenario: Privileged steps where sudo refuses the printer user
- **WHEN** a process's first authentication finds that `sudo -v` refuses the printer user outright and QIDI's second account `mks` exists with an `sh`, `bash`, or `dash` login shell
- **THEN** every privileged step of that process runs as `su mks -c '<the same sudo -S -p "" command>'`, with `mks`'s password written to stdin twice, once for `su` and once for `sudo`, and never on a command line
- **AND** the password is QIDI's default for `mks`, and a run that can ask asks once, in a prompt that names `mks`, when the default is refused
- **AND** a run that can't ask, including the reboot units, which start as the printer user with a clean environment, uses the default and fails where it needs root when the default is refused
- **AND** when `mks`'s own `sudo` also refuses, or its login shell is another, the run fails saying so, without asking for a password
- **AND** on a printer where `sudo` accepts the printer user, or no `mks` account exists, every privileged step runs as `sudo -S -p "" <command>` with the printer user's password on stdin once, and `su` is never run

#### Scenario: Q2 Box motion keeps QIDI's values
- **WHEN** install, update, or idle automatic-update repair runs on a Q2
- **THEN** no Box motion release default is saved

#### Scenario: The Q2's Fluidd nginx site
- **WHEN** install or update runs on a Q2 whose Fluidd nginx site names `/home/mks/fluidd`
- **THEN** the site is served as on the other printers
- **AND** uninstall restores QIDI's site byte for byte

#### Scenario: Taps from the Printer screen card on the Q2
- **WHEN** a Q2's touchscreen advertises 800x480 over its 480x272 framebuffer
- **THEN** the Printer screen service writes each tap at its framebuffer pixel, so it lands where the viewer pressed

#### Scenario: The Q2's 480x272 touchscreen
- **WHEN** an install, update, or boot runs on a Q2
- **THEN** Valve Oil's boot logo and boot animation are shown shrunk, as The Q2's 480x272 boot screen describes, and QIDI's touchscreen app images are left as they are
- **AND** the installer's screens are drawn shrunk to fit it, as Install from a USB drive on the touchscreen and The touchscreen shows the install describe
