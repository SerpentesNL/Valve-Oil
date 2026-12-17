## ADDED Requirements

### Requirement: Quiet hours on the touchscreen
Settings → Printer on the VO screen SHALL offer the quiet hours settings VO UI's Settings → Printer offers on the printer, with the hours in the printer's clock format, saved with VO UI's commands. It SHALL refuse a start hour the same as the end hour, as VO UI does. While quiet hours slow a running print, the VO screen's in-print Tune SHALL say so as VO UI does.

#### Scenario: Setting the hours
- **WHEN** an operator sets quiet hours from 23 to 7 on the VO screen
- **THEN** the printer saves the same variables as from VO UI, and VO UI shows 23 to 7
