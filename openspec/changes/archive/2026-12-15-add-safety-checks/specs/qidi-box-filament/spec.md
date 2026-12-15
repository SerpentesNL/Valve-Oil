## MODIFIED Requirements

### Requirement: QIDI Box tool change only during a print
Valve Oil's configuration SHALL run the vendor tool change, `T_MANAGER` as called by `T0`–`T15`, only while a print is running or paused, and otherwise SHALL move nothing and say how to load a slot instead. During a print, it SHALL refuse the operator's tool change to a tool on no connected Box, and a vendor tool-change step that raises an error instead of failing SHALL pause the tool-change flow on that step and pause the print, as a failed step does, unless Klipper has shut down.

#### Scenario: Tool change outside a print
- **WHEN** `T<n>` or `T_MANAGER T=<n>` runs with no print running or paused
- **THEN** no vendor Box flow starts, no heater target changes, and the console names the tool and says to use the QIDI Box card's Load or `LOAD_FILAMENT_CONTROL SLOT=<n>`

#### Scenario: Tool change during a print
- **WHEN** `T<n>` runs while a print is running or paused, and its slot is on a connected Box or the print file sent it
- **THEN** the vendor tool change runs unchanged

#### Scenario: The operator's tool change to a slot on no Box
- **WHEN** the operator sends `T<n>` or `T_MANAGER T=<n>` while a print is running or paused, with Use QIDI Box on, and the tool's slot is on no connected USB Box, such as `T4` with one Box
- **THEN** it's refused with an error that names the tool and its slot, before QIDI's code saves the tool, so the saved tool stays as it was and the print resumes on its own tool instead of Klipper shutting down

#### Scenario: The operator's TOOL_CHANGE_START during a print
- **WHEN** the operator sends QIDI's `TOOL_CHANGE_START` while a print is running or paused
- **THEN** it's refused with `TOOL_CHANGE_START can't run while a print is running or paused. Cancel the print first.`, and the print goes on with all its moves

#### Scenario: A tool change left without its end
- **WHEN** QIDI's `TOOL_CHANGE_START` for two tools on one Box slot got no `TOOL_CHANGE_END`, sent between prints or left by a print that ended or was cancelled inside the change
- **THEN** the next print's start, or the cancel, sends QIDI's `TOOL_CHANGE_END`, so the next print's moves and levelling run where its G-code puts them

#### Scenario: A tool-change step raises during a print
- **WHEN** a step of the vendor tool change raises an error during a print, such as `Communication timeout during homing` from a Box motor move, and Klipper has not shut down
- **THEN** the print pauses instead of ending, the tool-change flow is paused on that step, and the console names the tool, the step, and the error
- **AND** `RESUME` runs the vendor's resume, which finishes the tool change before printing continues

#### Scenario: The vendor tool change fails after a slot runs out
- **WHEN** the vendor tool change raises its `'loaded_stepper'` `AttributeError` after the loaded slot ran out, with `last_load_slot` naming a Box slot
- **THEN** the print pauses as above, every tool on the slot that ran out moves to the slot its backup order or `vo_box_runout` picks, and the console names the slot that ran out and says `RESUME` loads the new tool's slot
- **AND** it names the slot the tools moved to, or with none picked says to put filament in the slot that ran out before the print needs it again
