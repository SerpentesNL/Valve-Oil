# Tasks

## 1. Valve Oil UI

- [x] 1.1 Add the Hungarian messages, the `hu` language, and the Latin Extended font preload; verify `node scripts/check-i18n.mjs`, `npm test`, `npm run typecheck`, and `npm run build`.
- [x] 1.2 Add the Hungarian column to `ui/src/i18n/GLOSSARY.md`.

## 2. VO screen

- [x] 2.1 Add `Language::Hungarian`, its table, and Hungarian formatter arms, including the runout card with no matching slot and the 12-hour clock; verify every Russian table entry and every literal and constant passed to `select` or `tr` has a Hungarian entry.
- [x] 2.2 Name each language in its own name, in Valve Oil UI's order, and move the emergency stop and print card Cancel wording into the catalog.
- [x] 2.3 Add `-hu` fixtures and run every fixture's layout and fit tests in Hungarian; verify `cargo test -p vo-screen`, and that no fixture shows Hungarian text cut short.

## 3. Docs

- [x] 3.1 List Hungarian in `README.md`, `docs/valve-oil-ui.md`, `docs/vo-screen.md`, `ui/README.md`, and the VO screen's README, and add the CHANGELOG line.
