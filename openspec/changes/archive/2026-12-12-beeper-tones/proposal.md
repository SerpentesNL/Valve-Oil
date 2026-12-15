## Why

QIDI drives the beeper from an on/off pin (`[output_pin beeper]`), so it beeps only at the buzzer's own pitch. A QIDI owner reported on Valve Oil's Discord that setting the same pin up as `[pwm_cycle_time beeper]` makes QIDI's `M300` play songs, on a Q2 and a Max 4. Valve Oil's load alert tunes are rhythm only for the same reason, and the Q2 has no `M300` at all, though QIDI's own `_km_beep_if_available` calls it.

## What Changes

- The installer removes QIDI's `[output_pin beeper]` with a guarded deletion, and a new Klipper module, `vo_beeper`, sets the pin named in each printer's profile up as `[pwm_cycle_time beeper]` when no beeper section is left. The Max 4's `01.01.06.03` and `01.01.06.04` keep QIDI's section, which their `[smart_output_pin beeper]` looks up.
- `vo_beeper` defines `M300` on every printer, the Q2 included, and the installer removes QIDI's `M300` macro. Notes back to back play with no gap, `S0` rests, and nothing it's given raises an error in a print.
- The load alert's six rhythm tunes give way to six jingles, `fanfare` (the new default), `chime`, `cuckoo`, `arcade`, `robot`, and `waltz`, which play through `vo_beeper`. The old names haven't shipped, so no saved setting needs moving.
- Valve Oil UI keeps the beeper an on/off switch on Home's Fans and lights card.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `motion-and-hardware`: the beeper plays notes, and `M300` plays them.
- `pause-cancel-and-resume`: the load alert plays six jingles, and the test refuses a printer without a beeper.
- `valve-oil-screen`: the VO screen's example tune is renamed.

## Impact

- `installer/klipper/extras/beeper.py` (new), `installer/klipper/extras/load_alert.py`, each printer's `printer_profile.cfg`.
- `installer/package.yaml` and `installer/supported_upgrade_sources.yaml` for the two guarded deletions.
- Valve Oil UI's output pin cards, and the tune names in Valve Oil UI, the VO screen, and their translations. The VO screen doesn't show the beeper.

Left out: a setting for the beeper's volume or a song when a print ends. Nobody has asked for either, and the operator's own macros can call `M300`.
