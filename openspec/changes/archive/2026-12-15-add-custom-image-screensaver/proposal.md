# Proposal

## Why

An operator asked for a screensaver that shows their own picture, a wallpaper, logo, or artwork, full screen while the printer is idle, chosen and replaced from VO UI without rebuilding Valve Oil. None of the screensavers shows anything of the operator's own.

## What Changes

- A **Custom image** screensaver shows the operator's picture across the whole VO screen, with nothing over it. It stands still, as the operator asked, unlike the other screensavers.
- VO UI's Settings → Touchscreen offers Custom image. Choosing it without a picture asks for one first. Any picture the browser opens is cropped there to the screen's shape, by dragging and zooming, scaled to 800x480, and saved on the printer in Moonraker's config folder, which restarts and updates keep. A **Picture** row with **Replace** shows while Custom image is chosen.
- The VO screen offers Custom image on its screensaver page once a picture is saved. A picture that's missing or doesn't decode shows the clock, as a screensaver with nothing to show does.
- A screensaver chosen in VO UI while the VO screen sleeps shows at once.

## What's left out

- Choosing or cropping a picture on the VO screen. The picture comes from a computer or phone, which is where VO UI runs.
- More than one picture, or a slideshow. Nobody asked for it.
- A way to delete the picture. Choosing another screensaver stops it showing, and the file is about 100 KB.

## Capabilities

### New Capabilities

### Modified Capabilities
- `valve-oil-screen`: a requirement for Custom image and its picture, a screensaver chosen in VO UI while the screen sleeps shows at once, and the rule that nothing stays lit in one place leaves Custom image out.

## Impact

- `rust/crates/vo-screen` (the screensaver, reading and dropping its picture, the screensaver page), its fixtures, and the committed `vo-services`.
- `ui/` (Settings → Touchscreen, the crop dialog, translations) and the mockups in `ui/dev/vo-screen/`.
- `docs/vo-screen.md`, `docs/settings.md`, and the changelog.
