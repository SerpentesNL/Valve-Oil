## Why

A Max 4 logged nine missed X motor cycles during print start. After the SD reset the touchscreen offered Print again with only a Cancelled label. The operator couldn't tell who stopped the print or whether it could resume.

## What Changes

Keep the file and slip with the monitor's decision. Show the cause and safe next steps on the print screen. After acknowledgement only the last print’s status changes to Auto-cancelled, on the VO screen and in Valve Oil UI.

## Capabilities

### Modified Capabilities

- `valve-oil-screen`: Explain a step-loss stop after the active file clears.
- `valve-oil-ui`: Home marks the last print auto-cancelled.

## Impact

Only the monitor's status, the native print and Home cards, and Valve Oil UI's last print change. The browser has console access and doesn't use the panel's result navigation. No change to motion, recovery or the choice of pause or cancel.
