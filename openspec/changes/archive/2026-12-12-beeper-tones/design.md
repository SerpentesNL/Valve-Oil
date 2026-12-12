## Context

QIDI's config has `[output_pin beeper]` with `pwm: false` on `PC2` (the Max 4, Plus 5, and Q2) or `GPIO4.22` (the Smart 5). Klipper's `[pwm_cycle_time beeper]` drives the same pin with software PWM, and `SET_PIN ... CYCLE_TIME=` changes the frequency, so the buzzer gated at a note's frequency plays that note. Both Klippers a printer may run have `pwm_cycle_time.py`, with `_set_pin(print_time, value, cycle_time)`. On the Max 4's `01.01.06.03` and `01.01.06.04`, `[smart_output_pin beeper]` looks up `output_pin beeper` by name when Klipper starts.

## Decisions

**The module creates the section, not a config file.** A static `[pwm_cycle_time beeper]` in Valve Oil's macros would claim the pin even when the install left QIDI's section (one the operator changed is `user_modified` and kept), and Klipper would refuse to start with the pin used twice. `vo_beeper` reads its `pin` from the printer's profile and adds `[pwm_cycle_time beeper]` to the config as Klipper loads it, only when neither beeper section is there. An operator's own `[pwm_cycle_time beeper]` is used as it is.

**One scheduler for the pin.** `vo_beeper.set(print_time, hz)` keeps every change in order, at least 100 ms after the last (Klipper's minimum schedule time, which `pwm_cycle_time` also keeps), and at least 100 ms ahead of the MCU's clock, so nothing is scheduled in the past. A frequency change is only sent once the change before it has run, by `pwm_cycle_time`'s own `minclock`, which is what keeps the MCU from refusing a cycle change while updates are pending. The load alert's queue sends through it.

**M300 holds back each note's stop.** A note's stop is sent by a timer 250 ms before it's due. A note whose lookahead callback arrives first at that time takes the stop's place and changes pitch, or, at the same pitch, ends the note before it 100 ms early so the two sound apart. A rest sends the stop at once. `M300` dwells for the note's length, as QIDI's macro did with `G4`.

**M300 is registered at connect.** QIDI's `gcode_macro m300` is deleted by a guarded patch, and a copy the operator changed stays. Registering at `klippy:connect`, after every macro, lets `vo_beeper` keep that copy instead of stopping Klipper with a duplicate command.

**Parameters never raise.** A print stops on a command error, so `S` and `P` that aren't finite numbers take the defaults, and the frequency is clamped to 20 to 5000 Hz, which keeps the MCU's software PWM to at most 10,000 edges a second.

## Risks

- The buzzer plays one note at a time and gets shrill above about 800 Hz. The Smart 5 and Plus 5 follow the pitch, and the load alert tunes sit between 330 Hz and 1047 Hz.
- The Smart 5's mainboard runs QIDI's own Klipper port. If its firmware lacks `set_digital_out_pwm_cycle`, Klipper reports it at start, and putting back `[output_pin beeper]` returns the on/off beeper.
