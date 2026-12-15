# Tasks

## 1. The VO screen

- [x] 1.1 `Saver::Image` (`image`, "Custom image") in the VO screen's prefs, drawn across the screen without moving, and the clock when its picture is missing or doesn't decode
- [x] 1.2 Look at `config/vo_screensaver.jpg` on sleeping, on Settings → Screen, and on Moonraker's notice of a change to it; decode it on a thread while it shows or Settings draws it, and drop it otherwise
- [x] 1.3 Offer Custom image on the screensaver page once a picture is saved, with its Russian name
- [x] 1.4 Show a screensaver chosen in VO UI while the screen sleeps at once
- [x] 1.5 The `saver-image` fixture and the picture in `settings-screensaver`, with tests for the decode, a replaced file, and dropping the picture on waking
- [x] 1.6 Rebuild the committed `vo-services`

## 2. VO UI

- [x] 2.1 Custom image in Settings → Touchscreen, asking for a picture when there's none, and the Picture row with Replace
- [x] 2.2 The crop dialog: drag and zoom under a frame of the screen's shape, saved at 800x480 as a JPEG in the config root; tests for the crop
- [x] 2.3 English, Spanish, and Russian text
- [x] 2.4 The Custom image mockup in `ui/dev/vo-screen/screensaver.tsx`

## 3. Docs

- [x] 3.1 `docs/vo-screen.md` and `docs/settings.md`
- [x] 3.2 The CHANGELOG.md line
