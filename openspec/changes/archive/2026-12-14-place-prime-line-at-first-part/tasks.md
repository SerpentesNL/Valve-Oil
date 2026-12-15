# Tasks

## 1. Prime line

- [x] 1.1 Add `_VO_PRIME_LINE_START` and `_VO_PRIME_LINE_DRAW` to `vo_prime_handoff`, reading ahead in the print file to where the print first extrudes after `_VO_PRIME_RETRACT`, and test OrcaSlicer's retract, travel and unretract, a first part at the right edge, the Smart 5's X 160 limit, and the fallbacks.
- [x] 1.2 Call them from every printer's OrcaSlicer and QIDI Studio start G-code, update the start-print contracts and their views, and test a first part right of the first layer's middle and at its right edge on every printer and slicer pack.

## 2. Delivery

- [x] 2.1 Describe the placement in docs/print-start.md and CHANGELOG.md.
- [x] 2.2 Run the checks for the changed paths.
