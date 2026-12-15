## ADDED Requirements

### Requirement: The installer's link to QIDI's filament files is removed
Install and update SHALL remove the `config/qidi_filament_config` link that earlier releases created, only while it still points at QIDI's filament directory, and SHALL put back an operator's own link that an earlier release removed for overlapping it. Config backups SHALL neither follow nor archive either link.

#### Scenario: Update from a release with the link
- **WHEN** Valve Oil is updated on a printer with the installer's `config/qidi_filament_config` link
- **THEN** the link is gone and Fluidd's configuration files no longer list QIDI's filament files

#### Scenario: Operator-replaced entry
- **WHEN** `config/qidi_filament_config` is anything other than the installer's link
- **THEN** it is left unchanged

## MODIFIED Requirements

### Requirement: Recoverable Fluidd QIDI Box filament display
Fluidd SHALL display and edit QIDI Box slots the way QIDI firmware `01.01.07.01` stores and resolves them, independently of optional OS optimization policy. While QIDI's bundled Fluidd is served, normal install and update SHALL provide this by patching the recognized bundle, retaining the original bundle and preserving unrecognized or operator-modified bundles.

#### Scenario: Box slots show the firmware's resolved filament
- **WHEN** Fluidd is connected to firmware that exposes `box485` and `multi_color_controller` slot information
- **THEN** each Box slot shows the filament name, vendor, and color the firmware resolved for that slot, including for saved IDs such as `QFA90`, RGB colors such as `["228332"]`, and stale numeric IDs
- **AND** an unknown filament ID displays as its ID

#### Scenario: Box pickers save firmware filament IDs and RGB colors
- **WHEN** an operator edits a slot in Fluidd on that firmware
- **THEN** the vendor picker lists the filament library's brands and the filament picker lists the selected brand's filaments, including the operator's own
- **AND** while QIDI's bundled Fluidd is served, the pickers list the filaments QIDI's firmware ships
- **AND** choosing a filament saves its `QF` ID as a string, choosing a vendor saves that vendor's filament of the current type or its first filament, and choosing a color saves a one-element RGB list
- **AND** `vendor_slotN` is not written

#### Scenario: Box buttons use the firmware's Box commands
- **WHEN** Fluidd is connected to firmware that exposes `multi_color_controller`
- **THEN** the Eject, Load, Unload, and RFID controls send `EJECT_FILAMENT_CONTROL`, `LOAD_FILAMENT_CONTROL`, `UNLOAD_FILAMENT_CONTROL`, and `READ_RFID` with the selected slot number
- **AND** Load and Unload availability follows the Box path sensor from `box_extras` or, when `box_extras` omits it, from `multi_color_controller`

#### Scenario: Earlier firmware keeps stock pickers
- **WHEN** Fluidd is connected to firmware without `box485`
- **THEN** slots display through `officiall_filas_list.cfg` and the pickers save numeric IDs as QIDI's Fluidd did
- **AND** without `multi_color_controller`, the Box controls send the stock commands

#### Scenario: Browsers load the patched bundle
- **WHEN** a browser that previously cached Fluidd through its service worker opens Fluidd after the served Fluidd changes
- **THEN** the service worker updates and fetches the current Fluidd instead of serving the cached one
- **AND** the updated service worker takes over without waiting for Fluidd's update prompt and reloads open Fluidd tabs, so they run the current Fluidd without a hard refresh or closing every tab
- **AND** while QIDI's bundle is served, the recognized service worker's bundle precache revision is set from the bundle patch, with the same recognition, preservation, and restoration as the bundle

#### Scenario: Unrecognized Fluidd bundles are preserved
- **WHEN** QIDI's bundle is served and the configured bundle is missing or does not match the reviewed stock source or an earlier package patch of it
- **THEN** the bundle is left unchanged and the outcome is recorded without failing other host patches

#### Scenario: Fluidd deployment remains reversible
- **WHEN** QIDI's bundle is served and the recognized bundle requires the patch
- **THEN** the installer backs up the original bytes and replaces the file atomically without restarting services
- **AND** a bundle carrying an earlier package patch is updated in place while the first restore preimage is retained
- **AND** uninstall restoration reverts only the unchanged installed bundle; concurrent changes and operator drift are preserved

## REMOVED Requirements

### Requirement: QIDI filament database in Fluidd
**Reason**: Valve Oil's filament library is the one filament list, edited in Valve Oil UI, and Valve Oil no longer writes QIDI's filament files. A link offering QIDI's files for hand editing would show a second list that nothing of Valve Oil's reads.
**Migration**: Migration into the library imports the operator's edits from QIDI's files before the link is removed. Operators edit filaments on Valve Oil UI's Filaments page.
