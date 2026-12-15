# Proposal

## Why

The prime line ends at the left edge of the whole first layer, because that's all the slicer tells the start G-code. On a plate whose print starts on a part at the front right, the line is drawn under the part at the front left and the nozzle crosses the bed to the first part ([issue #719](https://github.com/thelegendtubaguy/valve-oil/issues/719)). Neither OrcaSlicer nor QIDI Studio gives the start G-code the first part's position, and the slicer orders the parts after it writes the start G-code.

## What Changes

- Klipper reads ahead in the print file to where the print first extrudes after the start G-code, and the prime line ends in front of that point. The line stays 10 mm in front of the whole first layer, so only its X changes.
- The line runs toward that point from the right, as before, or from the left when there's no room on its right. It stays on the bed, and left of X 160 on the Smart 5.
- When the file can't be read or doesn't say within its first quarter megabyte after the start G-code, the line ends at the first layer's left edge as before. The fixed fallback line, used when there's no room in front of the first layer, doesn't change.
- Every printer's OrcaSlicer and QIDI Studio start G-code calls Klipper for the travel to the line and for the line itself. The slicer keeps the line's speeds and filament amounts.

## Capabilities

### Modified Capabilities

- `print-start`: the prime line ends in front of where the print first extrudes.
- `motion-and-hardware`: the Smart 5's prime line stays left of X 160 whichever way it runs.

## Impact

`vo_prime_handoff`, the start G-code in both slicer packs for every printer, the start-print contracts, docs, and tests change. Files sliced with the earlier start G-code keep their line at the first layer's left edge. The line's Y, length, speeds, and filament amounts and the fixed fallback stay as they are. Moving the line in Y, in front of a first part at the back, is left out, because the slicer gives the start G-code no outline of the other parts the line would have to clear.
