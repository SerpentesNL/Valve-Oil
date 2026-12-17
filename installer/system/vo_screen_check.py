# vo:screen-check
"""Which touchscreen app may start, and the screen that stands in for the VO screen when it can't run.

Installed by Valve Oil as /usr/local/lib/vo_screen_check.py, with the install screens' glyphs in FONT, and run as root
by systemd:

  vo_screen_check.py vo-screen     ExecCondition= of vo-screen.service
  vo_screen_check.py qidi-client   ExecCondition= in Valve Oil's drop-in on qidi-client.service
  vo_screen_check.py fallback      vo-screen-fallback.service, the VO screen's OnFailure= unit

While Valve Oil is installed the VO screen is the touchscreen app. It may start while it is installed and enabled and
hasn't fallen back this boot. Enabled is the link `systemctl enable` makes (ENABLED). QIDI's app may start only while
the VO screen isn't installed, as partway through an install, a rollback, or an uninstall. Exit 0 lets the start go on
and exit 1 skips it. systemd counts 1 to 254 from ExecCondition= as a skipped start, not a failure, and leaves the app
that is running alone. An error reading the files lets QIDI's app start and keeps the VO screen from starting, so the
touchscreen never has neither app.

The fallback runs once the VO screen's unit has given up restarting it. It records why, with the VO screen's last error
from the journal, in FALLBACK under /run, which the next boot clears, and draws the fallback screen. That screen says
the VO screen stopped, shows its last error, and says to open Valve Oil UI or restart the printer. Its unit stays
active while the screen shows it, so the installer stops and starts it like an app (installer/runtime/touchscreen.py),
and each start draws it again from the record. Started with no record while the VO screen hasn't failed, it draws
nothing and exits 1.

The screen is drawn with nothing but Python's standard library, as the boot animation player draws (vo_boot_animation
.py), on a framebuffer of any size, 16, 24, or 32 bits a pixel, turned on a portrait framebuffer. Its text is Montserrat
from the install screens' glyphs (installer/runtime/vo_screen_service.py font_data), in larger styles where the upright
screen is at least LARGE_HEIGHT tall and smaller ones below. FONT holds them as base64 of
b"VOTU", version 1, then zlib-compressed index length (<I), the index as JSON, and the glyph masks, as
installer/runtime/touch_canvas.py reads them.
"""
import base64
import fcntl
import glob
import json
import os
import struct
import subprocess
import sys
import time
import zlib

FONT = None

FALLBACK = "/run/vo-screen-fallback.json"
VO_SCREEN = "vo-screen.service"
UNIT_FILE = "/etc/systemd/system/" + VO_SCREEN
ENABLED = "/etc/systemd/system/multi-user.target.wants/" + VO_SCREEN
# The program the VO screen runs from, `vo-services screen` (installer/runtime/vo_services.py PROGRAM_FILE).
PROGRAM = "/usr/local/lib/valve-oil/vo-services"
# The VO screen exits with this (EX_CONFIG) on a panel whose size or rotation it doesn't know. Its unit doesn't
# restart it then (RestartPreventExitStatus=), so the fallback screen takes the touchscreen at once.
UNSUPPORTED_PANEL = 78
START, SKIP = 0, 1
MAX_ERROR = 300

FRAMEBUFFER = "/dev/fb0"
BACKLIGHTS = "/sys/class/backlight/*"
FBIOGET_VSCREENINFO = 0x4600
FBIOPUT_VSCREENINFO = 0x4601
FBIOGET_FSCREENINFO = 0x4602
FBIOBLANK = 0x4611
FB_ACTIVATE_FORCE = 128
FIX_SCREENINFO = struct.Struct("@16sLIIIIHHHI")

# The install screens' colours (installer/runtime/touch_canvas.py).
BG = (0x0D, 0x11, 0x17)
INK = (0xF0, 0xF0, 0xF0)
INK_2 = (0xA3, 0xAD, 0xBA)
PINK = (0xF0, 0x8A, 0x97)
ASCENT, DESCENT = 0.968, 0.251
COVERAGE_GAMMA = 0.6
# Styles (title, body, error) and the margin, on an upright screen at least LARGE_HEIGHT tall and below it.
LARGE_HEIGHT = 400
STYLES = {True: ("title", "body", "small", 40), False: ("title_small", "small", "footer", 16)}
FONT_STYLES = ("title", "body", "small", "title_small", "footer")

TITLES = {"failed": "The VO screen stopped", "unsupported_panel": "The VO screen can't use this touchscreen"}
OPEN_AT = "Open Valve Oil UI at http://{address}/valve-oil/ to see why and start it again."
OPEN = "Open Valve Oil UI in a browser to see why and start it again."
RESTART = "Restarting the printer also starts it again."


def at(root, path):
    return os.path.join(root, path.lstrip("/"))


def fallen_back(root="/"):
    return os.path.lexists(at(root, FALLBACK))


def installed(root="/"):
    return (os.path.isfile(at(root, UNIT_FILE)) and os.path.isfile(at(root, PROGRAM))
            and os.path.lexists(at(root, ENABLED)))


def vo_screen_starts(root="/"):
    """Whether the VO screen is the app that should be on the touchscreen now."""
    try:
        return installed(root) and not fallen_back(root)
    except (OSError, ValueError):
        return False


def allowed(unit, root="/"):
    if unit == VO_SCREEN:
        return vo_screen_starts(root)
    try:
        return not installed(root)
    except (OSError, ValueError):
        return True


def last_error(run=subprocess.run):
    """The VO screen's own last line in this boot's journal, without systemd's lines about the unit."""
    try:
        result = run(["journalctl", "_SYSTEMD_UNIT=" + VO_SCREEN, "-b", "-n", "20", "-o", "cat", "--no-pager"],
                     capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.SubprocessError):
        return None
    lines = [line.strip() for line in (result.stdout or "").splitlines() if line.strip()]
    return lines[-1][:MAX_ERROR] if lines else None


def read_record(root="/"):
    """This boot's fallback record, {} when it can't be read, or None without one."""
    path = at(root, FALLBACK)
    if not os.path.lexists(path):
        return None
    try:
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def record_failure(root="/", run=subprocess.run, now=time.time):
    """Why the VO screen stopped, written to FALLBACK; None while it hasn't failed, as when it is restarting or
    something started it again."""
    try:
        shown = run(["systemctl", "show", VO_SCREEN, "--property=ActiveState", "--property=Result",
                     "--property=ExecMainStatus"], capture_output=True, text=True, timeout=20)
        values = dict(line.split("=", 1) for line in (shown.stdout or "").splitlines() if "=" in line)
    except (OSError, subprocess.SubprocessError):
        values = {}
    if values and values.get("ActiveState") != "failed":
        return None
    status = values.get("ExecMainStatus", "")
    record = {
        "reason": "unsupported_panel" if status == str(UNSUPPORTED_PANEL) else "failed",
        "result": values.get("Result") or None,
        "exit_status": int(status) if status.isdigit() else None,
        "error": last_error(run),
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now())),
    }
    path = at(root, FALLBACK)
    temporary = path + ".tmp"
    try:
        with open(temporary, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(record, sort_keys=True) + "\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(temporary, 0o644)
        os.replace(temporary, path)
    except OSError as exc:
        sys.stderr.write("could not record the VO screen's fallback: %s\n" % exc)
    return record


def fallback(root="/", run=subprocess.run, now=time.time, draw=None):
    """Record why the VO screen stopped, unless this boot's record says already, and draw the fallback screen."""
    record = read_record(root)
    if record is None:
        record = record_failure(root, run, now)
        if record is None:
            return 1  # the VO screen hasn't failed, so there is nothing to stand in for
    try:
        (draw or show)(record, root=root, run=run)
    except Exception as exc:  # noqa: BLE001 - said in the journal; VO UI still shows the record
        sys.stderr.write("could not draw the fallback screen: %s: %s\n" % (type(exc).__name__, exc))
        return 1
    return 0


# The fallback screen.


class Font:
    def __init__(self, size, glyphs, kerning):
        self.size = size
        self.ascent, self.descent = ASCENT * size, DESCENT * size
        self.glyphs = glyphs  # char -> (advance, left, top, width, height, mask)
        self.kerning = kerning  # "AV" -> px

    def glyph(self, char):
        return self.glyphs.get(char) or self.glyphs["?"]

    def measure(self, text):
        width, previous = 0.0, None
        for char in text:
            if previous is not None:
                width += self.kerning.get(previous + char, 0.0)
            width += self.glyph(char)[0]
            previous = char
        return width


def load_fonts(data):
    """The styles in `data`, FONT's bytes, by name."""
    if data[:5] != b"VOTU\x01":
        raise ValueError("not the install screens' glyphs")
    raw = zlib.decompress(data[5:])
    (length,) = struct.unpack_from("<I", raw)
    index = json.loads(raw[4:4 + length])
    blob = raw[4 + length:]
    fonts = {}
    for name, style in index["styles"].items():
        size = style["size"]
        kerning = {first + second: units * size / 1000
                   for first, (seconds, values) in index["kerning"][style["kerning"]].items()
                   for second, units in zip(seconds, values)}
        glyphs = {char: (advance, left, top, width, height, blob[offset:offset + width * height])
                  for char, (advance, left, top, width, height, offset) in style["glyphs"].items()}
        fonts[name] = Font(size, glyphs, kerning)
    return fonts


def wrap(font, text, width):
    """`text` broken into lines no wider than `width`, at spaces where it can be, and within a word where it can't."""
    lines = []
    for paragraph in text.split("\n"):
        line = ""
        for word in paragraph.split(" "):
            candidate = word if not line else line + " " + word
            if font.measure(candidate) <= width:
                line = candidate
                continue
            if line:
                lines.append(line)
            line = ""
            while font.measure(word) > width and len(word) > 1:
                cut = len(word) - 1
                while cut > 1 and font.measure(word[:cut]) > width:
                    cut -= 1
                lines.append(word[:cut])
                word = word[cut:]
            line = word
        lines.append(line)
    return lines


def _tables(color):
    alphas = [(a / 255) ** COVERAGE_GAMMA for a in range(256)]
    return tuple(bytes(round(b + (c - b) * alpha) for alpha in alphas) for c, b in zip(color, BG))


def draw_line(canvas, width, font, text, x, top, color):
    """Draw one line of text with its top at `top` on the RGB `canvas`, `width` pixels wide, over the background."""
    height = int(font.ascent + font.descent + 1)
    baseline = int(round(font.ascent))
    coverage = bytearray(width * height)
    pen, previous = float(x), None
    for char in text:
        if previous is not None:
            pen += font.kerning.get(previous + char, 0.0)
        advance, left, glyph_top, w, h, mask = font.glyph(char)
        gx, gy = int(round(pen)) + left, baseline + glyph_top
        for row in range(h):
            y = gy + row
            if not 0 <= y < height:
                continue
            for column in range(w):
                cx = gx + column
                value = mask[row * w + column]
                if value and 0 <= cx < width and value > coverage[y * width + cx]:
                    coverage[y * width + cx] = value
        pen += advance
        previous = char
    tables = _tables(color)
    for row in range(height):
        y = top + row
        if not 0 <= y < len(canvas) // (width * 3):
            continue
        line = bytes(coverage[row * width:(row + 1) * width])
        if not any(line):
            continue
        start = y * width * 3
        for channel in range(3):
            canvas[start + channel:start + width * 3:3] = line.translate(tables[channel])


def compose(width, height, record, address, fonts):
    """The fallback screen as RGB rows of the upright `width` x `height` screen."""
    title_style, body_style, error_style, margin = STYLES[height >= LARGE_HEIGHT]
    canvas = bytearray(bytes(BG) * (width * height))
    room = width - 2 * margin
    y = margin
    paragraphs = [
        (fonts[title_style], TITLES.get(record.get("reason"), TITLES["failed"]), INK),
        (fonts[body_style], OPEN_AT.format(address=address) if address else OPEN, INK_2),
        (fonts[body_style], RESTART, INK_2),
    ]
    error = record.get("error")
    if isinstance(error, str) and error.strip():
        paragraphs.append((fonts[error_style], error.strip()[:MAX_ERROR], PINK))
    for font, text, color in paragraphs:
        step = int(font.ascent + font.descent + 0.5)
        for line in wrap(font, text, room):
            if y + step > height:
                return canvas
            draw_line(canvas, width, font, line, margin, y, color)
            y += step
        y += step // 2
    return canvas


class Framebuffer:
    """A framebuffer of `width` x `height` pixels, `bits` a pixel with `channels` ((offset, length) of red, green, and
    blue), `stride` bytes a row, written at `start` in the open file `fd`. A portrait framebuffer shows the upright
    screen turned 90 degrees counterclockwise, as the VO screen and QIDI's app draw it."""

    def __init__(self, fd, width, height, bits, channels, stride=0, start=0):
        if bits not in (16, 24, 32) or any(not 0 < length <= 8 for _, length in channels):
            raise ValueError("unsupported framebuffer format")
        self.fd, self.width, self.height, self.channels = fd, width, height, channels
        self.pixel_bytes = bits // 8
        self.stride = stride or width * self.pixel_bytes
        self.start = start
        self.turned = height > width
        self.upright = (height, width) if self.turned else (width, height)
        self.bytes_at = None
        if self.pixel_bytes in (3, 4) and all(length == 8 and offset % 8 == 0 for offset, length in channels):
            self.bytes_at = tuple(offset // 8 for offset, _ in channels)

    def _row(self, red, green, blue):
        count = len(red)
        if self.bytes_at is not None:
            out = bytearray(count * self.pixel_bytes)
            for position, channel in zip(self.bytes_at, (red, green, blue)):
                out[position::self.pixel_bytes] = channel
            return bytes(out)
        pixels = {}
        out = []
        for rgb in zip(red, green, blue):
            pixel = pixels.get(rgb)
            if pixel is None:
                value = 0
                for component, (offset, length) in zip(rgb, self.channels):
                    value |= (component >> (8 - length)) << offset
                pixel = pixels[rgb] = value.to_bytes(self.pixel_bytes, "little")
            out.append(pixel)
        return b"".join(out)

    def draw(self, canvas):
        """Write the upright RGB `canvas` over the whole framebuffer."""
        upright_w, upright_h = self.upright
        if not self.turned:
            for y in range(upright_h):
                line = canvas[y * upright_w * 3:(y + 1) * upright_w * 3]
                os.pwrite(self.fd, self._row(line[0::3], line[1::3], line[2::3]), self.start + y * self.stride)
            return
        # Upright (x, y) shows at framebuffer (y, height - 1 - x): each upright column is a framebuffer row.
        step = upright_w * 3
        for x in range(upright_w):
            row = self._row(canvas[x * 3::step], canvas[x * 3 + 1::step], canvas[x * 3 + 2::step])
            os.pwrite(self.fd, row, self.start + (self.height - 1 - x) * self.stride)


def open_framebuffer(path):
    fd = os.open(path, os.O_RDWR | os.O_CLOEXEC)
    try:
        info = struct.unpack_from("17I", fcntl.ioctl(fd, FBIOGET_VSCREENINFO, bytes(160)))
        bits = info[6]
        try:
            stride = FIX_SCREENINFO.unpack_from(fcntl.ioctl(fd, FBIOGET_FSCREENINFO, bytes(FIX_SCREENINFO.size)))[9]
        except OSError:
            stride = 0
        stride = stride or info[2] * (bits // 8)
        channels = ((info[8], info[9]), (info[11], info[12]), (info[14], info[15]))
        return Framebuffer(fd, info[0], info[1], bits, channels, stride, info[5] * stride + info[4] * (bits // 8))
    except BaseException:
        os.close(fd)
        raise


def light(root="/"):
    """The backlight at its brightest and the panel unblanked: the VO screen may have stopped asleep."""
    for device in glob.glob(at(root, BACKLIGHTS)):
        try:
            with open(os.path.join(device, "max_brightness"), encoding="utf-8") as handle:
                brightest = int(handle.read().strip())
            with open(os.path.join(device, "brightness"), "w", encoding="utf-8") as handle:
                handle.write("%d\n" % brightest)
            if os.path.exists(os.path.join(device, "bl_power")):
                with open(os.path.join(device, "bl_power"), "w", encoding="utf-8") as handle:
                    handle.write("0\n")
        except (OSError, ValueError) as exc:
            sys.stderr.write("could not turn the backlight on: %s\n" % exc)


def address(run=subprocess.run):
    """The printer's first IPv4 address, or None."""
    try:
        result = run(["hostname", "-I"], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    for word in (result.stdout or "").split():
        parts = word.split(".")
        if len(parts) == 4 and all(part.isdigit() for part in parts) and not word.startswith("127."):
            return word
    return None


def show(record, root="/", run=subprocess.run):
    """Draw the fallback screen for `record` on the touchscreen, and put it on the panel."""
    if FONT is None:
        raise ValueError("the check has no glyphs; it is the bundle's copy, not the installed one")
    fonts = load_fonts(base64.b64decode(FONT))
    light(root)
    framebuffer = open_framebuffer(at(root, FRAMEBUFFER))
    try:
        canvas = compose(*framebuffer.upright, record, address(run), fonts)
        framebuffer.draw(canvas)
        for request, argument in ((FBIOBLANK, 0), (FBIOPUT_VSCREENINFO, None)):
            try:
                if argument is None:
                    # Rockchip's kernel shows the framebuffer once its mode is set, even to the mode it has.
                    info = bytearray(fcntl.ioctl(framebuffer.fd, FBIOGET_VSCREENINFO, bytes(160)))
                    struct.pack_into("I", info, 21 * 4, FB_ACTIVATE_FORCE)
                    fcntl.ioctl(framebuffer.fd, FBIOPUT_VSCREENINFO, bytes(info))
                else:
                    fcntl.ioctl(framebuffer.fd, request, argument)
            except OSError as exc:
                sys.stderr.write("framebuffer ioctl %#x: %s\n" % (request, exc))
    finally:
        os.close(framebuffer.fd)


def main(argv):
    if argv == ["fallback"]:
        return fallback()
    if len(argv) == 1 and argv[0] in ("vo-screen", "qidi-client"):
        return START if allowed(argv[0] + ".service") else SKIP
    sys.stderr.write("usage: vo_screen_check.py vo-screen | qidi-client | fallback\n")
    # An unknown call never keeps QIDI's app off the screen. Only the VO screen's check is ever skipped by it.
    return SKIP if argv[:1] == ["vo-screen"] else START


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
