# Design

## Context

QIDI's touchscreen dries on the bed from presets in `drying.conf` (material, bed, chamber, minutes) after `prepare_filament_dry` homes and moves the bed down (`G28`, `G1 Z250`, `G1 Y380` on the Max 4 and Plus 5, `Y260` and `Z200` on the Q2, no macro on the Smart 5). Valve Oil's filament library (`add-valve-oil-filament-library`) gives each filament a bed drying temperature and time. Its shipped values come from QIDI's per-filament values, 70, 80, or 90 °C and 12, 16, or 18 hours. One temperature serves the bed and the chamber.

The timed Box heat in `installer/klipper/extras/box_heat.py` already solves the parts a dry shares with it. It keeps a target through `_KM_IDLE_TIMEOUT`, ends the timer when another command sets the target to 0, and saves nothing so a restart ends it. `print_guard.py` already refuses print starts for other reasons and takes the installer lock for Box drying starts. Stock `idle_timeout` is 12 hours, so a 24-hour dry needs the same keep-through as Box heat.

Fans, per stock config:
- `chamber_circulation_fan` is the exhaust (`M106 P3`) on every printer, and QIDI's `M141` turns it off when the chamber heats.
- `controller_fan chamber_fan` is the chamber heater's own fan and follows the heater.
- `auxiliary_cooling_fan` exists on the Max 4, Plus 5, and Q2.
- The Smart 5 has no chamber heater and no auxiliary fan.

Chamber heater `max_temp` is 68 °C on the Max 4 and Plus 5 and 70 °C on the Q2, whose profile sets `chamber_max_temp: 65`.

## Goals / Non-Goals

**Goals:**
- One Klipper command owns the dry, so Valve Oil UI, the VO screen, and the console start and stop it the same way and see the same status.
- The dry's moves use the printer's existing positions, with no new per-printer values.

**Non-Goals:**
- Changing `drying.conf`, QIDI's touchscreen dry, or Box drying.
- A chamber drying value separate from the bed's.

## Decisions

### A Klipper module, `vo_bed_dry`, with `VO_BED_DRY` and `VO_BED_DRY_STOP`

`VO_BED_DRY TEMP=<°C> HOURS=<h>` checks the range and that no print is printing or paused, then prepares and heats. `VO_BED_DRY_STOP` ends it. Its status reports `temperature` and `end_time` (seconds since the epoch, or None), as `box_heat` does, so both clients show the time left from one source. A macro alone can't keep the targets through Klipper's idle timeout or end the timer when another command sets the bed to 0. A module can. Unlike `box_heat`, it can't wrap `_KM_IDLE_TIMEOUT`, because the stock `[idle_timeout]` G-code turns the bed and chamber off before calling it and the Q2 has no `_KM_IDLE_TIMEOUT`. So the module sets the bed and chamber targets again on Klipper's `idle_timeout:idle` event, and its once-a-second check ignores a bed target of 0 while the idle timeout's G-code runs. The module watches only the bed's target, because the bed is what defines the dry, and the chamber and fan follow it.

Alternative considered: extending `box_heat` to the bed. Its Box numbering, spool turns, and QIDI command translation don't apply, and mixing them would make both harder to follow.

### Preparation moves

The module homes the axes Klipper reports unhomed, using `G28 X Y` then `G28 Z` per AGENTS.md, then runs `_VO_CHUTE_APPROACH`'s positions without entering the chute. That means X at `chute_entrance_x`, Y at the printer's `chute_leave_y` (`chute_clear_y` where the profile has one), and Z at the Z axis's maximum less 10 mm. QIDI's own macro lowers the bed only to Z250 on a 390 mm Max 4, and the maintainer asked for almost all the way down. A 10 mm margin keeps the move clear of the end stop's soft limit on every printer. The toolhead's height doesn't matter once the bed is down. Heat starts only after the moves have finished (`M400`), so the operator places spools on a bed that has stopped moving.

### Chamber target

The chamber target is the drying temperature, lowered to `chamber_max_temp` where the profile sets it, and otherwise to the heater's `max_temp` less 3 °C. Klipper shuts down when a heater passes `max_temp`, and a 24-hour hold at 68 °C on a 68 °C limit would risk that on any overshoot. A 3 °C margin gives 65 °C on the Max 4 and Plus 5, the chamber limit QIDI advertises for both. The bed gets the same margin below its own `max_temp`, which only lowers a dry on the Smart 5, whose bed tops out at 85 °C, to 82 °C.

### Fans

The dry reuses `_VO_CHAMBER_AUX_FAN`'s rule from print start. It reads `vo_chamber_heat_aux_fan`, never slows a faster fan, and remembers the earlier speed to put back. The exhaust is set to 0 at the start. No new setting is added. The speed operators chose for warming the chamber is the speed that moves air over the bed for drying too.

### Refusing print starts and homing

`print_guard.py` gains one more reason to refuse its print commands. A dry is running when `vo_bed_dry` reports an end time. `VO_BED_DRY` joins `print_guard`'s guarded commands, so it can't start while the installer holds its lock. `vo_bed_dry` wraps `G28` and refuses it while a dry runs, except for its own preparation. Every probing and calibration command homes through `G28`, so that one wrap covers them. The installer already counts a heater with a target as busy (`safety.ensure_printer_idle`), so no update restarts Klipper during a dry.

### Clients

Both Homes read `vo_bed_dry`'s status. Dry sits beside Preheat in VO UI's temperatures card and on the VO screen's Preheat tile. While a dry runs, Home shows the time left and Stop, which sends `VO_BED_DRY_STOP`, and hides Dry, Preheat, Move, and print starts. The filament picker reuses the library's family picker, and its values come from the library. The default pick is the filament at the toolhead where it's known, and QIDI PLA Basic otherwise.

QIDI's `filament_dev_chamber_drying_bed_temperature` is 70 °C for most filaments whatever the material, PLA included, and 90 °C for TPU and PEBA. A PLA spool softens at that heat, so `scripts/generate_filament_catalog.py` ships Valve Oil's temperature for each material type instead (`BED_DRYING`): 50 °C for PLA, PVA, TPU, and PEBA, 65 °C for PETG, 80 °C for ABS and ASA, and 90 °C for the rest. Generation fails for a type without one. Both clients start from 50 °C until the library arrives.

The Q2C, a Q2 without the chamber, runs the Q2's macros and has no chamber heater. A dry needs an enclosed chamber, so `vo_bed_dry` runs only where the printer has a chamber heater or its profile sets `enclosed` (the Smart 5). On the Q2C it registers no commands and has no status, so neither client offers Dry.

## Risks / Trade-offs

- [The operator leaves something on the bed before Start, and Z homing reaches it] → Dry asks for an empty bed before it starts, and homes Z only when Z isn't already homed.
- [Motors turn off between prints during a long dry] → The bed is already near the bottom and can't drop far. Nothing in the dry needs the motors once it's heating.
- [A console `G1 Z` raises the bed into the toolhead over the spools] → Both Homes hide Move during a dry. Refusing every move would also block the dry's preparation and recovery, so the console stays free.
- [QIDI's touchscreen, where it still runs, starts its own dry on top] → That path is unchanged. Its print start is refused like any other while a Valve Oil dry runs.
