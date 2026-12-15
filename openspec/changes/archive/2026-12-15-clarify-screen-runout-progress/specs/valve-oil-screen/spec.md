# Spec Delta

## MODIFIED Requirements

### Requirement: Runout choices on the touchscreen
The VO screen's runout screen SHALL list the sources a runout can continue from, as `VO_RUNOUT_CONTINUE` accepts them: the matching Box slots, the one QIDI's reload would pick first, and the external spool after a Box slot runout. It SHALL show for an external spool runout when a Box is connected, and say before a Box slot is chosen that it loads through the hub.

The screen SHALL immediately distinguish a pending request from reported work and prevent duplicate submissions.

#### Scenario: External runout with a Box on the touchscreen
- **WHEN** the external spool runs out with a Box connected
- **THEN** the runout screen lists the matching Box slots instead of the pause card

#### Scenario: Choosing an installed spool
- **WHEN** more than four Box slots are eligible
- **THEN** the operator can page through all of them four at a time, see the slot, material and color when known, and distinguish the recommended spool from a replacement in the original slot
- **AND** paging does not send a command or move the external spool or retry controls

#### Scenario: Waiting for a reply
- **WHEN** an operator chooses a source or taps Resume and the printer has not replied
- **THEN** the first frame after accepting the tap identifies the requested source and shows the wait while tuning, cancel and emergency controls remain available under their normal conditions

#### Scenario: Loading a replacement in 1D
- **WHEN** an operator chooses the new spool in 1D and the printer subsequently reports continuation from 1D and resume together
- **THEN** the operator sees the request immediately, followed by one active operation for 1D with the reported step if available, without clipped text or an instruction for the external spool
- **AND** an additional tap cannot submit a second choice, and the normal print view returns when printing resumes

#### Scenario: External spool selected
- **WHEN** the operator continues from the external spool after a Box runout
- **THEN** the waiting view identifies the external spool and retains its hot-nozzle loading guidance when applicable

#### Scenario: Failure or uncertain outcome
- **WHEN** a continuation fails or the connection is lost before its outcome is known
- **THEN** the screen distinguishes a reported failure from an unknown outcome, stops indicating live work on stale data and never retries on its own
- **AND** after reconnection or restart it reflects the current job and pause state rather than a previous attempt
