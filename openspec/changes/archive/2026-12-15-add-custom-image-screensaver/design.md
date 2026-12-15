# Design

## The picture

VO UI makes the picture the VO screen shows, so the printer never decodes a phone photo. The browser decodes whatever the operator picks, the operator drags and zooms it under a frame of the screen's 5:3 shape, and the crop is drawn at 800x480 over black (for a transparent PNG) and encoded as a JPEG at quality 0.9, about 100 KB. It's uploaded through Moonraker to `config/vo_screensaver.jpg`, beside Valve Oil's other `vo_` files, which installs, updates, and uninstall leave alone. The Q2's 480x272 panel draws the same 800x480 screen scaled, so one picture fits every printer.

## On the VO screen

The screen looks at the file's size and modified time when it goes to sleep, when Settings → Screen opens, and when Moonraker reports a change to it in the config root. It decodes the file on a thread of its own while Custom image shows or Settings draws it, and drops the 1.5 MB picture otherwise, as the Gallery drops its pictures. A decode for a file that changed meanwhile is thrown away and done again. A file put there by hand is decoded with the size limit and scaled decode the timelapse pictures use, and fitted inside the screen. Until the picture is decoded the screen is black, and a file that's missing or doesn't decode shows the clock.

The picture is drawn once and the frame doesn't change until the file does, so standby on Custom image costs the screen nothing but Klipper's readings, which every screensaver but Logo and Spools reads.
