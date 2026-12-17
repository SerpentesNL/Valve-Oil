## REMOVED Requirements

### Requirement: Valve Oil's Klipper beside QIDI's
**Reason**: QIDI's Klipper is no longer a choice or a fallback on a printer with Valve Oil installed (#769).
**Migration**: "Valve Oil's Klipper is the only Klipper" carries the tree, launcher, reports, and uninstall, with the choice and fallback scenarios replaced.

## ADDED Requirements

### Requirement: Valve Oil's Klipper is the only Klipper
Normal install and update SHALL install the package's Klipper tree (`klipper/`, upstream Klipper v0.14 with QIDI's changes) as its own directory beside QIDI's untouched `~/klipper`, independently of optional OS optimization policy, and SHALL start it in place of QIDI's Klipper at every Klipper start while Valve Oil is installed. QIDI's Klipper SHALL NOT be offered as a choice, and SHALL run again only once uninstall has removed Valve Oil's.

#### Scenario: The tree is installed for supported firmware
- **WHEN** install or update runs on firmware listed under `system_optimizations.klipper_tree.qidi_modules` and QIDI's live compiled modules match that list
- **THEN** it stages the tree with the printer's overlay, every package extra module, QIDI's compiled modules (each copied from `~/klipper`, or linked from the tree it replaces when QIDI's file and that tree's copy both hold the pinned bytes), the prebuilt C helper library as the newest file in its directory, and the prebuilt Rust library `vo_klippy.so`, writes the tree's marker last, and moves it into place, keeping the replaced tree until the host transaction ends
- **AND** it compiles the tree's Python modules with Klipper's Python before moving it into place, so Klipper's first start on the tree doesn't, and a module that doesn't compile is left for Klipper to report
- **AND** it installs the launcher and the `klipper.service` drop-in that starts Klipper through it
- **AND** QIDI's `~/klipper` is left unchanged

#### Scenario: An earlier release's Klipper choice is dropped
- **WHEN** install or update finds `~/printer_data/.vo_klipper.json`, which earlier releases wrote for the operator's choice
- **THEN** it removes the file, and when the file chose QIDI's Klipper, or couldn't be read, its output says that Valve Oil's Klipper runs from the next Klipper start

#### Scenario: Compiled copies of the tree's own modules are passed over
- **WHEN** QIDI's `~/klipper/klippy` also holds an unlisted compiled module whose import name the tree has its own Python module for, such as `extras/heater_feng.cpython-39-aarch64-linux-gnu.so` beside the tree's `extras/heater_feng.py`
- **THEN** install, update, and the launcher's record of each start treat QIDI's modules as matching, whatever that file holds, and it isn't copied into the tree or named as not listed in the report
- **AND** an unlisted compiled module the tree has no module of its own for still counts as a difference

#### Scenario: Install refuses where Valve Oil's Klipper can't be installed
- **WHEN** install or update, an automatic one included, starts on firmware with no module list, with QIDI's live modules differing from the list, with `~/vo-klipper` existing without the package marker, or with `klipper.service` not starting Klipper as `~/klippy-env/bin/python $KLIPPER_ARGS`
- **THEN** it installs nothing, says why, and leaves the printer running what it ran
- **AND** it stops before it reads a board or backs up the configuration, except on an older firmware this release updates from, where the QIDI firmware update is started first as before and the install refuses only when that update doesn't start

#### Scenario: The hourly reconcile finds Valve Oil's Klipper can't be installed
- **WHEN** the reconcile of an installation finds the firmware without a module list, QIDI's live modules differing from it, or `klipper.service` changed
- **THEN** it says so in its log and leaves the installed tree, drop-in, and launcher as they are

#### Scenario: QIDI's modules that differ are reported for an issue
- **WHEN** install or update finds QIDI's live compiled modules differ from the list for a firmware that has one
- **THEN** before it refuses, it writes a report to Klipper's log folder naming the pinned modules missing or changed, the compiled modules not listed, and every compiled module found, each with its size and SHA-256
- **AND** the output names that report and gives a link to the printer-support issue form with the printer, firmware, printer details, and the differences filled in, asking the operator to attach the report
- **AND** a later install or update whose modules match, or on firmware without a list, removes the report

#### Scenario: Every Klipper start runs Valve Oil's Klipper
- **WHEN** Klipper starts through the launcher, during an install, a QIDI firmware update, or after starts that didn't reach ready included
- **THEN** it runs the package tree's `klippy.py` with QIDI's other arguments, and records the start, the starts in a row without a ready acknowledgement, and whether the tree, the firmware, or QIDI's compiled modules no longer match the tree's marker
- **AND** an error while recording still starts the package tree, and a tree whose `klippy.py` is gone fails to start rather than starting QIDI's Klipper

#### Scenario: Valve Oil's Klipper no longer matches what was installed
- **WHEN** Valve Oil's Klipper starts and the launcher recorded that its files, the firmware, or QIDI's compiled modules changed since it was installed
- **THEN** a printer warning says which, and to install Valve Oil again, until a start finds them matching
- **AND** `VO_KLIPPER` says the same, with the running version

#### Scenario: Macros reload without a restart
- **WHEN** `RELOAD_GCODE_MACROS` runs on Valve Oil's Klipper after macro files changed
- **THEN** every loaded macro whose G-code changed runs its new G-code from then on, keeping its variables' current values, and the console names those macros and any macros added or removed, which take a restart
- **AND** when a changed macro's template doesn't compile, the command fails naming it and no macro changes

#### Scenario: Resonance tests name running fans
- **WHEN** `SHAPER_CALIBRATE` or `TEST_RESONANCES` starts on Valve Oil's Klipper with a part, generic, heater, or temperature fan running
- **THEN** the console names those fans before the test moves, leaving out controller fans, which run whenever the motors are on

#### Scenario: Modules added to QIDI's Klipper load in Valve Oil's
- **WHEN** Valve Oil's Klipper loads a config section whose module its tree doesn't have, and QIDI's `~/klipper/klippy/extras` has a Python module or package of that name, linked or copied there by the operator or a third-party installer
- **THEN** it loads that module as one of its own extras, so the section loads as it does on QIDI's Klipper, across updates that replace the tree
- **AND** the tree's own modules are always used over QIDI's, and QIDI's compiled modules are never loaded from there

#### Scenario: Uninstall returns to QIDI's Klipper
- **WHEN** uninstall runs
- **THEN** it removes the drop-in first, then the launcher, then the tree and the status and acknowledgement files, and any choice or hold file an earlier release left, so QIDI's Klipper starts

#### Scenario: The tree's C helper library is reproducible
- **WHEN** `scripts/build_klipper_chelper.py` builds `klipper/klippy/chelper` with the printers' toolchain
- **THEN** the library and the digest of its sources match the package's pinned build
- **AND** the tree's prepared C declarations are the ones cffi makes from the declarations in `klippy/chelper/__init__.py`
- **AND** `scripts/build_vo_services.py` builds the tree's `vo_klippy.so` to the package's pinned build, linked against no shared library, and the tree's prepared C declarations include its functions

#### Scenario: Klipper starts without parsing its C declarations
- **WHEN** Valve Oil's Klipper opens its C helper library
- **THEN** it uses the prepared declarations when they record a digest of its current declarations, and parses the declarations as before when they don't or can't be loaded
