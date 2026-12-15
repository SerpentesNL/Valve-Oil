# Design

## Context

Valve Oil's Klipper (`klipper/`) is upstream Klipper v0.14 with QIDI's Max 4 `01.01.07.01` changes and Valve Oil's fixes, and `klipper/printers/` holds the files that differ on the Plus 5, Smart 5, and Q2. It runs QIDI's compiled modules (Box, closed-loop, load cell), which were written for pre-0.14 interfaces and are kept working through compatibility shims. A feature ported from Kalico has to fit that tree, leave QIDI's compiled modules working, and either work with QIDI's Klipper too or be clearly a feature of Valve Oil's Klipper only. Changes to `klippy/chelper` need a new prebuilt `c_helper.so` (`scripts/build_klipper_chelper.py`). Changes to MCU code need board firmware, and Valve Oil only flashes its own builds of specific fixes.

Valve Oil defaults to safe behavior. A feature that Kalico ships as a "danger" option needs a safe default here, or stays off.

## Goals / Non-Goals

**Goals:**
- For each feature, find out what it would change on the Max 4, Plus 5, Smart 5, and Q2, what it touches in the tree and in QIDI's code, and what it would take to port, test, and support.
- Record a decision for each one: adopt (with a follow-up change), defer (with what would change the answer), or drop (with why).

**Non-Goals:**
- Porting any feature in this change.
- Switching Valve Oil's Klipper to Kalico as a whole.

## Questions per feature

### MPC temperature control (kalico#333)

- Which heaters would use it? The hotend first. Also the bed, `heater_generic chamber` (Max 4, Plus 5, Q2), and the QIDI Box heaters.
- Does it touch the heater interfaces QIDI's compiled modules call, such as QIDI's Box code? Does the Smart 5's `heaters.py` override still merge?
- MPC models part-fan cooling through a `cooling_fan`. QIDI's part fan is `[fan_generic cooling_fan]`, and the auxiliary side fan is another `fan_generic`. Does MPC accept those, and should it count the auxiliary fan?
- How is it calibrated (`MPC_CALIBRATE`), how long does that take, and what does it save? How does it relate to QIDI's PID calibration in its macros and touchscreen, and to the temperature controls in Valve Oil UI and on the VO screen?
- Measure the hotend's temperature swing on a layer-time-heavy print, and when the part fan switches, with PID and with MPC. This needs heating and printing on a test printer.

### Independent X and Y limits (kalico#4)

- `limited_corexy` replaces the CoreXY kinematics. Valve Oil's `corexy.py` carries QIDI's Z homing retry, Valve Oil's fix that makes `G28 X Y` home both axes, and the short-line work's check of only Z on a move with Z (`ce22f519`). How much merging does it take, and does the short-line check still hold with per-axis limits?
- How does it combine with QIDI's acceleration cap, `M204` and `SET_VELOCITY_LIMIT` clamping to `max_accel`, `vo_resonance_sweep`'s acceleration fitting, and the slicer packs' acceleration settings?
- Which axis is weaker on each printer, if either? Use each printer's resonance and shaper results, the Max 4's closed-loop X/Y, and the Smart 5's sweep limit to see whether one axis runs closer to its limit, and whether capping it alone would keep margin without slowing prints. The step-loss reports so far (#469, #686) had other causes, fixed since, so they don't answer this.

### Curve control for temperature_fan (kalico#193)

- QIDI's stock configs have no `temperature_fan`. The chamber and board fans are `controller_fan`, and Valve Oil's macros drive the exhaust and polar cooler. Would any fan be better as a `temperature_fan` on a curve, such as the chamber exhaust holding a chamber temperature, or the Box fans?
- If none, record that and drop it.

### BED_MESH_CHECK (kalico#629)

- Valve Oil's `bed_mesh.py` changed for the short-line work (`ce22f519`), which sends mesh-split moves and clamps `ZMesh.calc_z` its own way. Does kalico#629 merge with it?
- Where would print start run it: after a fresh adaptive mesh, after loading a saved mesh, or both?
- What limits fit each printer's bed? Use the bed soak test's meshes and saved meshes to see the normal range and slope, and what a bad point looks like.
- What should a failed check do before the first layer: stop the print with a message, retry the mesh once, or ask in Valve Oil UI and on the VO screen? It should fit Valve Oil's handling of probe retries and the points that bed soak marks.

### Extruder motion changes (kalico#266, kalico#262)

- What does upstream v0.14 already have of this work, and what is only in Kalico's bleeding-edge branch? Check against upstream's extruder and input shaper code at the tree's base (`c9559fa04`).
- #266 and the extruder sync with input shaping change `kin_extruder.c` and `kin_shaper.c`, so they need a rebuilt `c_helper.so`. Do they keep the step output the same for prints that don't use them?
- Smooth input shapers change shaper calibration. How would they fit `vo_resonance_sweep`, Shake&Tune's analysis in Valve Oil UI, and the shaper choices Valve Oil UI applies?
- High-precision stepping changes MCU firmware (`src/stepper.c`). Can any of these printers' boards take it? The mainboard and THR run QIDI's firmware or Valve Oil's builds of specific fixes. If none can, drop it.
- How do these interact with Valve Oil's phase correction and step-loss monitor on the Max 4?
- Measure print quality on the extruder changes with test prints, such as pressure advance and ringing towers. This needs printing on a test printer.

## Decisions

### MPC temperature control: drop

Kalico's `ControlMPC` (`klippy/extras/control_mpc.py` at `5ae413a4`) ran unchanged on the Max 4's hotend under Valve Oil's Klipper, swapped in at runtime by a test module, with no motion. The nozzle held 220 °C, the part fan went to 100 %, off, 50 % and off for 2 minutes each, and the target then stepped to 250 °C. The Max 4 runs QIDI's PID (`28.335`/`3.373`/`59.504`) and a MAX6675 thermocouple, which reads in 0.25 °C steps.

| | PID | MPC, default calibration | MPC, `USE_DELTA` calibration |
|---|---|---|---|
| Heat to 220 °C (reach 219 °C) | 56 s | 112 s | 51 s |
| Overshoot on heat-up | +2.0 °C | +3.0 °C | +0.5 °C |
| Within ±1 °C after heat-up | 76 s | not reached | 60 s |
| Part fan 0 → 100 % | ±0.75 °C | +2.75 / −0.75 °C | +1.5 / −1.0 °C |
| Part fan 100 → 0 % | ±1.0 °C | −2.25 °C, held | −1.5 °C, back in 16 s |
| Step 220 → 250 °C, reach 249 °C | 14 s | 79 s | 14 s |
| Step 220 → 250 °C, within ±1 °C | 84 s | 83 s | 25 s |
| Last minute of each hold, RMS error | 0.25–0.36 °C | 0.26–2.1 °C | 0.28–0.34 °C |

- `MPC_CALIBRATE`'s default fit fails on the MAX6675. It takes the heater block's response from the fastest two-sample rise, which the 0.25 °C steps inflate, and it put the sensor's response at 0.066 K/s/K against 0.517 from the same run's second fit. The model then thought the block was far ahead of the sensor and backed off at 150 °C. The Max 4, Plus 5 and Q2 all use the MAX6675, and only the Smart 5 has an NTC. A port would run the `USE_DELTA` fit by default.
- With that fit, MPC lands a temperature change with less overshoot and settles 3× faster. That helps a Box filament change to a different temperature. It holds about as well as PID and reacts a little more to the part fan, by under 1.5 °C either way.
- The gain Kalico claims most, feeding the heater ahead of a change in flow, needs extrusion and couldn't be measured without motion. QIDI's PID already holds ±0.75 °C on a still nozzle.
- `control: mpc` in `printer.cfg` would stop QIDI's Klipper from starting, because the file is shared. A port would be a Valve Oil extras module (`vo_<name>.py`, installed for both Klippers) that swaps the hotend's control at ready, as the test did, and saves its values in its own section.
- Hotend only. QIDI's chamber heater relies on its 5 s soft start inside `ControlPID` (`heaters.py`, and `open_5s_limit` in the Smart 5's), which MPC would skip. The Box heaters' control comes from QIDI's generated `box.cfg`, which can't carry MPC's values.
- QIDI's Q2 `M303` macro runs `PID_CALIBRATE`, and Valve Oil UI's Thermals card already offers `MPC_CALIBRATE` when the command exists. The VO screen has neither, so it would need a calibrate action for parity.

The answer changes, to an opt-in hotend module, if a print test at changing flow shows PID's swing is large enough to matter, or if operators report temperature dips at high flow.

### Independent X and Y limits: drop

- Kalico's `limited_corexy` has no per-axis velocity limit. It caps each motor's speed and each axis's acceleration. With its defaults a 45° move gets `max_velocity/√2` and `max_accel/√2`, which would cap the Max 4's diagonals at 400 mm/s instead of 565 on every print.
- It is a subclass of `corexy.CoreXYKinematics`, so QIDI's Z homing retry and the `G28 X Y` fix carry over. Its `check_move` replaces the short-line fast path from `ce22f519`.
- `kinematics: limited_corexy` in the shared `printer.cfg` stops QIDI's Klipper from starting. The step-loss monitor checks the class name (`step_loss_monitor.py`), so the subclass would silently turn it off on the Max 4. The resonance tests and Shake&Tune's diagonal belt test would be capped without saying so.
- On CoreXY both motors drive both axes, so a slower axis means a heavier gantry, not a weaker motor. The only step loss tied to speed, the Max 4's X motor on 800 mm/s diagonals, is already handled by Valve Oil's lower `max_velocity`.

The answer changes if a measured problem needs a limit on one axis that one global limit can't give without slowing prints, such as Y ringing at an acceleration X prints cleanly. Even then, a motor-speed cap inside `corexy.py` fits better than `limited_corexy`.

### Curve control for temperature_fan: drop

- No fan on the four printers runs a temperature-to-speed rule. The chamber heater blower and board fan are `controller_fan`s tied to the heater and the motors. The exhaust, auxiliary and part fans are `fan_generic`s that QIDI's slicer G-code drives with `M106 P<n>`. QIDI's Box code owns the Box fans.
- Turning any of them into a `temperature_fan` breaks stock slicer G-code, because QIDI's `M106` only acts on a `fan_generic`. It also breaks QIDI's touchscreen app, which reads those fans by name, and the VO screen and Valve Oil UI, which set them with `SET_FAN_SPEED`. An exhaust fan holding a chamber temperature would fight the chamber heater.
- Upstream's `watermark` and `pid` control already cover a fan that cools to a temperature.

The answer changes if a fan comes along that Valve Oil owns outright, with its own sensor and no QIDI or slicer control. Upstream's control would come first even then.

### BED_MESH_CHECK: drop

- Kalico's check (`4b5efd19`) fails when the mesh's range or the slope between neighbouring points is over a limit. Its slope runs over the interpolated mesh but divides by the probe spacing, so with `mesh_pps: 2` it reports slopes 2–3× too low. Its test passes `SLOPE_MAX=` for `MAX_SLOPE=`, so the slope check never runs in Kalico's CI. On failure it raises an error, which would end a print.
- The printers' saved meshes have a range of 0.29–0.73 mm and a slope of 0.0024–0.0059 mm/mm between probed points. The 0.73 mm mesh is the Smart 5's smooth tilt, which has no `z_tilt`. The bad probe in #194 would give a 3 mm range and a slope of 0.059 mm/mm on the Max 4's mesh.
- Limits of 0.02 mm/mm for slope, and 1.5 mm for range (2.0 mm on the Smart 5), would catch that probe with room to spare. One mesh per printer, and none for the Q2, is too few to set limits for everyone.
- It would be Valve Oil's own module, reading `bed_mesh`'s probed points as `bed_soak.py` and `probe_report.py` do, so it works on both Klippers and leaves `bed_mesh.py` alone. It would run at the end of `_VO_PREPARE_PRINT_MESH`. A fresh mesh that fails is cleared and probed once more, and a second failure, or a saved mesh that fails, pauses the start and asks in Valve Oil UI and on the VO screen, as `_VO_START_SPOOL_CHOICE` does. Stock G-code never reaches it.

The answer changes when bed soak runs, or more saved meshes, give each printer a spread of normal meshes to set limits against, or when an operator reports a print ruined by a bad point the probe retries passed.

### Extruder motion changes: drop

Kalico's `bleeding-edge-v2` (`9c85e6ec`) was compared with upstream at `c9559fa04` with no motion. Klipper ran in batch mode on arm64 and on the Plus 5 while it stood idle. The G-code was the Plus 5's stock-sliced Benchy, a pressure advance tower at 60–300 mm/s with retracts and wipes, and Box moves recorded from QIDI's `box_stepper.so`.

- Only in Kalico are the smooth shapers and their calibrator, input shaping applied to the extruder (extruder sync), pressure advance models other than linear (`tanh`, `recipr`, with `nonlinear_offset` and `linearization_velocity`), per-move pressure advance, a pressure advance time offset, and high-precision stepping. Upstream v0.14 has linear pressure advance with `smooth_time` and input shaping on X, Y and Z. Kalico's base predates v0.14 and has no Z shaper.
- Kalico's rewritten `kin_shaper.c` and `integrate.c`, moved into v0.14, give X, Y, Z and E steps bit-identical to v0.14's. The shaper code alone is safe.
- Kalico's extruder path changes every print with pressure advance, even with its new features off. At a pressure advance of 0.032 it sends 1.5–2.7 % more E steps and 8 % more direction changes, and the filament position differs from v0.14's by up to 0.082 mm (RMS 0.0076 mm). With pressure advance at 0 the steps match. A port would have to keep v0.14's output when the features are off.
- Turning extruder sync on adds 16 % E steps and 41 % direction changes, for a position change of up to 0.14 mm (RMS 0.012 mm), and at most 0.034 mm at the tower's corners. Whether that shows in a print would need pressure advance and ringing towers.
- QIDI's Box drives each slot as its own `ExtruderStepper` on a trapq it owns and syncs a slot through Klipper's `sync_to_extruder`. It never adds moves to the toolhead extruder's trapq. Its recorded moves give the same steps on both trees. Kalico turns pressure advance on for any move with forward X travel, where v0.14 needs Y travel, so a slot with pressure advance set would get it on Box moves too. Slots run with none today.
- On the Plus 5's resonance data, Kalico's calibrator picks a smoother on both axes, but at the same `max_accel` smoothers beat the best of the six shapers only around 7–9k mm/s² and match or lose from 10k up. Kalico's calibrator drops `zv` and `zvd`, and the Plus 5's saved Y shaper is `zv`. Kalico also changed the residual-vibration metric, so its percentages can't be compared with what `vo_resonance_sweep` and Shake&Tune report.
- Measured on the Plus 5, Kalico's motion code took 86 s of CPU against v0.14's 71 s for the same 576 s of printing. Smooth shapers took 2.4× v0.14 and extruder sync 1.2×. Phase correction calls `calc_position` twice per evaluation on its motors. With it, smooth shapers are estimated at about 3.9× v0.14.
- Kalico builds `c_helper.so` with `-march=native -O3 -flto`, which can't be built off the printer for its CPU, and rounds `stepcompress_find_past_position` to the nearest step where v0.14 floors it. A port takes the C changes onto v0.14's build.
- High-precision stepping needs Kalico's `src/stepper.c` in the boards' firmware. QIDI publishes no source for the mainboard or THR firmware, so it can't be built in.

Extruder sync and the pressure advance models drop. Nobody has reported a problem they fix, and they come with a pressure advance rewrite that changes every print. The answer changes if pressure advance and ringing towers show a visible gain at corners, and the port keeps v0.14's steps with the features off. Smooth shapers drop. They gave no gain at the accelerations these printers print at, cost 2.4× the CPU, and would need the calibrator, Shake&Tune and Valve Oil UI to change. That changes if the Max 4's or Smart 5's resonance data shows a gain of several points at the acceleration people print at. High-precision stepping drops.

## Risks / Trade-offs

- [Each port widens the gap between Valve Oil's Klipper and upstream] → Prefer features that are self-contained in one module, and record each one in `klipper/README.md`.
- [A feature only Valve Oil's Klipper has behaves differently when QIDI's Klipper runs] → Docs and console messages say which Klipper a feature needs, as with `RELOAD_GCODE_MACROS`.
- [Heater and motion changes can damage prints or hardware] → Measurements on printers only with the user's go-ahead, and any adopted feature ships off or with a safe default first.
