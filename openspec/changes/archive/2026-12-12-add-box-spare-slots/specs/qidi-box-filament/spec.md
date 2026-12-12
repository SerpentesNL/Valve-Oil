## ADDED Requirements

### Requirement: QIDI Box slot inserts grab at once
When filament is inserted at a USB QIDI Box slot's inlet while a print is printing or between prints, Valve Oil's configuration SHALL grab it 50 mm into the slot at QIDI's grab speed and acceleration without holding back Klipper's G-code queue or the toolhead, keeping saved vendor Box state as QIDI does. Between prints, with tag reads on insertion on and the hub sensor clear, each slot inserted SHALL then run to the hub and park, one at a time in slot order, reading its tag.

#### Scenario: Filament inserted while printing
- **WHEN** filament is inserted at a slot while a print is printing
- **THEN** the print runs on without waiting, and the slot grabs its filament and stays saved with filament at its inlet, its tag unread
- **AND** no runout is counted for the slot

#### Scenario: Filament inserted between prints
- **WHEN** filament is inserted at one or more slots between prints, with tag reads on insertion on and the hub sensor clear
- **THEN** every slot grabs at once, starts a moment apart, and once all have grabbed each runs to the hub and parks, in slot order, reading its tag
- **AND** a run that fails leaves the slots after it grabbed

#### Scenario: Tag reads off or filament at the hub
- **WHEN** filament is inserted between prints with tag reads on insertion off, or with filament at the hub
- **THEN** the slot grabs its filament and stays saved with filament at its inlet

#### Scenario: Filament inserted while a print is paused
- **WHEN** filament is inserted at a slot while a print is paused, as during a runout
- **THEN** the vendor Box code grabs or loads it as on stock firmware, after any Valve Oil slot move under way has ended

#### Scenario: Klipper restarts
- **WHEN** Klipper restarts or shuts down before a queued grab or hub run starts
- **THEN** it is dropped, and the slot stays saved with filament at its inlet for the vendor load to take from there

### Requirement: Valve Oil QIDI Box slot moves take turns
Valve Oil's slot grabs and ejects SHALL wait while a print is paused, a vendor Box task runs or is paused, a tool change is under way, the Box's button is in use, or the vendor Box code moves a slot, and SHALL never move a slot whose filament the vendor Box code holds. While a print is printing, only one Valve Oil slot motor SHALL move at a time, in the order the moves were asked for. Every vendor Box slot motion SHALL wait until Valve Oil's slot moves have ended.

#### Scenario: The Box is busy
- **WHEN** a grab or eject is waiting while the vendor Box code is busy or a print is paused
- **THEN** it starts once that ends, and a grab whose slot's filament was pulled out by then is dropped

#### Scenario: Several slots while printing
- **WHEN** several slots are inserted or ejected while a print is printing
- **THEN** their moves run one after another in the order asked, and none runs while a spool is turned on its rollers
- **AND** between prints the grabs run together, a moment apart

#### Scenario: A vendor slot motion during a Valve Oil move
- **WHEN** the vendor Box code starts a slot motion while a Valve Oil slot move runs
- **THEN** the vendor motion waits until the Valve Oil move ends, about 2 s for a grab
- **AND** after 30 s it takes the slot motors back and goes ahead

### Requirement: Eject of a QIDI Box slot the print doesn't use
While a print is printing, `VO_BOX_SLOT_EJECT SLOT=<n>` SHALL eject a USB QIDI Box slot with filament at its inlet that the print doesn't use and can't switch to, without holding back the print, by moving its filament back until the inlet sensor clears and then 50 mm further. It SHALL refuse with a console error, moving nothing, outside printing, for a slot the print uses or may switch to, for a slot moving or without filament at its inlet, and while the vendor Box code is busy.

#### Scenario: Ejecting an unused slot
- **WHEN** `VO_BOX_SLOT_EJECT` names a slot the printing print doesn't use, with filament at its inlet
- **THEN** the command returns at once and the print runs on
- **AND** the slot's filament moves back until the inlet sensor clears and 50 mm further, the slot is saved empty with no runout counted, and the console says it was ejected

#### Scenario: A slot the print uses, or no print printing
- **WHEN** `VO_BOX_SLOT_EJECT` names a slot the print uses or may switch to, or no print is printing
- **THEN** the command refuses with a console error and nothing moves
- **AND** outside printing the error names QIDI's eject command

#### Scenario: A pause or a vendor Box motion during an eject
- **WHEN** the print pauses, or the vendor Box code starts a task, a tool change, or a slot motion, while an eject runs
- **THEN** the eject queues no further move until that ends and then carries on, including the 50 mm move when the inlet had already cleared

#### Scenario: The inlet never clears
- **WHEN** the inlet sensor still detects filament once 3000 mm have run
- **THEN** the eject stops, the slot is saved as failed, and the console reports an error
- **AND** an inlet that clears during the last of those moves ends the eject as one that cleared

#### Scenario: Klipper restarts during an eject
- **WHEN** Klipper restarts or shuts down while an eject runs
- **THEN** the eject is dropped, and the slot stays saved with filament at its inlet for the vendor eject to take from there

### Requirement: The QIDI Box slots a print uses are published
While a print is printing or paused, Valve Oil's configuration SHALL publish the Box slots it uses or may switch to: the slots its file's tools map to, or every tool's slot until those are read or when the file names none, the slots at the hub, toolhead, or auto-feed, and any slot QIDI's automatic reload or Valve Oil's automatic runout continue could switch to. It SHALL also publish the slots it is moving and has queued.

#### Scenario: Tools the file names
- **WHEN** a print file names its tools as QIDI Studio, OrcaSlicer, or PrusaSlicer write them
- **THEN** each tool's mapped slot is published, an unmapped tool counting as its own slot number with QIDI's Box controller

#### Scenario: Before the file's tools are read
- **WHEN** a print has just started, or its file names no tools
- **THEN** every tool's slot is published, so an eject can't empty a slot an unmapped tool prints from

#### Scenario: Outside a print
- **WHEN** no print is printing or paused
- **THEN** no slots are published as in use
