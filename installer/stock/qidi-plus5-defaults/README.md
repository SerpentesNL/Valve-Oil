# QIDI Plus 5 stock config snapshots

Source repository: https://github.com/thelegendtubaguy/Qidi-Plus5-Defaults

Runtime restore path: `installer/runtime/legacy_manual_install.py`.

Bundled restore roots:

- `installer/stock/qidi-plus5-defaults/firmwares/01.01.02.01/config/`
- `installer/stock/qidi-plus5-defaults/firmwares/01.01.02.02/config/`

Firmware `01.01.02.01` uses defaults commit `25001402d9025dc9f494e51f2cba907f8e1b45d6`, release archive `QD_PLUS5_01.01.02.01_20261016_Release.zip` with SHA-256 `534e5ce959b1e387fc6355f8d78736ddb94432eb9c569ff2a135e103dfeb0871`, firmware-manifest SHA-256 `085259c173e9bf13978552f79b3f37db6a5f470f12dd6a2c248f284754efddd6`, and SOC payload SHA-256 `43ea5068c624e2fc0ab41e94c75c6f4a05e0dd0480654f8b52dc8bbabde4cae6`. QIDI ships these files with CRLF line endings, and the snapshot keeps them; only copyright e-mail addresses are redacted.

Firmware `01.01.02.02` uses defaults commit `d260660436a3e88a36958c166dde0fab76ea64af`, release archive `QD_PLUS5_01.01.02.02_20261123_Release.zip` with SHA-256 `ce6289a0334e9cc057ae351ad36de36d3bcd58cd16198f65880539e56fca805b`, firmware-manifest SHA-256 `dff671e318ed3b4bc3fa1f9ccb280a88af2063fed4331f88655db551ea3d6193`, and SOC payload SHA-256 `17f24153ba8d67b151331d0f645d299fd65875c82ab4d8bbdf602d03b1aabb26`. Its config differs from `01.01.02.01` only in `klipper-macros-qd/filament.cfg`.

QIDI's filament files are in `filament_config/` beside `config/`, byte for byte from `/home/qidi/QIDI_Client/resource/filament_config/` in the SOC payload. The config restore leaves them out. `scripts/generate_filament_catalog.py` builds the filament library in `installer/filaments/` from them, and migration tells an operator's changes from QIDI's with them and puts QIDI's files back from them.

- `01.01.02.01/filament_config/filament-0.2.json`: `7f11ee15a2436b279028e034194b068be5b6a4dda05d911774903dbb9a21bda2`
- `01.01.02.01/filament_config/filament-0.4.json`: `e5bea3b0f87f0462779a5d3c8847943f4b5ad22c31d731141a4367646dd1289d`
- `01.01.02.01/filament_config/filament-0.6.json`: `0b343b7305def5adf735ce6cb8f94bcc112ed61c0628dad5fdf9e76f157d7514`
- `01.01.02.01/filament_config/filament-0.8.json`: `f6e698a31922e2d84a1bb583b5a39127b847dbf428583b0f93004854e39d2176`
- `01.01.02.02/filament_config/filament-0.2.json`: `57e2116fc2d8c342556bb62a1160a9530de2192e6d9207b8aee4f12a9206747f`
- `01.01.02.02/filament_config/filament-0.4.json`: `0c925f6c4e11267b37aa912f2c94e4d419e251ad87121e695d9efcb402e01b72`
- `01.01.02.02/filament_config/filament-0.6.json`: `a9ffbfc8bacaddbdb80294010dc03d4a52b27585cc285fc8fcf8a86714bd804e`
- `01.01.02.02/filament_config/filament-0.8.json`: `ddb43b7468af58e07cf664fa5f2752377f1e2267ca48ddd6ecd84fb4e64871e1`

Legacy manual-install reset selects the restore root by detected firmware.

Excluded runtime files: `config/MCU_ID.cfg`, `config/box.cfg`, `config/fluidd.cfg`, and `config/saved_variables.cfg`.
