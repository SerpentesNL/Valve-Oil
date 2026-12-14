## MODIFIED Requirements

### Requirement: The QIDI Box slots a print uses are published
While a print is printing or paused, Valve Oil's configuration SHALL publish the Box slots it uses or may switch to: the slots its file's tools map to, or every tool's slot until those are read or when the file names none, the slots at the hub, toolhead, or auto-feed, and any slot QIDI's automatic reload or Valve Oil's automatic runout continue could switch to, including the remaining backups in a saved order. It SHALL also publish the slots it is moving and has queued.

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
