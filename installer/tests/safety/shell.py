"""A shell launcher's function, run by the printer's `sh`, with each command that can change the printer carried out in
this process by the test host's stand-ins (installer/tests/host/commands.py), so the crash recorder sees it.

`run_function(script, function, host, env=...)` runs `function` from `script` (its definitions, up to the `case` that
dispatches the script's arguments) under `/bin/sh`, with PATH holding one shim per command. A shim for a command that
changes files (`BRIDGED`) sends its arguments and standard input over a socket to this process, which carries it out:

- `mkdir`, `rm`, `rmdir`, `mv`, `cp`, `chmod`, `chown`, `sync`, and `systemctl` through `host`, the stand-ins;
- `mktemp -d TEMPLATE` here, as Python's own `os.mkdir`;
- `python3 [-I] [-S] -c CODE ARGS...` and `python3 [-I] [-S] SCRIPT ARGS...` here, the code compiled under the script's
  own file name and line, so a change it makes is recorded at that line. A script of this checkout's installer
  (`installer/runtime/<name>.py`, whatever bundle it is in) runs as the module this process imported, whose
  `bundle_swap.exchange_paths` the recorder watches.

Each command the stand-ins run is recorded with the script's line that ran it as its call site: the first line of the
function at or after the last command's line that names the command. Read-only commands (`READ_ONLY`) run as they
are. A shim that can't reach this process, as after a power cut ended it, kills the shell before it exits, so the
shell changes nothing after the cut.

The shell's own redirections (`>`, `>>`) aren't seen; the launchers write only logs and run-time files that way.
"""
from __future__ import annotations

import base64
import contextlib
import io
import json
import os
import re
import shlex
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

from installer.tests.helpers import REPO_ROOT

BRIDGED = ("mkdir", "rm", "rmdir", "mv", "cp", "chmod", "chown", "sync", "systemctl", "mktemp", "python3")
READ_ONLY = ("date", "cut", "cat", "sed", "ls", "tar", "sleep", "head", "tail", "tr", "basename", "dirname", "find",
             "grep", "cmp", "wc", "sort", "id", "stat")

SHIM = """#!{python} -I
import base64, json, os, signal, socket, sys
name = os.path.basename(sys.argv[0])
data = sys.stdin.buffer.read() if not sys.stdin.isatty() else b""
request = {{"argv": [name, *sys.argv[1:]], "cwd": os.getcwd(), "stdin": base64.b64encode(data).decode()}}
try:
    channel = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    channel.connect(os.environ["VO_SHELL_BRIDGE"])
    channel.sendall(json.dumps(request).encode() + b"\\n")
    answer = b""
    while not answer.endswith(b"\\n"):
        part = channel.recv(65536)
        if not part:
            raise ConnectionError("the bridge closed")
        answer += part
    reply = json.loads(answer)
except Exception:
    os.kill(os.getppid(), signal.SIGKILL)
    sys.exit(1)
sys.stdout.buffer.write(base64.b64decode(reply["stdout"]))
sys.stderr.buffer.write(base64.b64decode(reply["stderr"]))
sys.exit(reply["returncode"])
"""

SHA256SUM = """#!{python} -I
import hashlib, sys
print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest() + "  -")
"""


def definitions(script: Path) -> str:
    """The script's text up to the `case` that dispatches its arguments: its variables and functions."""
    text = script.read_text(encoding="utf-8")
    match = re.search(r"(?m)^case \$\{1:-\} in$", text)
    return text[:match.start()] if match else text


class _Lines:
    """Which line of the script ran each command: the first line of its function at or after the last one that names
    the command as a word, else the first that does."""

    def __init__(self, script: Path) -> None:
        self.script = script
        self.text = script.read_text(encoding="utf-8").splitlines()
        self.last = 0
        self.functions: list[tuple[str, int, int]] = []
        for index, line in enumerate(self.text):
            match = re.match(r"([a-z_]+)\(\) \{", line)
            if match:
                end = next(i for i in range(index, len(self.text)) if self.text[i] == "}")
                self.functions.append((match.group(1), index + 1, end + 1))

    def find(self, name: str) -> tuple[int, str]:
        pattern = re.compile(rf"(^|[\s;|&({{$\"']){re.escape(name)}(\s|$)")
        found = [number for number, line in enumerate(self.text, start=1)
                 if pattern.search(line) and not line.lstrip().startswith("#")]
        after = [number for number in found if number >= self.last]
        number = (after or found or [self.last or 1])[0]
        self.last = number
        function = next((fname for fname, start, end in self.functions if start <= number <= end), "<script>")
        return number, function


def _at(script: Path, line: int, function: str, call):
    """Call `call()` from a frame whose code is at `script`:`line` in `function`, so the stand-ins and the recorder
    take that line as the call site."""
    source = "\n" * (line - 1) + f"def {function}(call):\n    return call()\n"
    namespace: dict = {}
    exec(compile(source, str(script), "exec"), namespace)
    return namespace[function](call)


class Bridge:
    """Carries out the shims' commands for one shell run."""

    def __init__(self, script: Path, host, root: Path) -> None:
        self.script = Path(script).resolve()
        self.host = host
        self.root = root
        self.lines = _Lines(self.script)

    def handle(self, request: dict) -> dict:
        argv = request["argv"]
        stdin = base64.b64decode(request["stdin"])
        line, function = self.lines.find(argv[0])
        out, err = io.StringIO(), io.StringIO()
        try:
            if argv[0] == "mktemp":
                code = _at(self.script, line, function, lambda: self._mktemp(argv, out))
            elif argv[0] == "python3":
                code = self._python(argv, stdin, out, err, line, function)
            else:
                result = _at(self.script, line, function,
                             lambda: self.host(argv, input=stdin.decode("utf-8") if stdin else None, text=True,
                                               capture_output=True))
                out.write(result.stdout or "")
                err.write(result.stderr or "")
                code = result.returncode
        except BaseException as exc:  # noqa: BLE001 - an unmodelled command fails the run, as it does elsewhere
            if not isinstance(exc, Exception):
                raise
            err.write(f"{argv[0]}: {type(exc).__name__}: {exc}\n")
            code = 1
        return {"stdout": base64.b64encode(out.getvalue().encode()).decode(),
                "stderr": base64.b64encode(err.getvalue().encode()).decode(), "returncode": code}

    def _mktemp(self, argv, out) -> int:
        if argv[1:2] != ["-d"] or len(argv) != 3 or not argv[2].endswith("XXXXXX"):
            raise ValueError(f"no stand-in for {shlex.join(argv)}")
        template = self.host.path(argv[2])
        made = tempfile.mkdtemp(prefix=template.name[:-6], dir=template.parent)
        out.write(made + "\n")
        return 0

    def _python(self, argv, stdin, out, err, line, function) -> int:
        args = argv[1:]
        while args and args[0] in ("-I", "-S", "-B"):
            args = args[1:]
        saved_argv = sys.argv
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                if args[0] == "-c":
                    sys.argv = ["-c", *args[2:]]
                    code = compile("\n" * line + args[1], str(self.script), "exec")
                    exec(code, {"__name__": "__main__"})
                elif args[0].endswith("installer/runtime/bundle_swap.py"):
                    from installer.runtime import bundle_swap

                    sys.argv = [args[0], *args[1:]]
                    return int(bundle_swap.main(args[1:]) or 0)
                else:
                    raise ValueError(f"no stand-in for python3 {shlex.join(args)}")
        except SystemExit as exc:
            return exc.code if isinstance(exc.code, int) else (0 if exc.code is None else 1)
        finally:
            sys.argv = saved_argv
        return 0


def run_function(script: Path, function: str, host, *, root: Path, env: dict[str, str], args: tuple = ()) -> \
        subprocess.CompletedProcess:
    """Run `function` with `args` from `script` under /bin/sh, its commands carried out as the module docstring says.
    Returns the shell's exit status and output."""
    script = Path(script)
    folder = Path(tempfile.mkdtemp(prefix="vo-shell-"))
    try:
        bin_dir = folder / "bin"
        bin_dir.mkdir()
        shim = SHIM.format(python=sys.executable)
        for name in BRIDGED:
            (bin_dir / name).write_text(shim, encoding="utf-8")
            (bin_dir / name).chmod(0o755)
        (bin_dir / "sha256sum").write_text(SHA256SUM.format(python=sys.executable), encoding="utf-8")
        (bin_dir / "sha256sum").chmod(0o755)
        for name in READ_ONLY:
            for directory in ("/bin", "/usr/bin"):
                if os.path.exists(f"{directory}/{name}"):
                    os.symlink(f"{directory}/{name}", bin_dir / name)
                    break
        address = str(folder / "bridge")
        server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        server.bind(address)
        server.listen(4)
        server.settimeout(0.05)
        body = definitions(script) + "\n" + shlex.join([function, *args]) + "\n"
        bridge = Bridge(script, host, root)
        with open(folder / "out", "w+b") as stdout, open(folder / "err", "w+b") as stderr:
            process = subprocess.Popen(["/bin/sh", "-c", body], stdin=subprocess.DEVNULL, stdout=stdout,
                                       stderr=stderr, env={**env, "PATH": str(bin_dir),
                                                           "VO_SHELL_BRIDGE": address})
            try:
                while True:
                    try:
                        connection, _ = server.accept()
                    except socket.timeout:
                        if process.poll() is not None:
                            break
                        continue
                    with connection:
                        connection.settimeout(None)
                        data = b""
                        while not data.endswith(b"\n"):
                            part = connection.recv(65536)
                            if not part:
                                break
                            data += part
                        reply = bridge.handle(json.loads(data))
                        connection.sendall(json.dumps(reply).encode() + b"\n")
            finally:
                if process.poll() is None:
                    process.kill()
                process.wait()
                server.close()
            stdout.seek(0)
            stderr.seek(0)
            return subprocess.CompletedProcess(["sh", str(script), function], process.returncode,
                                               stdout.read().decode("utf-8", "replace"),
                                               stderr.read().decode("utf-8", "replace"))
    finally:
        _remove(folder)


def _remove(folder: Path) -> None:
    import shutil

    shutil.rmtree(folder, ignore_errors=True)


def launch_script() -> Path:
    return REPO_ROOT / "installer/usb/launch.sh"

