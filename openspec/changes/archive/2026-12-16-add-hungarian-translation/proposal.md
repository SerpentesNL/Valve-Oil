# Proposal

## Why

An operator offered a Hungarian translation of Valve Oil UI and the VO screen in issue #758, tested on a Max 4. Valve Oil UI and the VO screen offer English and Russian on the touchscreen and English, Spanish, and Russian in the browser, so Hungarian operators read both in English.

## What Changes

- Add Hungarian to Valve Oil UI's language picker, with every message translated, and preload the Latin Extended font its ő and ű need.
- Add Hungarian to the VO screen's **Settings → Screen → Language**, translating all Valve Oil-owned text, including installer steps, update and Wi-Fi outcomes, runout cards, and the 12-hour clock.
- Name every language in its own name on the VO screen, in Valve Oil UI's order, as Valve Oil UI's picker does.
- Give the emergency stop and the print card's Cancel their own wording where Hungarian tells them apart from the Stop and Cancel used elsewhere.
- Add a Hungarian column to the translation glossary.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `valve-oil-screen`: the VO screen offers Hungarian and names each language in its own name.

## Impact

- `ui/src/i18n/` messages, language list, glossary, and the font preload in `ui/vite.config.ts`.
- `rust/crates/vo-screen/` catalog, formatters, settings row, fixtures, and layout tests.
- Leaves out Spanish on the VO screen, which nobody has asked for there.
