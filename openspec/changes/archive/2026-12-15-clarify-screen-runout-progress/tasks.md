# Tasks

## 1. Runout feedback

- [x] 1.1 Reproduce the Russian runout overlap with the actual font and icons. Trace input, dispatch and first paint with a delayed reply independently of printer work.
- [x] 1.2 Page eligible Box sources four at a time, mark the suggestion and the replacement, and separate choosing a source from waiting for the printer. Keep Resume distinct from source selection, retain external loading guidance when applicable and keep Tune, Cancel and emergency controls reachable.
- [x] 1.3 Reconcile the pending tap, reported source, task step and resume state into one status. Prevent repeat submissions and handle failures, timeouts, reconnects and restarts without replay.
- [x] 1.4 Schedule a bounded activity indicator only while visible and fresh, without extra printer polling.

## 2. Verification and delivery

- [x] 2.1 Exercise replacement in 1D, another Box slot on a later page, external loading, ordinary Resume, double taps, interrupted attempts and return to printing. Check touch targets and text at both panel scales with Russian fixtures.
- [x] 2.2 Verify incremental redraw against full frames, activity stopping and unchanged sampling. Check the neighboring ordinary pause view.
- [x] 2.3 Update the operator guidance in docs/qidi-box.md and add the visible change to CHANGELOG.md.
- [x] 2.4 Run the vo-screen tests, formatting and lint checks. Rebuild the packaged program, sync and archive the change, and run the changed-path checks before review.
