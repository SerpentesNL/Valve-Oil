# QIDI Q2C stock config snapshots

Source repository: https://github.com/thelegendtubaguy/Qidi-Q2C-Defaults

Runtime restore path: `installer/runtime/legacy_manual_install.py`. Legacy manual-install reset selects the restore root by detected firmware.

The Q2C is a Q2 without the chamber heater. Its `01.01.03.04` package carries the Q2's Klipper, Moonraker and board images byte for byte. Its `printer.cfg` leaves out the Q2's `[heater_generic chamber]`, `[verify_heater chamber]`, `[temperature_sensor Chamber_Thermal_Protection_Sensor]` and `[controller_fan chamber_fan]`. Its `gcode_macro.cfg` comments out the line of `PAUSE` that saves the chamber target and leaves out the unused `_km_beep_if_available`. Valve Oil runs the Q2's macros on it ([the Q2's PORTING.md](../qidi-q2-defaults/PORTING.md)).

Bundled restore root:

- `installer/stock/qidi-q2c-defaults/firmwares/01.01.03.04/config/`

Firmware `01.01.03.04` files use defaults commit `7000c52f13e441a14f011eb4f4c11e213c8e152e`, release archive `QD_Q2C_01.01.03.04_20261123_Release.zip` with SHA-256 `b2ad8d351649b8d8ae3afd7b0e14f55f399a7e8473273c5f332fd2632d374588`, firmware-manifest SHA-256 `cbdadf7358a593a2490478104719775bcc740590c1c286938ca148617d725e12`, and SOC payload `QD_Q2C_SOC_01.01.03.04_20261123_Release_NA` with SHA-256 `0adaf5d12ecf854054df1454ff05d57c08c3a3135a883d0055208cd066af97f2`.

The snapshot keeps QIDI's line endings (CRLF in `printer.cfg`, `timelapse.cfg` and the `klipper-macros-qd/` files); only copyright e-mail addresses are redacted.

QIDI's filament files are in `filament_config/` beside `config/`, byte for byte from `/home/qidi/QIDI_Client/resource/filament_config/` in the SOC payload. They are the Q2's. The config restore leaves them out.

- `01.01.03.04/filament_config/filament-0.2.json`: `57e2116fc2d8c342556bb62a1160a9530de2192e6d9207b8aee4f12a9206747f`
- `01.01.03.04/filament_config/filament-0.4.json`: `0c925f6c4e11267b37aa912f2c94e4d419e251ad87121e695d9efcb402e01b72`
- `01.01.03.04/filament_config/filament-0.6.json`: `a9ffbfc8bacaddbdb80294010dc03d4a52b27585cc285fc8fcf8a86714bd804e`
- `01.01.03.04/filament_config/filament-0.8.json`: `ddb43b7468af58e07cf664fa5f2752377f1e2267ca48ddd6ecd84fb4e64871e1`

Excluded runtime files: `config/MCU_ID.cfg`, `config/box.cfg`, `config/fluidd.cfg`, `config/saved_variables.cfg`, and `config/saved_variables.cfg.bak`.
