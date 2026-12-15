## MODIFIED Requirements

### Requirement: Runout setting on the touchscreen
Settings → Printer on the VO screen SHALL offer `vo_box_runout` as a choice of Pause, Same type, and Same type and color on the printers where VO UI's Settings → Printer offers it, saved with VO UI's command, showing the mode Klipper reports in use until one is saved.

#### Scenario: Choosing Same type
- **WHEN** an operator picks Same type under When a spool runs out on the VO screen
- **THEN** the printer saves the same variable as from VO UI, and VO UI shows Same type

### Requirement: Runout choices on the touchscreen
The VO screen's runout screen SHALL list the sources a runout can continue from, as `VO_RUNOUT_CONTINUE` accepts them: the matching Box slots, the one the runout setting would pick first and marked Suggested, and the external spool after a Box slot runout. It SHALL show for an external spool runout when a Box is connected, and say before a Box slot is chosen that it loads through the hub.

#### Scenario: External runout with a Box on the touchscreen
- **WHEN** the external spool runs out with a Box connected
- **THEN** the runout screen lists the matching Box slots instead of the pause card
