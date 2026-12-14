## 1. Klipper

- [x] 1.1 `ToolHead._handle_step_flush`: at a would-be runout, lazily flush the lookahead first, and run the runout only if step generation still reaches the planned moves' end. Verify `test_step_underrun.py`: infill of 0.4 mm lines at F27000 read at 3 ms a line plans no standstill and no stall, and settled moves in the lookahead are planned without a stop, both failing without the change; moves that stop coming, and step generation past the settled moves, still end the planned moves at a standstill with the lookahead empty, with and without the change.

## 2. Release

- [x] 2.1 `CHANGELOG.md` line for the stops in dense infill and the slips they led to.
- [x] 2.2 `openspec validate keep-moving-through-short-lines --strict` and `.venv-thr/bin/python scripts/check_changed.py` pass.
