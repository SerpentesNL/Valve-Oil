## Context

Screen scrolls by pixels. Time zone and Timelapse scroll by rows. Each draws its own position indicator.

## Goals / Non-Goals

Match Files without changing how far a drag moves each list.

## Decisions

Remove the three drawing blocks and the space Timelapse reserves for its bar. Keep the existing scroll limits, clipping and touch handling.

## Risks / Trade-offs

The bars no longer hint at more rows. Document the swipe and check that the last controls remain reachable on both panel sizes.
