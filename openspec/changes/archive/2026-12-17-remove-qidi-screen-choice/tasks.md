## 1. Touchscreen ownership

- [x] 1.1 Let the start check start the VO screen while it is installed and hasn't fallen back, and QIDI's app only while the VO screen isn't installed.
- [x] 1.2 Draw the fallback screen from the fallback unit in place of starting QIDI's app, keep the unit active while it shows, and carry the install screens' glyphs in the installed check.
- [x] 1.3 Treat the fallback unit as the app on the screen in the installer's stop, start, and restart, and in the install watcher's start.
- [x] 1.4 Remove the choice record on every install and update, and say so where it held QIDI's app.

## 2. Install and Try again

- [x] 2.1 Remove the touchscreen question, `--keep-stock-screen`, and the summary's touchscreen row, refuse `--keep-stock-screen` with why, and show the move from QIDI's app in the summary.
- [x] 2.2 Refuse an install or update on a touchscreen the VO screen can't draw on before anything changes, and drop the retirement of a VO screen from such a touchscreen.
- [x] 2.3 Turn the installer's `screen` mode into Try again.

## 3. Status service and the two UIs

- [x] 3.1 Report the VO screen, the fallback screen, or QIDI's app in the status's `screen` block with Try again's refusals, and take Try again on `POST api/screen`.
- [x] 3.2 Remove the touchscreen switch from the VO screen's Settings → Screen.
- [x] 3.3 Remove the app choice from VO UI's Settings → Touchscreen, keeping the fallback notice and Try again, in every language.

## 4. Checks, docs, and release

- [x] 4.1 Update the tests, the safety property for the screen's start, and the unreached call sites.
- [x] 4.2 Update the VO screen, settings, install, and under-the-hood docs.
- [x] 4.3 Add the CHANGELOG.md lines and bump the version.
