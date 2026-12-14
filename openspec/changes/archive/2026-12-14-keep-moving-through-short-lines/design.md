## Context

`ToolHead._handle_step_flush` runs from motion_queuing's flush timer before each step generation. In the main state it compares the step generation time with the planned moves' end (`print_time`) and, once they meet, calls `_flush_lookahead(is_runout=True)`. That plans the whole lookahead ending in a stop and enters the priming state, where moves collect until 2.5 s of them, timed at their commanded speed, are queued or the input pauses for 0.1 s. While a print file is read, each move pushes that 0.1 s timer back. Upstream Klipper v0.14 has the same check, with a 1.0 s plan and a 0.45 to 0.70 s step lead, the same gap.

## Decisions

- **Settled moves first.** At the would-be runout, `_process_lookahead(lazy=True)` plans the moves whose junction speeds are final, as the next move's own lazy flush would. If the planned moves now reach past the step generation time, the main state continues with no stop. Otherwise the runout goes ahead as before, so steps are never generated for a move with no planned end.
- **No new timer or constant.** The check runs where the runout check already runs, inside the same flush callback, which the toolhead registers as allowed to add moves. The old runout already planned moves and ran their timing callbacks there.

## Verification

A timed replay drives the real `toolhead.py` and `motion_queuing.py` with a virtual clock. Each G-code line costs 2.6 ms of main loop, from the field log (1,138 lines and 2.97 s of Klipper CPU while the lead drained), the reader yields every 25 ms as dev's does, and step generation costs up to 0.18 s per second of steps. Over the reporter's 14,083 lines before the print first paused, dev runs out 6 times, with standstills of 1.6 to 2.6 s. With the change there are no runouts or standstills, up to 8 ms a line, where dev runs out 9 times with standstills of 9 to 12.5 s. Five 400 KB slices from elsewhere in the same file, at 2.6 and 5 ms a line, go from 0 to 19 runouts on dev to none.

The replay doesn't model step compression, the serial queues, the boards' clocks, bed mesh, pressure advance, input shaping, or the real reactor's timer order, so it shows where Klipper plans a stop, not whether a board gets steps late. With the reader yielding only every 0.73 s, as 26.12.03.2's did at each 8 KB read, the release's runouts start at about 3.5 ms a line.

Measured on the Max 4 (Python 3.9, nice 19, idle, no motion), the replay of those 14,083 lines took 4.47 to 4.54 s of CPU on dev and 3.91 to 4.11 s with the change, in four alternating runs of each, with the replay's own line parsing in both.

## Risks / Trade-offs

- [Settled moves are planned a little earlier than the next move would plan them] → Only at a would-be runout, and only moves whose speeds are already final.
- [Main-loop blocks] → A block longer than the moves left still ends in one runout and stop, as before.
- [QIDI's compiled timing callbacks run inside the step flush] → The old runout ran them there too, and this runs a subset of the same callbacks.
