# QIDI Smart 5 stock config snapshots

Source repository: https://github.com/thelegendtubaguy/Qidi-Smart5-Defaults

Runtime restore path: `installer/runtime/legacy_manual_install.py`.

Bundled restore roots:

- `installer/stock/qidi-smart5-defaults/firmwares/01.01.02.01/config/`

Firmware `01.01.02.01` uses defaults commit `c8e9da1609d29fb3b4ed567ea4b0c216873b7c33`, release archive `S5_01.01.02.01_20261016_Release.zip` with SHA-256 `5677f126716aaa0c084c02a787145bc911cd346badd87cca350cecaeebbc041e`, firmware-manifest SHA-256 `854c31f880ef7d783ea70364456a38912673c7ef90b07d9c0b1ca24fde90d21b`, and SOC payload SHA-256 `6630997ca6bf99bdb8519fdddab3f8b522d91eeb58cf5344b5fcde47a066add7`. QIDI ships these files with CRLF line endings, and the snapshot keeps them; only copyright e-mail addresses are redacted.

The Smart 5's SOC versions repeat the Plus 5's, so the installer keys Smart 5 firmware as `smart5-<version>`; the snapshot directory keeps QIDI's version.

QIDI's filament files are in `filament_config/` beside `config/`, byte for byte from `/home/qidi/QIDI_Client/resource/filament_config/` in the SOC payload. The config restore leaves them out. `scripts/generate_filament_catalog.py` builds the filament library in `installer/filaments/` from them, and migration tells an operator's changes from QIDI's with them and puts QIDI's files back from them.

- `01.01.02.01/filament_config/filament-0.2.json`: `7f11ee15a2436b279028e034194b068be5b6a4dda05d911774903dbb9a21bda2`
- `01.01.02.01/filament_config/filament-0.4.json`: `e5bea3b0f87f0462779a5d3c8847943f4b5ad22c31d731141a4367646dd1289d`
- `01.01.02.01/filament_config/filament-0.6.json`: `0b343b7305def5adf735ce6cb8f94bcc112ed61c0628dad5fdf9e76f157d7514`
- `01.01.02.01/filament_config/filament-0.8.json`: `f6e698a31922e2d84a1bb583b5a39127b847dbf428583b0f93004854e39d2176`

Legacy manual-install reset selects the restore root by detected firmware.

Excluded runtime files: `config/MCU_ID.cfg`, `config/box.cfg`, `config/fluidd.cfg`, and `config/saved_variables.cfg`.
