## 1. Beeper

- [x] 1.1 Add `vo_beeper` with the pin set-up, `set()`, and `M300`, and give each printer's profile its beeper pin.
- [x] 1.2 Delete QIDI's `[output_pin beeper]` and `gcode_macro m300` with guarded patches, and admit both targets.
- [x] 1.3 Replace the load alert's tunes with six jingles that play through `vo_beeper`, in Valve Oil UI, the VO screen, and their translations.
- [x] 1.4 Keep the beeper a switch in Valve Oil UI.

## 2. Tests

- [x] 2.1 Test `vo_beeper`'s set-up and `M300` timing, and the load alert on each kind of beeper pin.
- [x] 2.2 Add a flow test of a song in a print on every printer, with a `pwm_cycle_time` stand-in.
- [x] 2.3 Update the lifecycle tests and fixture for the new deletions.

## 3. Docs

- [x] 3.1 Document `M300` in `docs/tools.md` and `docs/settings.md`, the jingles in `docs/qidi-box.md`, and the removed sections in `docs/under-the-hood.md`.
- [x] 3.2 Add the CHANGELOG.md line.
