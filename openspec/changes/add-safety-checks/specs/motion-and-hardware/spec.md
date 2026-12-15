## ADDED Requirements

### Requirement: QIDI's chute wipe and stream delay sweep start clear of the rear
QIDI's `WIPE_NOZZLE_DROP` SHALL start at the waste chute, and QIDI's `TEST_STREAM_DELAY` SHALL start in front of the printer's rear windows, on every printer, from anywhere the toolhead can be with X and Y homed. Sent where QIDI sends them, at the chute and over the bed, they SHALL run as QIDI's do.

#### Scenario: WIPE_NOZZLE_DROP away from the chute
- **WHEN** `WIPE_NOZZLE_DROP` runs with X and Y homed and the toolhead away from the chute, such as at the cutter
- **THEN** the toolhead moves to the chute the way Valve Oil's moves to the chute go, then QIDI's wipe runs
- **AND** at the chute, as QIDI's Box flows send it, nothing moves before QIDI's wipe

#### Scenario: TEST_STREAM_DELAY from behind the bed
- **WHEN** `TEST_STREAM_DELAY` runs above Z 5 with the toolhead behind the printer's rear windows, such as at the chute
- **THEN** the toolhead first comes straight forward along Y, keeping X, to where the moves to the chute leave the rear, then QIDI's sweep along X runs there
- **AND** in front of the rear windows the sweep runs at the toolhead's Y as QIDI's does, and below Z 5 it is refused as QIDI's is

### Requirement: Levelling and the mesh leave the chute first
`Z_TILT_ADJUST`, `BED_MESH_CALIBRATE`, and `SCREWS_TILT_CALCULATE` SHALL first bring the toolhead straight forward along Y, keeping X, to the bed's rear edge when X and Y are homed and the toolhead is behind it, whoever sends them. In front of the bed's rear edge they SHALL start as Klipper's do.

#### Scenario: Levelling from the chute
- **WHEN** the operator sends `Z_TILT_ADJUST` or `BED_MESH_CALIBRATE` with X and Y homed and the toolhead parked at the chute, such as right after a print
- **THEN** the toolhead first comes straight forward to the bed's rear edge, then travels to the first probe point
- **AND** with X and Y not homed, Klipper refuses the command's moves as before
