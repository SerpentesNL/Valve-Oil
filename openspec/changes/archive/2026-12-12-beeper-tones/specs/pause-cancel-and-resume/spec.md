## MODIFIED Requirements

### Requirement: External spool load alert tunes
`vo_load_alert_tune` SHALL be `fanfare` (the default), `chime`, `cuckoo`, `arcade`, `robot`, `waltz`, or `off`, which plays nothing. Each tune SHALL play its notes at their own pitches, or its rhythm on a beeper left on/off. Each note and gap SHALL be at least 100 ms, and the beeper SHALL end off. The alert SHALL NOT move a motor, heat, or change QIDI's flow.

#### Scenario: Tune off
- **WHEN** `vo_load_alert_tune` is `off` and an external spool load waits for filament
- **THEN** the beeper stays silent, and the light still breathes amber unless `vo_load_alert_light` is `0`

### Requirement: External spool load alert settings and test
Valve Oil UI SHALL show `vo_load_alert_tune` and, on printers with the RGB light, `vo_load_alert_light` in Settings → Printer, with a Play button that runs `VO_LOAD_ALERT_TEST` for the chosen tune. `VO_LOAD_ALERT_TEST [TUNE=] [PART=call|answer|both]` SHALL play a tune's call, answer, or both on the beeper, defaulting to the saved tune and both. It SHALL refuse an unknown tune or part, and a printer without a beeper.

#### Scenario: Previewing a tune
- **WHEN** the operator chooses Robot and presses Play
- **THEN** the beeper plays Robot's call, then its answer
