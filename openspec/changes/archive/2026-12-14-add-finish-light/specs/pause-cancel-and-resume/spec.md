## ADDED Requirements

### Requirement: Finished print light
On printers with QIDI's RGB light, when a print completes while `VO_LIGHT_EFFECT` shows QIDI's status light, the light SHALL breathe through `VO_LIGHT_EFFECT EFFECT=breathe` in the accent saved in Moonraker's database (`identity.color` in `valve_oil_ui`), or in Valve Oil's amber `#f2b05a` when none is saved or Moonraker doesn't answer. A cancelled or failed print, or a light showing another effect or off, SHALL NOT light. `vo_finish_light` `0` turns it off.

#### Scenario: A print completes
- **WHEN** a print completes on a printer whose accent is purple and whose light shows the status light
- **THEN** the light breathes purple, and Valve Oil UI and the VO screen show Breathe

#### Scenario: A cancelled print
- **WHEN** the operator cancels a print
- **THEN** the light doesn't breathe

#### Scenario: The operator's own effect
- **WHEN** a print completes while the light shows Rainbow
- **THEN** the light keeps showing Rainbow

#### Scenario: Klipper restarts after a finish
- **WHEN** Klipper restarts while the light breathes for a finished print
- **THEN** the light shows QIDI's status light and doesn't breathe again

### Requirement: Finished print light ends
The finished print light SHALL go back to the status light, with the colors `VO_LIGHT_EFFECT` had before, when the next print starts or `vo_finish_light` is turned off. An effect or color set meanwhile SHALL be left as set, and turning the light on after turning it off SHALL bring back the status light. Valve Oil UI SHALL offer `vo_finish_light` in Settings → Printer on printers with the RGB light.

#### Scenario: The next print starts
- **WHEN** the next print starts while the light breathes for the last one
- **THEN** the light goes back to QIDI's status light

#### Scenario: The operator changes the light
- **WHEN** the operator picks Solid while the light breathes for a finished print, then starts a print
- **THEN** the light stays Solid

#### Scenario: Turned off and on again
- **WHEN** the operator turns the light off while it breathes for a finished print, then turns it on
- **THEN** the light shows QIDI's status light
