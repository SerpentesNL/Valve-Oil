# Design

## Context

Valve Oil UI's languages are i18next JSON files that `scripts/check-i18n.mjs` holds to English's keys, so a missing Hungarian message fails the build. The VO screen's Russian comes from `Language::select(english, russian)` and the `text()` table, both keyed by the English text.

## Decisions

- Hungarian on the VO screen is a third table keyed by the English text, which `select` and `text` look up, with Hungarian arms in the formatters that build text from values. A string the table lacks shows in English, as unknown text does for Russian. Running every fixture's layout and fit test in Hungarian too catches labels that don't fit.
- The emergency stop and the print card's Cancel get their own catalog functions (`i18n::estop`, `i18n::cancel_print`). English and Russian keep the shared Stop and Cancel. Hungarian says Vészstop, as Valve Oil UI does, and Megszakít, a shorter form of Valve Oil UI's Megszakítás that fits beside Pause and Tune.
- Where Hungarian is too long for a touchscreen control, the VO screen uses a shorter phrase than Valve Oil UI, as Russian already does (Térkép ellenőrizve beside Ellenőriztem a mentett térképet).

## Risks

- Each later change to VO screen text needs a Hungarian entry, or that text shows in English. Valve Oil UI's check fails on a missing message, so its messages can't fall behind unnoticed.
