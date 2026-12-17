## MODIFIED Requirements

### Requirement: A power cut leaves the printer able to start and update
A power cut at any point of an install, update, automatic update, Update now, USB drive install, restore, uninstall, name migration, or QIDI firmware update SHALL leave a printer that starts, keeps the operator's data, and finishes the next run or refuses it with a documented recovery. `~/valve-oil` SHALL always hold one whole release.

#### Scenario: Power is cut during a run
- **WHEN** the printer loses power at any point of a lifecycle run, including before data it wrote reached storage, and starts again
- **THEN** Klipper starts with the configuration on disk, Valve Oil's macros load wherever `printer.cfg` includes them, Moonraker starts, and the touchscreen shows the VO screen, or QIDI's app on a printer without it
- **AND** saved variables, the `SAVE_CONFIG` block, the operator's own config files and links, and Box slot data are kept
- **AND** the next install, update, uninstall, or restore finishes, or refuses naming a documented recovery that finishes

#### Scenario: Power is cut while a release is put in place
- **WHEN** an automatic update, Update now, `install-latest.sh`, the USB launcher, or an install from another folder is putting a release in `~/valve-oil` and the printer loses power
- **THEN** `~/valve-oil` holds the earlier release or the new one, whole, after the printer starts again
- **AND** the update check, Update now, install, and uninstall run from it as before

#### Scenario: A command fails partway
- **WHEN** a command a lifecycle run starts fails
- **THEN** the run ends with the printer starting as above, and reports what it left undone
