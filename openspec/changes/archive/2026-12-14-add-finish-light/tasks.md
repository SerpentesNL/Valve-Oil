## 1. Klipper module

- [x] 1.1 `vo_finish_light`: on a print completing over the status light, read the accent from Moonraker's socket on a thread and breathe it through `VO_LIGHT_EFFECT`, or Valve Oil's amber without one; put the status light and colors back at the next print start or when `vo_finish_light` turns off; leave a light changed meanwhile; after the light is turned off, set `last_effect` and the colors back.
- [x] 1.2 Its section in `lights.cfg` and its entry in `installer/package.yaml`.
- [x] 1.3 Tests: the accent and the next print, the colors from before, no accent or no Moonraker, a short accent, a paused print that completes, cancelled and failed prints, Klipper ready on a completed print, the operator's effect or the light off, the setting off and turned off while lit, a light changed while lit, off then on, a print started before Moonraker answers, no RGB light.

## 2. Valve Oil UI

- [x] 2.1 `vo_finish_light` in Settings → Printer's Alerts group on printers with the RGB light; en, es, ru.

## 3. VO screen

- [x] 3.1 The switch in Settings → Printer, saved with VO UI's command, its Russian label, fixtures, and tests; rebuild `vo-services`.

## 4. Docs

- [x] 4.1 `docs/print-start.md` (Finished print light), `docs/settings.md`, `docs/valve-oil-ui.md`, `docs/vo-screen.md`, `CHANGELOG.md`.
