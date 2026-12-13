## Context

Screen scrolls by pixels. Time zone and Timelapse scroll by rows. Each draws its own position indicator.

## Goals / Non-Goals

Match Files without changing how far a drag moves each list.

## Decisions

Remove the three drawing blocks and the space Timelapse reserves for its bar. Keep the existing scroll limits, clipping and touch handling.

Screen scrolls by pixels, so a row cut off at the bottom shows there is more, as in Files. Time zone and Timelapse show whole rows only, so their last row ends cleanly and the list looks complete. While more rows lie below, they fade the bottom of the last shown row into the card, clear of its rounded corners.

## Risks / Trade-offs

The bars no longer show the scroll position. Document the drag on Screen and check that the last controls remain reachable on both panel sizes.
