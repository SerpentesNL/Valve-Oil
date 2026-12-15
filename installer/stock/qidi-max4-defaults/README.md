# QIDI Max 4 stock config snapshots

Source repository: https://github.com/thelegendtubaguy/Qidi-Max4-Defaults

Runtime restore path: `installer/runtime/legacy_manual_install.py`.

Bundled restore roots:

- `installer/stock/qidi-max4-defaults/firmwares/01.01.06.03/config/`
- `installer/stock/qidi-max4-defaults/firmwares/01.01.06.04/config/`
- `installer/stock/qidi-max4-defaults/firmwares/01.01.06.05/config/`
- `installer/stock/qidi-max4-defaults/firmwares/01.01.07.01/config/`
- `installer/stock/qidi-max4-defaults/firmwares/01.01.07.02/config/`

Firmware `01.01.06.05` uses defaults commit `c75c0b662d1d4fd2a7dd19e49843b91e6544a1ed`, release archive `QD_MAX4_01.01.06.05_20260804_Release.zip` with SHA-256 `b1826d1aed274c7233b4a23a3a3e5c0b4e9655c5d03188a8b6f3561f0d3f2de7`, firmware-manifest SHA-256 `486056fb9a39417d50c9e9691a79839aaf48911b1486bdd8b88957a078ead564`, and SOC payload SHA-256 `3df20701bf6e3a2914b0e2511e18bb5a3ec17b1170797dc3d503608c20efc893`.

Firmware `01.01.07.01` uses defaults commit `a92b41236ea8942e12e748106393bb8b32f31c54`, release archive `QD_MAX4_01.01.07.01_20261016_Release.zip` with SHA-256 `0cc97445e77295116adaa665ff463e77608d4929520bd7cd46e732fbb0a6ecf2`, firmware-manifest SHA-256 `dc7355726be2741fd48c1aa8dcc43e53d33da48687ff8faef76365e31844c10b`, and SOC payload SHA-256 `668c65bf6a1f40252d81c93e6962fcd7e09b2486291ef7665d9c4aa22e108854`.

Firmware `01.01.07.02` uses defaults commit `8a9fdac00623112c2e805222d610f65ee823343a`, release archive `QD_MAX4_01.01.07.02_20261123_Release.zip` with SHA-256 `8346fb7d6aaa729a5d4966f2ca8ef7affc194b31475ccd2b81633703ac6741fb`, firmware-manifest SHA-256 `498b120b31a32902b34da9d3ac52b3b301c163fdfa15d7b6b0adf8223455b261`, and SOC payload SHA-256 `d78b578c4d91969b2ddfa500f026858ef8da12b21d055d8c042615b1228bfd3e`.

QIDI's filament files are in `filament_config/` beside `config/`, byte for byte from `/home/qidi/QIDI_Client/resource/filament_config/` in the SOC payload. The config restore leaves them out. `scripts/generate_filament_catalog.py` builds the filament library in `installer/filaments/` from them, and migration tells an operator's changes from QIDI's with them and puts QIDI's files back from them. Firmware `01.01.06.03` to `01.01.06.05` ship no filament files.

- `01.01.07.01/filament_config/filament-0.2.json`: `7f11ee15a2436b279028e034194b068be5b6a4dda05d911774903dbb9a21bda2`
- `01.01.07.01/filament_config/filament-0.4.json`: `e5bea3b0f87f0462779a5d3c8847943f4b5ad22c31d731141a4367646dd1289d`
- `01.01.07.01/filament_config/filament-0.6.json`: `0b343b7305def5adf735ce6cb8f94bcc112ed61c0628dad5fdf9e76f157d7514`
- `01.01.07.01/filament_config/filament-0.8.json`: `f6e698a31922e2d84a1bb583b5a39127b847dbf428583b0f93004854e39d2176`
- `01.01.07.02/filament_config/filament-0.2.json`: `57e2116fc2d8c342556bb62a1160a9530de2192e6d9207b8aee4f12a9206747f`
- `01.01.07.02/filament_config/filament-0.4.json`: `0c925f6c4e11267b37aa912f2c94e4d419e251ad87121e695d9efcb402e01b72`
- `01.01.07.02/filament_config/filament-0.6.json`: `a9ffbfc8bacaddbdb80294010dc03d4a52b27585cc285fc8fcf8a86714bd804e`
- `01.01.07.02/filament_config/filament-0.8.json`: `ddb43b7468af58e07cf664fa5f2752377f1e2267ca48ddd6ecd84fb4e64871e1`

Legacy manual-install reset selects the restore root by detected firmware.

Excluded runtime files: `config/MCU_ID.cfg`, `config/box.cfg`, `config/fluidd.cfg`, and `config/saved_variables.cfg`.
