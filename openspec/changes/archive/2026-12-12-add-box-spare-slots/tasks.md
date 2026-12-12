## 1. Printer

- [x] 1.1 Grab inserted Box slots at once on Valve Oil's motion queues, during prints and between them, and between prints with tag reads on and the hub clear run them to the hub one at a time
- [x] 1.2 Add `VO_BOX_SLOT_EJECT` for a slot the printing print doesn't use, and publish `print_slots`, `moving`, and `queued`
- [x] 1.3 Make QIDI's slot motions, spool roll, slot jog, and motors off wait for or leave alone the slots Valve Oil moves, and move one slot motor at a time while printing
- [x] 1.4 Install the module with the package, and correct the RFID read command in the QIDI Box observations
- [x] 1.5 Unit and flow tests: inserts while printing, paused, and between prints, tag reads on and off, the hub occupied, several inserts, one move at a time while printing, a hub run sent twice, ejects that clear, fail, clear during the last piece, or are refused, and QIDI motion during a grab or an eject's last piece
- [x] 1.6 Leave QIDI's insert handling as on stock while a print is paused

## 2. Valve Oil UI

- [x] 2.1 Offer Edit and Eject while printing for a slot the print doesn't use, with Eject sending `VO_BOX_SLOT_EJECT`

## 3. VO screen

- [x] 3.1 Offer the same Edit and Eject on the Box tab while printing, with a fixture

## 4. Docs

- [x] 4.1 `docs/qidi-box.md` "Inserting filament" and "Ejecting during a print", the `docs/settings.md` row, and `docs/valve-oil-ui.md`
- [x] 4.2 `CHANGELOG.md` line
