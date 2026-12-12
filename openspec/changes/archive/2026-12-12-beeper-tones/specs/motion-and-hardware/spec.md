## ADDED Requirements

### Requirement: The beeper plays notes
Valve Oil configuration SHALL set the beeper's pin up to switch at a note's frequency in place of QIDI's on/off `[output_pin beeper]`, on every printer and firmware except the Max 4's `01.01.06.03` and `01.01.06.04`, whose `[smart_output_pin beeper]` needs QIDI's section. A beeper section the operator changed SHALL be left as it is, and Klipper SHALL NOT start with two sections for the beeper's pin. A beeper left on/off SHALL play every note at the buzzer's own pitch.

#### Scenario: A beeper the operator changed
- **WHEN** the operator changed `[output_pin beeper]` in `printer.cfg` and Valve Oil installs
- **THEN** the install leaves the section, Klipper starts, and `M300` beeps each note at the buzzer's own pitch

### Requirement: M300 plays a note
`M300 [S<Hz>] [P<ms>]` SHALL play a note on the beeper in the G-code stream on every printer, 1000 Hz for 100 ms by default, with `S0` a rest, and the commands after it SHALL wait for it as they do for `G4`. A note that starts as the one before it ends SHALL change pitch with no gap, and the same pitch twice SHALL sound as two notes. Every note and rest SHALL last at least 100 ms, and the beeper SHALL end off.

#### Scenario: A song in a print
- **WHEN** a print file holds a run of `M300` notes and rests between moves
- **THEN** the beeper plays each note's pitch for its length, the next move waits for the song, the print completes, and the beeper ends off

### Requirement: M300 never stops a print
`M300` SHALL NOT raise an error. A frequency outside 20 to 5000 Hz SHALL play at the nearest end, and an `S` or `P` that isn't a number SHALL take its default.

#### Scenario: A note out of range
- **WHEN** a print runs `M300 S99999 P20`
- **THEN** the beeper plays 5000 Hz for 100 ms and the print carries on
