## RENAMED Requirements

- FROM: `### Requirement: THR changes are limited to the FIFO correction and its version`
- TO: `### Requirement: THR changes are limited to the FIFO correction, CS1237 fixes, and its version`

## MODIFIED Requirements

### Requirement: THR changes are limited to the FIFO correction, CS1237 fixes, and its version
The generated THR SHALL request another task when the LIS2DW FIFO holds samples and rearm polling when it is empty. It SHALL end each wait for the CS1237 load cell after 150 ms and run the load-cell homing trigger with interrupts masked. Its dictionary SHALL differ from stock only in the version and the `CS1237 timeout` string. The package MUST keep every other payload, the firmware manifest, and internal filenames. Generation MUST NOT flash hardware.

#### Scenario: FIFO handling changes without replacing vendor components
- **WHEN** a recognized package is patched and verified
- **THEN** the THR differs only at the approved instruction edits, the helpers they call, and its data dictionary, and handles empty and nonempty FIFO states correctly
- **AND** sample reporting and overflow accounting remain intact
- **AND** the dictionary the THR serves through `identify` is identical to stock apart from the version and the `CS1237 timeout` string
- **AND** all other archive members are byte-identical to the input

#### Scenario: Load cell stops answering
- **WHEN** the CS1237 doesn't signal a reading during a load-cell command
- **THEN** the THR shuts down with `CS1237 timeout` 150 ms after the wait began, and Klipper reports it, instead of the THR being reset by its watchdog
- **AND** while the CS1237 answers within the limit, every load-cell command behaves exactly as stock

#### Scenario: Load cell triggers a homing move
- **WHEN** the load cell triggers during homing or probing
- **THEN** the THR runs the trigger and its stop callbacks with interrupts masked, as QIDI's `02.02.01.09` does, unmasks them after, and records the same trigger reason and state as stock

### Requirement: Each THR image has its own patch manifest
The THR fix SHALL be generated from one of QIDI's THR images with that image's own patch manifest: `02.02.01.08` for the Max 4, Plus 5, and Q2, versioned `02.02.01.08-valve-oil.2`, or `02.02.01.09` for the Smart 5, versioned `02.02.01.09-valve-oil.2`.

#### Scenario: Smart 5 THR image
- **WHEN** QIDI's Smart 5 `02.02.01.09` THR image is patched with the Smart 5 manifest
- **THEN** the result reports `02.02.01.09-valve-oil.2` and differs from QIDI's image only in the FIFO correction, the CS1237 wait limit, and the version

#### Scenario: Q2 THR image
- **WHEN** a Q2 on firmware `01.01.03.04`, whose package carries the same `02.02.01.08` THR image as the Max 4's, has its THR brought to its pinned image
- **THEN** the pinned image is the `02.02.01.08-valve-oil.2` build from `max4-thr-valve-oil-v2.json`
