# Spec Delta

## MODIFIED Requirements

### Requirement: Runout choices on the touchscreen
The VO screen's runout screen SHALL list the sources a runout can continue from, as `VO_RUNOUT_CONTINUE` accepts them: the matching Box slots, the one QIDI's reload would pick first, and the external spool after a Box slot runout. It SHALL show for an external spool runout when a Box is connected, and say before a Box slot is chosen that it loads through the hub, even under an error.

The screen SHALL show a pending request at once and prevent duplicate submissions.

#### Scenario: External runout with a Box on the touchscreen
- **WHEN** the external spool runs out with a Box connected
- **THEN** the runout screen lists the matching Box slots instead of the pause card

#### Scenario: Choosing an installed spool
- **WHEN** more than four Box slots are eligible
- **THEN** the operator can page through all of them four at a time, see the slot, material and color when known, and distinguish the Suggested spool from a replacement in the original slot
- **AND** paging does not send a command or move the external spool or retry controls

#### Scenario: Trying the slot that ran out again
- **WHEN** a Box slot runs out
- **THEN** Try again shows only while that slot has filament at its inlet and isn't already offered as a new spool

#### Scenario: Waiting for a reply
- **WHEN** an operator chooses a source or taps Resume and the printer has not replied
- **THEN** the first frame after accepting the tap identifies the requested source and shows the wait while tuning, cancel and emergency controls remain available under their normal conditions

#### Scenario: Loading a replacement in 1D
- **WHEN** an operator chooses the new spool in 1D and the printer subsequently reports continuation from 1D and resume together
- **THEN** the operator sees the request immediately, followed by one active operation for 1D with the reported step if available, without clipped text or an instruction for the external spool
- **AND** an additional tap cannot submit a second choice, and the normal print view returns when printing resumes

#### Scenario: External spool selected
- **WHEN** the operator continues from the external spool after a Box runout
- **THEN** the waiting view identifies the external spool and keeps its hot-nozzle loading guidance
- **AND** a plain Resume after an external spool runout shows no loading guidance

#### Scenario: Answered without reported work
- **WHEN** Moonraker answers a request without an error and the printer reports no continuation or resume within two seconds while the print stays paused
- **THEN** the choices return, with the printer's error when it reports one

#### Scenario: No answer
- **WHEN** neither an answer nor reported work arrives within 120 seconds of a request
- **THEN** the choices return with a warning that the printer hasn't confirmed the request, and nothing is sent until the operator taps a choice

#### Scenario: Failure or lost connection
- **WHEN** a continuation fails, or the connection is lost before its outcome is known
- **THEN** the screen shows the reported failure with the choices and never retries on its own
- **AND** after reconnection or restart it reflects the current job and pause state, keeping only a request Moonraker hasn't answered yet
