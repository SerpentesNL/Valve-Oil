"""Puts a new Valve Oil bundle in place of the installed one, so a power cut at any point leaves one whole release there.

1. The new tree is moved, or copied, beside the target, in the same folder.
2. Every file and folder in it is flushed to disk.
3. It is swapped with the target in one rename (renameat2 with RENAME_EXCHANGE). With no target, or a kernel that can't
   exchange, the target is renamed aside and the new tree renamed in.
4. The folder is flushed, and the old tree removed.

What a cut leaves beside the target, `.<name>.swap-<pid>-*`, is removed by the next run. The root file system commits
renames and data apart (openspec/observations/qidi-platform.md), so nothing reaches the target's name unflushed.

Standard library only, on Python 3.9, so the shell launchers run it from a bundle they just unpacked:
    python3 -I <new bundle>/installer/runtime/bundle_swap.py <new bundle> <target>
"""
from __future__ import annotations

import ctypes
import errno
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Optional, Tuple

SWAP_TAG = "swap"


def exchange_paths(first: Path, second: Path) -> bool:
    """Atomically swap two paths with renameat2(RENAME_EXCHANGE); False where that isn't available."""
    try:
        libc = ctypes.CDLL(None, use_errno=True)
        renameat2 = libc.renameat2
    except (OSError, AttributeError):
        return False
    at_fdcwd, rename_exchange = -100, 2
    if renameat2(at_fdcwd, os.fsencode(first), at_fdcwd, os.fsencode(second), rename_exchange) == 0:
        return True
    error = ctypes.get_errno()
    if error in (errno.ENOSYS, errno.EINVAL, getattr(errno, "ENOTSUP", errno.EINVAL)):
        return False
    raise OSError(error, os.strerror(error), str(first))


def sibling(target: Path, role: str) -> Path:
    """A name beside `target` for this process's new or old tree, which a later run recognises as left over."""
    return target.with_name(f".{target.name}.{SWAP_TAG}-{os.getpid()}-{role}")


def fsync_path(path: Path) -> None:
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def flush_tree(root: Path) -> None:
    """fsync every file and folder under `root`, and `root` itself. Links are kept by their folder's flush."""
    for directory, _dirnames, filenames in os.walk(root, topdown=False):
        for name in filenames:
            path = Path(directory, name)
            if not path.is_symlink():
                fsync_path(path)
        fsync_path(Path(directory))


def remove_tree(path: Path) -> None:
    if path.is_symlink() or path.is_file():
        path.unlink()
    elif path.exists():
        shutil.rmtree(path, ignore_errors=True)


def _alive(pid: int) -> bool:
    if pid == os.getpid():
        return False  # an earlier boot's process with this run's number
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False
    return True


def leftovers(target: Path) -> list:
    """What a run that stopped left beside `target`: this module's trees and staging folders, and the copies of
    releases before it (`.<name>.<pid>` and `.<name>.<pid>.previous`), each named for a process no longer running."""
    pattern = re.compile(rf"^\.{re.escape(target.name)}\.(?:{SWAP_TAG}-)?(\d+)(?:[-.].*)?$")
    found = []
    try:
        entries = sorted(target.parent.iterdir())
    except OSError:
        return []
    for entry in entries:
        match = pattern.match(entry.name)
        if match and not _alive(int(match.group(1))):
            found.append(entry)
    return found


def remove_leftovers(target: Path) -> None:
    """Remove what an earlier run left beside `target`. A target lost between the two renames of a kernel without
    exchange is put back from the old tree first."""
    found = leftovers(target)
    if not (target.exists() or target.is_symlink()):
        old = [entry for entry in found if entry.name.endswith("-old") and (entry / "install.sh").is_file()]
        if old:
            os.rename(old[-1], target)
            fsync_path(target.parent)
            found.remove(old[-1])
    for entry in found:
        remove_tree(entry)


def _move_beside(source: Path, new: Path) -> None:
    try:
        os.rename(source, new)
    except OSError as exc:
        if exc.errno != errno.EXDEV:
            raise
        shutil.copytree(source, new, symlinks=True)
        shutil.rmtree(source, ignore_errors=True)


def _chown_tree(root: Path, owner: Tuple[int, int]) -> None:
    uid, gid = owner
    for directory, dirnames, filenames in os.walk(root):
        os.lchown(directory, uid, gid)
        for name in dirnames + filenames:
            os.lchown(os.path.join(directory, name), uid, gid)


def swap_in(new: Path, target: Path, *, role: str = "old") -> Optional[Path]:
    """Put the flushed tree `new` at `target` and flush the folder. Returns where the tree that was there is now,
    which is `new` after an exchange and the sibling named for `role` otherwise, or None when there was none."""
    parent = target.parent
    if target.exists() or target.is_symlink():
        try:
            exchanged = exchange_paths(new, target)
        except OSError:
            exchanged = False
        if exchanged:
            old = new  # the exchange left the old tree at the new tree's name
        else:
            old = sibling(target, role)
            os.rename(target, old)
            try:
                os.rename(new, target)
            except OSError:
                os.rename(old, target)
                raise
    else:
        old = None
        os.rename(new, target)
    fsync_path(parent)
    return old


def put_in_place(source: Path, target: Path, *, copy: bool = False, owner: Optional[Tuple[int, int]] = None,
                 keep_old: bool = False) -> Optional[Path]:
    """Make `source` the tree at `target`, moving it there, or copying it with `copy`, and give it to `owner` (uid,
    gid) first. Returns where the old tree is when `keep_old` asks for it; the caller removes it or puts it back with
    swap_in. Otherwise the old tree is removed and None returned."""
    source, target = Path(source), Path(target)
    remove_leftovers(target)
    new = sibling(target, "new")
    remove_tree(new)
    try:
        if copy:
            shutil.copytree(source, new, symlinks=True)
        else:
            _move_beside(source, new)
        if owner is not None:
            _chown_tree(new, owner)
        flush_tree(new)
    except BaseException:
        remove_tree(new)
        raise
    old = swap_in(new, target)
    if keep_old or old is None:
        return old
    remove_tree(old)
    return None


def main(argv: list) -> int:
    if len(argv) != 2:
        sys.stderr.write("usage: bundle_swap.py <new bundle> <target>\n")
        return 2
    source, target = Path(argv[0]), Path(argv[1])
    try:
        put_in_place(source, target)
    except OSError as exc:
        sys.stderr.write(f"could not put {source} in place of {target}: {exc}\n")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
