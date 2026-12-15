"""The ordering check: Valve Oil's print, Box, and calibration flows with one event injected at each point where
something could arrive on the printer, checked against the rank-2 properties (openspec/contracts/safety/).
`run(argv)` and `main()` are its command line (cli.py)."""


def run(argv=None) -> int:
    from installer.tests.safety.ordering.cli import run as _run

    return _run(argv)


def main():
    from installer.tests.safety.ordering.cli import main as _main

    _main()
