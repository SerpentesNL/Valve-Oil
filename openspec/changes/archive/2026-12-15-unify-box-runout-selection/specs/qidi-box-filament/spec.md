## MODIFIED Requirements

### Requirement: QIDI Box tool change only during a print
Valve Oil's configuration SHALL run the vendor tool change, `T_MANAGER` as called by `T0`–`T15`, only while a print is running or paused. Otherwise it SHALL move nothing and the console SHALL say how to load a slot instead. During a print, a vendor tool-change step that raises an error instead of failing SHALL pause the tool-change flow on that step and pause the print, as a failed step does, unless Klipper has shut down.

#### Scenario: Tool change outside a print
- **WHEN** `T<n>` or `T_MANAGER T=<n>` runs with no print running or paused
- **THEN** no vendor Box flow starts, no heater target changes, and the console names the tool and says to use the QIDI Box card's Load or `LOAD_FILAMENT_CONTROL SLOT=<n>`

#### Scenario: Tool change during a print
- **WHEN** `T<n>` runs while a print is running or paused
- **THEN** the vendor tool change runs unchanged

#### Scenario: A tool-change step raises during a print
- **WHEN** a step of the vendor tool change raises an error during a print, such as `Communication timeout during homing` from a Box motor move, and Klipper has not shut down
- **THEN** the print pauses instead of ending, the tool-change flow is paused on that step, and the console names the tool, the step, and the error
- **AND** `RESUME` runs the vendor's resume, which finishes the tool change before printing continues

#### Scenario: The vendor tool change fails after a slot runs out
- **WHEN** the vendor tool change raises its `'loaded_stepper'` `AttributeError` after the loaded slot ran out, with `last_load_slot` naming a Box slot
- **THEN** the print pauses as above, every tool on the slot that ran out moves to the slot its backup order or `vo_box_runout` picks, and the console names the slot that ran out and says `RESUME` loads the new tool's slot
- **AND** it names the slot the tools moved to, or with none picked says to put filament in the slot that ran out before the print needs it again

### Requirement: The QIDI Box slots a print uses are published
While a print is printing or paused, Valve Oil's configuration SHALL publish the Box slots it uses or may switch to: the slots its file's tools map to, or every tool's slot until those are read or when the file names none, the slots at the hub, toolhead, or auto-feed, and any slot `vo_box_runout` could switch to, including the remaining backups in a saved order. It SHALL also publish the slots it is moving and has queued.

#### Scenario: Tools the file names
- **WHEN** a print file names its tools as QIDI Studio, OrcaSlicer, or PrusaSlicer write them
- **THEN** each tool's mapped slot is published, an unmapped tool counting as its own slot number with QIDI's Box controller

#### Scenario: Before the file's tools are read
- **WHEN** a print has just started, or its file names no tools
- **THEN** every tool's slot is published, so an eject can't empty a slot an unmapped tool prints from

#### Scenario: Outside a print
- **WHEN** no print is printing or paused
- **THEN** no slots are published as in use

#### Scenario: Ordered backups during a print
- **WHEN** a tool switches from 1A to its first backup 1D with 1B still to come
- **THEN** 1B stays in use and cannot be ejected as a spare, even while paused
