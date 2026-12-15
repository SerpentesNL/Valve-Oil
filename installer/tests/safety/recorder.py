"""Every change a run makes under a fake printer's root, in order, and what a power cut leaves of them.

`CrashRecorder` is the `Recorder` of the test host's commands (installer/tests/host/commands.py), so the stand-ins'
changes land in its `events` as they always do. It adds Python's own changes, seen through one audit hook per process
(`sys.addaudithook`, which can't be removed, so it does nothing unless a recorder is started):

- `open` for writing (the flags decoded: O_WRONLY, O_RDWR, O_APPEND, O_CREAT, O_TRUNC) as `write`, with `created`
  and `truncated`;
- `os.rename` and `os.replace` as `rename`; `os.remove` and `os.unlink` as `remove`; `os.rmdir` as `remove` of a dir;
- `os.mkdir` as `mkdir`, only when the folder isn't there yet;
- `os.symlink` as `symlink`, `os.link` as `link`, `os.chmod` as `chmod`, `os.chown` as `chown`;
- `os.truncate` as `write` (`truncated`), `os.utime` as `utime`.

`shutil`'s copies, moves, and removals are recorded as the calls above that they make. `os.fsync`, `os.fdatasync`,
and `os.sync` are wrapped while a recorder runs and record a `flush` (of a path, or of everything), and `os.open`
is wrapped so a flush knows which path its descriptor was opened by. The swap
`bundle_swap.exchange_paths` makes with renameat2 is recorded as one `rename` with `exchange` True, and carried out as
renames the recorder doesn't record apart. Changes outside `root`, such as Python's caches or the repository, aren't
recorded. Each change has the call site and installer stack the stand-ins give theirs.

The power-loss rule (`CrashRecorder.power_cut`). At a cut, what wasn't flushed is lost:

- a file whose data changed since its last fsync, or since the last `sync`, is empty;
- a rename, link, removal, mkdir, or symlink whose folder wasn't fsynced since is undone (the folder comes back with
  its entries as at its last fsync, or as at the start);
- a `dd` not flushed leaves the bytes that were there before it.

Modes, owners, and times are kept as they are. The rule is the same on every printer, and is as harsh as the
printers' ext4 root (`commit=5,delalloc,auto_da_alloc`, openspec/observations/qidi-platform.md).

Cutting. With `cut_at=k`, the recorder stops the process at the first point where changes 0..k-1 have happened and
change k hasn't: before the Python call that makes change k, or just after a stand-in recorded change k-1. It applies
the power-loss rule to `root` and calls `on_cut`, which ends the process with `os._exit`, so no `finally` or cleanup
runs.
"""
from __future__ import annotations

import os
import stat
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from installer.tests.host import commands
from installer.tests.host.commands import Change, Recorder

commands.SKIP_FILES.add(Path(__file__).resolve())

WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_APPEND | os.O_CREAT | os.O_TRUNC
# Kinds of change Python's own calls add to the stand-ins' (commands.KINDS).
PYTHON_KINDS = ("write", "rename", "remove", "mkdir", "symlink", "link", "chmod", "chown", "utime", "flush")
# The kinds the power-loss rule can undo, and so the kinds a cut is chosen before.
NAMESPACE_KINDS = ("rename", "remove", "mkdir", "symlink", "link")

# What the stand-ins keep under the root besides printer files: the power-loss rule leaves them as they are.
STAND_IN_STATE = ("systemd", "mounts", "sshd.reject", "proc")

if "utime" not in commands.KINDS:
    commands.KINDS = (*commands.KINDS, "utime")


class PowerCut(BaseException):
    """The run reached its cut. Raised only when `on_cut` returns, as tests of the rule do."""


@dataclass(frozen=True)
class _Entry:
    key: tuple[int, int]
    kind: str  # "file", "dir", "link", "other"
    link: str | None
    mode: int


def _key(info: os.stat_result) -> tuple[int, int]:
    return info.st_dev, info.st_ino


def _signature(info: os.stat_result) -> tuple[int, int]:
    return info.st_size, info.st_mtime_ns


def _fd_path(fd: int) -> str | None:
    try:
        if sys.platform == "darwin":
            import fcntl
            return os.fsdecode(fcntl.fcntl(fd, 50, bytes(1024)).rstrip(b"\0"))  # F_GETPATH
        return os.readlink(f"/proc/self/fd/{fd}")
    except (OSError, ValueError):
        return None


# The recorder that's running, if any. One per process: the audit hook can't be removed.
_ACTIVE: "CrashRecorder | None" = None
_HOOKED = False


def _install_hook() -> None:
    global _HOOKED
    if not _HOOKED:
        sys.addaudithook(_audit)
        _HOOKED = True


def _audit(event: str, args: tuple) -> None:
    recorder = _ACTIVE
    if recorder is None or recorder._busy:
        return
    handler = _HANDLERS.get(event)
    if handler is None:
        return
    recorder._busy = True
    try:
        recorder._maybe_cut()
        handler(recorder, args)
    finally:
        recorder._busy = False


class CrashRecorder(Recorder):
    """The stand-ins' recorder, plus Python's own changes under `root` and the disk a power cut leaves. See the module
    docstring."""

    def __init__(self, root: Path, *, cut_at: int | None = None,
                 on_cut: Callable[["CrashRecorder"], None] | None = None) -> None:
        super().__init__(Path(root))
        root_text = os.path.abspath(os.fspath(root))
        self._prefixes = tuple({root_text, os.path.realpath(root_text)})
        # The stand-ins' own state under the root, which isn't a printer file (installer/tests/host/commands.py).
        self._excluded = tuple(os.path.join(prefix, name) for prefix in self._prefixes for name in STAND_IN_STATE)
        self.cut_at = cut_at
        self.on_cut = on_cut
        self.cut = False
        self.cut_lost: dict[str, list[str]] = {}
        self._busy = False
        self._running = False
        self._saved_os: dict[str, Any] = {}
        self._saved_exchange: list[tuple[Any, Any]] = []
        # The model of the disk. Folders whose entries changed since their last flush, as their entries then.
        self._folders: dict[tuple[int, int], dict[str, _Entry]] = {}
        # Files written since the run started: (size, mtime) when last flushed, or None when they never were.
        self._written: dict[tuple[int, int], tuple[int, int] | None] = {}
        # Paths opened for writing, until the file is there to look at: (path, flushed signature or None).
        self._opened: list[tuple[str, tuple[int, int] | None]] = []
        # What files that lost their last name held, kept for a cut that undoes the removal.
        self._kept: dict[tuple[int, int], bytes] = {}
        # A partition dd wrote into and nothing flushed since: what it held before.
        self._dd_old: dict[tuple[int, int], bytes] = {}
        self._dd_before: dict[tuple[int, int], bytes] = {}
        # What os.open opened: fd -> (path, (dev, inode)). macOS's F_GETPATH can fail for a folder or file whose name
        # the kernel's name cache dropped, which happens under load, so a flush finds its path here first.
        self._fd_paths: dict[int, tuple[str, tuple[int, int]]] = {}

    # ---- starting and stopping ------------------------------------------------------------------------------------

    def start(self) -> "CrashRecorder":
        global _ACTIVE
        if _ACTIVE is not None:
            raise RuntimeError("A crash recorder is already running in this process")
        _install_hook()
        for name in ("fsync", "fdatasync", "sync", "open"):
            if hasattr(os, name):
                self._saved_os[name] = getattr(os, name)
        os.open = self._open
        os.fsync = self._fsync
        if "fdatasync" in self._saved_os:
            os.fdatasync = self._fsync
        os.sync = self._sync_all
        from installer.runtime import bundle_swap, qidi_package
        for module in (bundle_swap, qidi_package):
            self._saved_exchange.append((module, module.exchange_paths))
            module.exchange_paths = self._exchange
        _ACTIVE = self
        self._running = True
        return self

    def stop(self) -> None:
        global _ACTIVE
        if not self._running:
            return
        _ACTIVE = None
        self._running = False
        for name, function in self._saved_os.items():
            setattr(os, name, function)
        for module, function in self._saved_exchange:
            module.exchange_paths = function

    def __enter__(self) -> "CrashRecorder":
        return self.start()

    def __exit__(self, *exc) -> None:
        self.stop()

    def finish(self) -> None:
        """The run ended. A cut at or past its last change happens now."""
        if self.cut_at is not None and not self.cut and len(self.events) >= self.cut_at:
            self._cut()
        self.stop()

    # ---- recording ------------------------------------------------------------------------------------------------

    def _in_command(self) -> bool:
        return self._site is not None

    def _under_root(self, path: str) -> bool:
        if not any(path == prefix or path.startswith(prefix + os.sep) for prefix in self._prefixes):
            return False
        return not any(path == folder or path.startswith(folder + os.sep) for folder in self._excluded)

    def record(self, kind: str, *paths: Path, **detail: Any) -> Change:
        in_command = self._in_command()
        change = super().record(kind, *paths, **detail)
        if in_command:
            busy, self._busy = self._busy, True
            try:
                self._after_change_from_command(change)
            finally:
                self._busy = busy
            self._maybe_cut()
        return change

    def _python_change(self, kind: str, *paths: str, **detail: Any) -> None:
        """A change Python is about to make: cut first when it's the one to cut before, then record it."""
        self._maybe_cut()
        super().record(kind, *(Path(path) for path in paths), **detail)

    def _maybe_cut(self) -> None:
        if self.cut_at is not None and not self.cut and len(self.events) >= self.cut_at:
            self._cut()

    def _cut(self) -> None:
        self.cut = True
        self.stop()
        self.cut_lost = self.power_cut()
        if self.on_cut is not None:
            self.on_cut(self)
        raise PowerCut

    # ---- the stand-ins' changes ------------------------------------------------------------------------------------

    def _after_change_from_command(self, change: Change) -> None:
        if change.kind == "flush":
            if change.paths:
                self._flushed_path(os.fspath(change.paths[0]))
            else:
                self._flushed_everything()
        elif change.kind == "write":
            path = os.fspath(change.paths[0])
            try:
                key = _key(os.stat(path))
            except OSError:
                return
            if "offset" in change.detail:
                if key in self._dd_before:
                    old = self._dd_before.pop(key)
                    self._dd_old.setdefault(key, old)
                elif change.detail.get("created"):
                    self._written[key] = None
            else:
                self._written[key] = None

    # ---- Python's changes, from the audit hook ---------------------------------------------------------------------

    def _path(self, value, dir_fd=None) -> str | None:
        if isinstance(value, int):
            return self._fd_name(value)
        try:
            text = os.fsdecode(value)
        except TypeError:
            return None
        if not os.path.isabs(text):
            base = self._fd_name(dir_fd) if isinstance(dir_fd, int) and dir_fd >= 0 else os.getcwd()
            if base is None:
                return None
            text = os.path.join(base, text)
        return os.path.normpath(text)

    def _folder_before_change(self, folder: str) -> None:
        """Keep a folder's entries as they are, before the first change to them since its last flush."""
        try:
            info = os.stat(folder)
        except OSError:
            return
        key = _key(info)
        if key in self._folders or not stat.S_ISDIR(info.st_mode):
            return
        self._folders[key] = self._entries(folder)

    def _entries(self, folder: str) -> dict[str, _Entry]:
        entries = {}
        try:
            scanned = list(os.scandir(folder))
        except OSError:
            return entries
        for entry in scanned:
            try:
                info = entry.stat(follow_symlinks=False)
            except OSError:
                continue
            if stat.S_ISLNK(info.st_mode):
                kind, link = "link", os.readlink(entry.path)
            elif stat.S_ISDIR(info.st_mode):
                kind, link = "dir", None
            elif stat.S_ISREG(info.st_mode):
                kind, link = "file", None
            else:
                kind, link = "other", None
            entries[entry.name] = _Entry(_key(info), kind, link, stat.S_IMODE(info.st_mode))
        return entries

    def _losing_name(self, path: str) -> None:
        """Keep what a file holds before it may lose its last name."""
        try:
            info = os.lstat(path)
        except OSError:
            return
        if not stat.S_ISREG(info.st_mode):
            return
        key = _key(info)
        if key in self._kept or info.st_nlink > 1:
            return
        if self._dirty(key, info):
            self._kept[key] = b""
            return
        try:
            with open(path, "rb") as handle:
                self._kept[key] = handle.read()
        except OSError:
            self._kept[key] = b""

    def _dirty(self, key, info: os.stat_result | None = None) -> bool:
        if key not in self._written:
            return False
        flushed = self._written[key]
        if flushed is None:
            return True
        return info is None or _signature(info) != flushed

    def _resolve_opened(self) -> None:
        for path, emptied in self._opened:
            try:
                info = os.stat(path)
            except OSError:
                continue
            if emptied:
                self._written[_key(info)] = None
            else:
                # Opened without emptying it: its data changes only when something is written.
                self._written.setdefault(_key(info), _signature(info))
        self._opened.clear()

    def _on_open(self, args) -> None:
        path, mode, flags = args[0], args[1], args[2]
        if not isinstance(flags, int) or not flags & WRITE_FLAGS or isinstance(path, int):
            self._resolve_opened()
            return
        resolved = self._path(path)
        if resolved is None or not self._under_root(resolved):
            self._resolve_opened()
            return
        if self._in_command():
            if self._command[:1] == ("dd",):
                try:
                    info = os.stat(resolved)
                    if _key(info) not in self._dd_before:
                        with open(resolved, "rb") as handle:
                            self._dd_before[_key(info)] = handle.read()
                except OSError:
                    pass
            else:
                self._folder_before_change(os.path.dirname(resolved))
            return
        self._resolve_opened()
        try:
            info = os.stat(resolved)
        except OSError:
            info = None
        truncated = bool(flags & os.O_TRUNC)
        if info is None:
            self._folder_before_change(os.path.dirname(resolved))
        self._python_change("write", resolved, created=info is None, replaced=False, truncated=truncated,
                            mode=mode if isinstance(mode, str) else oct(flags))
        self._opened.append((resolved, info is None or truncated))

    def _on_rename(self, args) -> None:
        self._resolve_opened()
        source, destination = self._path(args[0], args[2]), self._path(args[1], args[3])
        if source is None or destination is None:
            return
        if not (self._under_root(source) or self._under_root(destination)):
            return
        self._folder_before_change(os.path.dirname(source))
        self._folder_before_change(os.path.dirname(destination))
        self._losing_name(destination)
        if self._in_command():
            return
        if not os.path.lexists(source):
            return
        self._python_change("rename", source, destination, replaced=os.path.lexists(destination))

    def _on_remove(self, args) -> None:
        self._resolve_opened()
        path = self._path(args[0], args[1])
        if path is None or not self._under_root(path):
            return
        self._folder_before_change(os.path.dirname(path))
        self._losing_name(path)
        if self._in_command() or not os.path.lexists(path):
            return
        self._python_change("remove", path, type="link" if os.path.islink(path) else "file")

    def _on_rmdir(self, args) -> None:
        self._resolve_opened()
        path = self._path(args[0], args[1])
        if path is None or not self._under_root(path):
            return
        self._folder_before_change(os.path.dirname(path))
        self._folder_before_change(path)
        if self._in_command() or not os.path.isdir(path) or os.path.islink(path):
            return
        try:
            if any(True for _ in os.scandir(path)):
                return  # rmdir fails on a folder with something in it
        except OSError:
            return
        self._python_change("remove", path, type="dir")

    def _on_mkdir(self, args) -> None:
        self._resolve_opened()
        path = self._path(args[0], args[2])
        if path is None or not self._under_root(path):
            return
        if os.path.lexists(path) or not os.path.isdir(os.path.dirname(path)):
            return  # mkdir fails, and changes nothing
        self._folder_before_change(os.path.dirname(path))
        if self._in_command():
            return
        self._python_change("mkdir", path, mode=args[1])

    def _on_symlink(self, args) -> None:
        self._resolve_opened()
        path = self._path(args[1], args[2])
        if path is None or not self._under_root(path):
            return
        if os.path.lexists(path):
            return
        self._folder_before_change(os.path.dirname(path))
        if self._in_command():
            return
        self._python_change("symlink", path, target=os.fsdecode(args[0]), replaced=False)

    def _on_link(self, args) -> None:
        self._resolve_opened()
        existing, new = self._path(args[0], args[2]), self._path(args[1], args[3])
        if new is None or existing is None or not self._under_root(new) or os.path.lexists(new):
            return
        self._folder_before_change(os.path.dirname(new))
        if self._in_command():
            return
        self._python_change("link", existing, new)

    def _on_chmod(self, args) -> None:
        self._resolve_opened()
        path = self._path(args[0], args[2] if len(args) > 2 else None)
        if path is None or not self._under_root(path) or self._in_command():
            return
        self._python_change("chmod", path, mode=args[1])

    def _on_chown(self, args) -> None:
        self._resolve_opened()
        path = self._path(args[0], args[3] if len(args) > 3 else None)
        if path is None or not self._under_root(path) or self._in_command():
            return
        self._python_change("chown", path, owner=str(args[1]), group=str(args[2]), applied=True)

    def _on_truncate(self, args) -> None:
        self._resolve_opened()
        path = self._path(args[0])
        if path is None or not self._under_root(path) or self._in_command():
            return
        try:
            info = os.stat(path)
        except OSError:
            return
        self._python_change("write", path, created=False, replaced=False, truncated=True, length=args[1])
        self._written[_key(info)] = None

    def _on_utime(self, args) -> None:
        self._resolve_opened()
        path = self._path(args[0], args[3] if len(args) > 3 else None)
        if path is None or not self._under_root(path) or self._in_command():
            return
        self._python_change("utime", path)

    # ---- flushes and the exchange ----------------------------------------------------------------------------------

    def _open(self, path, flags, mode=0o777, *, dir_fd=None):
        fd = self._saved_os["open"](path, flags, mode, dir_fd=dir_fd)
        try:
            resolved = self._path(path, dir_fd)
            if resolved is not None:
                self._fd_paths[fd] = (resolved, _key(os.fstat(fd)))
        except (OSError, TypeError, ValueError):
            pass
        return fd

    def _fd_name(self, fd: int) -> str | None:
        known = self._fd_paths.get(fd)
        if known is not None:
            try:
                if _key(os.fstat(fd)) == known[1]:
                    return known[0]
            except OSError:
                pass
        return _fd_path(fd)

    def _fsync(self, fd) -> None:
        real = self._saved_os["fsync"]
        if self._busy or not self._running:
            return real(fd)
        self._busy = True
        try:
            fileno = fd if isinstance(fd, int) else fd.fileno()
            path = self._fd_name(fileno)
            if path is not None and self._under_root(os.path.normpath(path)) and not self._in_command():
                self._resolve_opened()
                self._python_change("flush", os.path.normpath(path))
                self._flushed_fd(fileno)
        finally:
            self._busy = False
        return real(fd)

    def _sync_all(self) -> None:
        real = self._saved_os["sync"]
        if self._busy or not self._running:
            return real()
        self._busy = True
        try:
            if not self._in_command():
                self._resolve_opened()
                self._python_change("flush")
                self._flushed_everything()
        finally:
            self._busy = False
        return real()

    def _flushed_fd(self, fd: int) -> None:
        info = os.fstat(fd)
        self._flushed(_key(info), info)

    def _flushed_path(self, path: str) -> None:
        self._resolve_opened()
        try:
            info = os.stat(path)
        except OSError:
            return
        self._flushed(_key(info), info)

    def _flushed(self, key, info: os.stat_result) -> None:
        if stat.S_ISDIR(info.st_mode):
            self._folders.pop(key, None)
        else:
            if key in self._written:
                self._written[key] = _signature(info)
            self._dd_old.pop(key, None)

    def _flushed_everything(self) -> None:
        self._resolve_opened()
        self._folders.clear()
        self._dd_old.clear()
        self._kept.clear()
        # A file sync flushed is clean until it changes again.
        by_key = self._current_paths()
        for key in list(self._written):
            try:
                self._written[key] = _signature(os.lstat(by_key[key]))
            except (KeyError, OSError):
                del self._written[key]

    def _exchange(self, first, second) -> bool:
        """renameat2(RENAME_EXCHANGE), recorded as one rename and carried out as three."""
        busy, self._busy = self._busy, True
        try:
            first_text, second_text = os.path.abspath(os.fspath(first)), os.path.abspath(os.fspath(second))
            self._resolve_opened()
            for path in (first_text, second_text):
                self._folder_before_change(os.path.dirname(path))
            self._busy = busy
            if not self._in_command():
                self._python_change("rename", first_text, second_text, replaced=True, exchange=True)
            self._busy = True
            middle = first_text + ".exchange"
            os.rename(first_text, middle)
            os.rename(second_text, first_text)
            os.rename(middle, second_text)
        finally:
            self._busy = busy
        return True

    # ---- the cut ---------------------------------------------------------------------------------------------------

    def _current_paths(self) -> dict[tuple[int, int], str]:
        found: dict[tuple[int, int], str] = {}
        root = os.fspath(self.root)
        try:
            found[_key(os.stat(root))] = root
        except OSError:
            return found
        for directory, dirnames, filenames in os.walk(root):
            for name in dirnames + filenames:
                path = os.path.join(directory, name)
                try:
                    found.setdefault(_key(os.lstat(path)), path)
                except OSError:
                    pass
        return found

    def power_cut(self) -> dict[str, list[str]]:
        """Make `root` what the disk holds after a power cut now (see the module docstring). Returns what was lost,
        as printer paths: `empty`, files that came back empty; `undone`, names whose change was undone (back, gone,
        or another kind or link); `reverted`, files that came back with earlier data; `partitions`, partitions dd
        wrote into that kept their old bytes."""
        was_running = self._running
        if was_running:
            self.stop()
        busy, self._busy = self._busy, True
        try:
            self._resolve_opened()
            by_key = self._current_paths()
            root = os.fspath(self.root)
            before = self._shape(root)
            partitions = sorted(self.printer_path(Path(by_key[key])) for key in self._dd_old if key in by_key)
            after = root + ".after-cut"
            self._build(_key(os.stat(root)), root, after, by_key, visited=set())
            os.chmod(after, stat.S_IMODE(os.stat(root).st_mode))
            later = self._shape(after)
            _remove_tree(root)
            os.rename(after, root)
        finally:
            self._busy = busy
        empty, undone, reverted = [], [], []
        for name in sorted(set(before) | set(later)):
            old, new = before.get(name), later.get(name)
            printer = "/" + name
            if old is None or new is None or old[0] != new[0] or (old[0] == "link" and old[1] != new[1]):
                undone.append(printer)
            elif old[0] == "file" and old[1] != new[1]:
                if new[1][0] == 0 and printer not in partitions:
                    empty.append(printer)
                elif printer not in partitions:
                    reverted.append(printer)
        return {"empty": empty, "undone": undone, "reverted": reverted, "partitions": partitions}

    def _shape(self, root: str) -> dict[str, tuple]:
        """Each entry under `root` but the stand-ins' own state: ("file", (size, sha256)), ("link", text), ("dir",)."""
        import hashlib

        shape: dict[str, tuple] = {}
        skip = {os.path.join(root, name) for name in STAND_IN_STATE}
        for directory, dirnames, filenames in os.walk(root):
            dirnames[:] = [name for name in dirnames if os.path.join(directory, name) not in skip]
            for name in dirnames + filenames:
                path = os.path.join(directory, name)
                if path in skip:
                    continue
                relative = os.path.relpath(path, root).replace(os.sep, "/")
                if os.path.islink(path):
                    shape[relative] = ("link", os.readlink(path))
                elif os.path.isdir(path):
                    shape[relative] = ("dir",)
                else:
                    try:
                        with open(path, "rb") as handle:
                            data = handle.read()
                    except OSError:
                        data = b""
                    shape[relative] = ("file", (len(data), hashlib.sha256(data).digest()))
        return shape

    def _build(self, key, source: str | None, into: str, by_key, *, visited: set) -> None:
        os.mkdir(into)
        if key in visited:
            return
        visited.add(key)
        if key in self._folders:
            entries = self._folders[key]
        elif source is not None and os.path.isdir(source):
            entries = self._entries(source)
        else:
            entries = {}
        for name, entry in entries.items():
            target = os.path.join(into, name)
            current = by_key.get(entry.key)
            if entry.kind == "link":
                os.symlink(entry.link, target)
            elif entry.kind == "dir":
                self._build(entry.key, current, target, by_key, visited=visited)
                os.chmod(target, entry.mode)
            elif entry.kind == "file":
                with open(target, "wb") as handle:
                    handle.write(self._content(entry.key, current))
                os.chmod(target, entry.mode)

    def _content(self, key, current: str | None) -> bytes:
        if key in self._dd_old:
            return self._dd_old[key]
        if current is not None:
            try:
                info = os.lstat(current)
            except OSError:
                info = None
            if info is not None and stat.S_ISREG(info.st_mode):
                if self._dirty(key, info):
                    return b""
                with open(current, "rb") as handle:
                    return handle.read()
        return self._kept.get(key, b"")


def _remove_tree(path: str) -> None:
    for directory, dirnames, filenames in os.walk(path, topdown=False):
        for name in filenames:
            os.unlink(os.path.join(directory, name))
        for name in dirnames:
            full = os.path.join(directory, name)
            if os.path.islink(full):
                os.unlink(full)
            else:
                os.chmod(full, 0o700)
                os.rmdir(full)
    os.rmdir(path)


_HANDLERS: dict[str, Callable[[CrashRecorder, tuple], None]] = {
    "open": CrashRecorder._on_open,
    "os.rename": CrashRecorder._on_rename,
    "os.remove": CrashRecorder._on_remove,
    "os.rmdir": CrashRecorder._on_rmdir,
    "os.mkdir": CrashRecorder._on_mkdir,
    "os.symlink": CrashRecorder._on_symlink,
    "os.link": CrashRecorder._on_link,
    "os.chmod": CrashRecorder._on_chmod,
    "os.chown": CrashRecorder._on_chown,
    "os.truncate": CrashRecorder._on_truncate,
    "os.utime": CrashRecorder._on_utime,
}
