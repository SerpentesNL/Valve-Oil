## Why

With 1A loaded, every Read tag request for 1B returned QDE_004_011. The button still looked usable and the operator saw no reason to stop retrying.

## What Changes

Show which filament needs unloading instead of offering a manual read that QIDI will refuse. Leave unloading, writing and automatic detection alone.

## Capabilities

### Modified Capabilities

- `qidi-box-heat-and-spools` — manual tag reads in both interfaces.

## Impact

Valve Oil UI and the VO screen use existing Box status. No firmware or inventory changes.
