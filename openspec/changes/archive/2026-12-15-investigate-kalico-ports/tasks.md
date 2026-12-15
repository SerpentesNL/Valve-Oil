## 1. MPC temperature control

- [x] 1.1 Read kalico#333 and list what it changes in `heaters.py`, `pid_calibrate.py`, and the new MPC module, against Valve Oil's tree and the Smart 5 `heaters.py` override
- [x] 1.2 Find what QIDI's compiled modules and macros call on heaters, and whether MPC breaks any of it
- [x] 1.3 Check MPC's cooling fan option against QIDI's `fan_generic` part and auxiliary fans
- [x] 1.4 With the user's go-ahead, compare hotend temperature swing with PID and MPC on one test printer
- [x] 1.5 Record the decision in design.md

## 2. Independent X and Y limits

- [x] 2.1 Diff kalico#4's `limited_corexy` against Valve Oil's `corexy.py`, with QIDI's homing changes and the short-line Z check
- [x] 2.2 Check its interaction with QIDI's acceleration cap, `M204`/`SET_VELOCITY_LIMIT` clamping, `vo_resonance_sweep`, and the slicer packs
- [x] 2.3 Check each printer's resonance and shaper results for an axis that runs closer to its limit
- [x] 2.4 Record the decision in design.md

## 3. Curve control for temperature_fan

- [x] 3.1 List the fans on each printer that a temperature curve could drive, and whether Valve Oil's fan macros would give way to it
- [x] 3.2 Record the decision in design.md

## 4. BED_MESH_CHECK

- [x] 4.1 Read kalico#629 and check it against Valve Oil's tree's `bed_mesh.py`, with the short-line changes
- [x] 4.2 Work out normal range and slope per printer from bed soak and saved meshes
- [x] 4.3 Decide where print start runs it and what a failed check does
- [x] 4.4 Record the decision in design.md

## 5. Extruder motion changes

- [x] 5.1 Compare kalico#266 and kalico#262 with upstream v0.14 at `c9559fa04` and list what's only in Kalico
- [x] 5.2 List the `chelper` changes, and check that a rebuilt `c_helper.so` keeps step output the same with the features off
- [x] 5.3 Check smooth shapers against `vo_resonance_sweep`, Shake&Tune in Valve Oil UI, and phase correction
- [x] 5.4 Check whether any board on these printers can take the high-precision stepping firmware
- [x] 5.5 Record the decision in design.md
