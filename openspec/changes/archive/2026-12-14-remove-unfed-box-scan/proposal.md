# Proposal

## Why

On a Max 4, reading a spool at an empty 1B inlet turned the spool without giving the operator a usable result. The reader also covers 1A. Seeing a tag does not establish which spool it belongs to.

## What Changes

- Offer a manual read only with filament at the slot inlet.
- **BREAKING** Remove the separate turn, tag selection and acceptance commands for empty inlets.

## Capabilities

### Modified Capabilities

- `qidi-box-heat-and-spools`: Manual Box tag reads with filament loaded.

## Impact

Klipper, Valve Oil UI and the VO screen lose the manual scan flow. Controller reads still identify spools for Spoolman. Tag writing and reader diagnostics are independent operations.
