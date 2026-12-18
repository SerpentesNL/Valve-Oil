## REMOVED Requirements

### Requirement: Valve Oil UI's Settings read Valve Oil's status only as often as it changes
**Reason**: Settings → Klipper is gone (#769).
**Migration**: "Valve Oil UI reads Valve Oil's status only as often as it changes" keeps the same polling without Settings → Klipper.

## ADDED Requirements

### Requirement: Valve Oil UI reads Valve Oil's status only as often as it changes
Valve Oil UI SHALL read Valve Oil's status for Settings' Valve Oil row and for About once when they open. It SHALL poll it for Settings → Touchscreen every 30 seconds and when a print starts or ends, for the Updates screen every 10 seconds, and every 2 seconds while an update or another job runs. The printer's clock SHALL come with each status answer and be read on its own only when it is a minute old and the tab is shown.

#### Scenario: Settings left open during a print
- **WHEN** an operator leaves Settings → General open in a browser tab for an hour of printing
- **THEN** the page reads Valve Oil's status once, when Settings opened, plus once for each change in Valve Oil's printer warnings

#### Scenario: A print ends with Settings → Touchscreen open
- **WHEN** a print ends while Settings → Touchscreen is shown
- **THEN** the page reads the status at once, and the switch is offered again as soon as the printer allows it
