#!/usr/bin/env python3
"""Check Valve Oil THR artifacts, emulate the bounded LIS2DW FIFO query, the CS1237 waits and homing trigger, and the
identify dictionary."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "firmware/max4-thr-valve-oil-v2.json"
# Per THR image (patch manifest): the identify handler and the sendf it tail-calls; the FIFO instruction patches and how
# many bytes they change; and the FIFO query the emulation runs. 02.02.01.08 inlines the query in its timer handler
# (entered at `entry` with r4 = oid and r5 = the accelerometer, leaving at `exit`); 02.02.01.09 makes it a function
# (r0 = the accelerometer, r1 = oid). `body` bounds the instructions it may run besides the stubbed calls.
# `cs1237` names QIDI's CS1237 code: the reading function, the three command handlers that wait on the chip, the literal
# pool holding the oid count and table addresses and the CS1237 oid type, and the four patched waits with the address
# where QIDI's code continues after each. `trigger` is the CS1237 homing trigger's call to trsync_do_trigger: the region
# from the call (or the `cpsid i` before it) to the instruction after it, the function, and the helper the patched
# 02.02.01.08 calls instead (02.02.01.09 masks interrupts inline and needs none).
CHECKS = {
    "max4-thr-valve-oil-v2": {
        "identify": 0x080097A4, "sendf": 0x0800848C, "fifo_offsets": (0x0BFE, 0x0C04), "fifo_bytes": 5,
        "query": "inline", "entry": 0x0B74, "exit": 0x09D6, "body": ((0x0B74, 0x0C2E), (0x1260, 0x1280)),
        "spi": 0x3338, "add_timer": 0x01F8, "task_wake": 0x5C,
        "cs1237": {"read": 0x0800DB14, "config_r": 0x0800D738, "begin": 0x0800D780, "zero": 0x0800DC20,
                   "oids": 0x0800DD30, "waits": ((0x0800D512, 0x0800D518), (0x0800D7F2, 0x0800D7F8),
                                                 (0x0800DC56, 0x0800DC64), (0x0800DC7C, 0x0800DC8A))},
        "trigger": {"call": 0x0800919C, "exit": 0x080091A0, "function": 0x0800B1DC, "helper": 0x080080B8},
    },
    "smart5-thr-valve-oil-v2": {
        "identify": 0x08009894, "sendf": 0x0800848C, "fifo_offsets": (0x4430, 0x4434), "fifo_bytes": 2,
        "query": "function", "entry": 0x43A8, "exit": None, "body": ((0x43A8, 0x448E),),
        "spi": 0x3428, "add_timer": 0x01F8, "task_wake": 0x60,
        "cs1237": {"read": 0x0800DE34, "config_r": 0x0800DA58, "begin": 0x0800DAA0, "zero": 0x0800DF3C,
                   "oids": 0x0800E000, "waits": ((0x0800D832, 0x0800D838), (0x0800DB12, 0x0800DB18),
                                                 (0x0800DF72, 0x0800DF80), (0x0800DF98, 0x0800DFA6))},
        "trigger": {"call": 0x080091DA, "exit": 0x080091E2, "function": 0x0800B2CC, "helper": None},
    },
}
SHUTDOWN = 0x080082D4  # sched_shutdown(reason) in both images
TIMEOUT_STRING = "CS1237 timeout"
TIMEOUT_ID = 51
TIMEOUT_CYCLES = 10_800_000  # 150 ms at 72 MHz


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def file_hash(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def check_artifacts(stock_path: Path, patched_dir: Path, manifest: dict, manifest_path: Path = MANIFEST) -> tuple[bytes, bytes]:
    checks = CHECKS[manifest["patch_id"]]
    require(file_hash(stock_path) == manifest["stock_archive"]["sha256"], "Unknown stock archive")
    archive = patched_dir / manifest["outputs"]["archive"]
    raw_path = patched_dir / manifest["outputs"]["thr"]
    report_path = patched_dir / manifest["outputs"]["report"]
    for path in (archive, raw_path, report_path):
        require(not path.is_symlink() and path.is_file(), f"Not a regular artifact: {path.name}")
        require(
            path.with_name(path.name + ".sha256").read_text(encoding="utf-8")
            == f"{file_hash(path)}  {path.name}\n",
            f"Checksum sidecar mismatch: {path.name}",
        )

    metadata = ("date_time", "compress_type", "comment", "extra", "create_system",
                "create_version", "extract_version", "external_attr", "internal_attr", "flag_bits")
    members = []
    with zipfile.ZipFile(stock_path) as source, zipfile.ZipFile(archive) as target:
        require(source.namelist() == target.namelist(), "Archive members changed")
        require(source.comment == target.comment, "Archive comment changed")
        for original, result in zip(source.infolist(), target.infolist(), strict=True):
            require(all(getattr(original, key) == getattr(result, key) for key in metadata),
                    f"ZIP member metadata changed: {original.filename}")
            with source.open(original) as before, target.open(result) as after:
                stock_hash = hashlib.file_digest(before, "sha256").hexdigest()
                patched_hash = hashlib.file_digest(after, "sha256").hexdigest()
            members.append({"name": result.filename, "sha256": patched_hash})
            if original.filename != manifest["thr"]["member"]:
                require(stock_hash == patched_hash, f"Unexpected payload change: {original.filename}")
        stock = source.read(manifest["thr"]["member"])
        patched = target.read(manifest["thr"]["member"])
    require(raw_path.read_bytes() == patched, "Standalone THR differs from package")
    require(len(stock) == len(patched) == manifest["thr"]["size"], "THR image size changed")
    require(hashlib.sha256(stock).hexdigest() == manifest["thr"]["stock_sha256"], "Stock THR hash mismatch")
    require(hashlib.sha256(patched).hexdigest() == manifest["thr"]["patched_sha256"], "Patched THR hash mismatch")
    allowed, fifo = set(), {}
    for patch in manifest["thr"]["patches"]:
        offset = int(patch["offset"], 0)
        after = bytes.fromhex(patch["after"])
        require(patched[offset:offset + len(after)] == after, "Patch replacement mismatch")
        allowed.update(range(offset, offset + len(after)))
        if "before" in patch:
            before = bytes.fromhex(patch["before"])
            require(len(before) == len(after), "Instruction replacement changes length")
            require(stock[offset:offset + len(before)] == before, "Instruction preimage mismatch")
            if offset in checks["fifo_offsets"]:
                fifo.update({offset + i: (old, new) for i, (old, new) in enumerate(zip(before, after)) if old != new})
        else:
            require(hashlib.sha256(stock[offset:offset + len(after)]).hexdigest() == patch["before_sha256"],
                    "Dictionary preimage mismatch")
    changed = {i for i, (old, new) in enumerate(zip(stock, patched)) if old != new}
    require(changed <= allowed, "THR bytes changed outside the manifest")
    require({i: (stock[i], patched[i]) for i in changed if i in fifo} == fifo and len(fifo) == checks["fifo_bytes"],
            "Unexpected FIFO instruction delta")
    stock_dictionary = json.loads(zlib.decompress(emulate_identify(stock, manifest)))
    patched_dictionary = json.loads(zlib.decompress(emulate_identify(patched, manifest)))
    require(stock_dictionary["version"] == manifest["thr"]["stock_version"], "Stock THR dictionary version")
    require(patched_dictionary["version"] == manifest["thr"]["patched_version"], "Patched THR dictionary version")
    patched_dictionary["version"] = stock_dictionary["version"]
    strings = patched_dictionary["enumerations"]["static_string_id"]
    require(strings.pop(TIMEOUT_STRING, None) == TIMEOUT_ID, "Patched THR dictionary lacks the CS1237 timeout string")
    require(TIMEOUT_ID not in stock_dictionary["enumerations"]["static_string_id"].values(),
            "CS1237 timeout string id is already used by stock")
    require(patched_dictionary == stock_dictionary, "THR dictionary differs beyond the version and the timeout string")

    report = json.loads(report_path.read_text(encoding="utf-8"))
    require(report == {
        "schema_version": 1,
        "patch_id": manifest["patch_id"],
        "patch_manifest_sha256": file_hash(manifest_path),
        "upstream_fix": manifest["upstream_fix"],
        "stock_archive": manifest["stock_archive"],
        "thr": manifest["thr"],
        "members": members,
        "artifacts": [{"name": path.name, "sha256": file_hash(path)} for path in (archive, raw_path)],
    }, "Provenance report mismatch")
    print(f"Verified: {checks['fifo_bytes']} FIFO instruction bytes, the CS1237 code, and the identify dictionary's "
          f"version and `{TIMEOUT_STRING}` string changed; other payloads and ZIP member metadata unchanged")
    return stock, patched


def emulate_identify(image: bytes, manifest: dict) -> bytes:
    """Run the THR's identify handler and collect the data dictionary it serves."""
    from unicorn import Uc, UC_ARCH_ARM, UC_HOOK_CODE, UC_MODE_MCLASS, UC_MODE_THUMB
    from unicorn.arm_const import UC_ARM_REG_LR, UC_ARM_REG_R0, UC_ARM_REG_R1, UC_ARM_REG_R2, UC_ARM_REG_R3, UC_ARM_REG_SP

    base, sentinel, args = int(manifest["thr"]["load_address"], 0), 0x08000001, 0x20001000
    machine = Uc(UC_ARCH_ARM, UC_MODE_MCLASS | UC_MODE_THUMB)
    machine.mem_map(0x08000000, 0x100000)
    machine.mem_write(base, image)
    machine.mem_map(0x20000000, 0x10000)
    captured = []

    def sendf(uc, address, size, user_data):
        captured.append((uc.reg_read(UC_ARM_REG_R1), uc.reg_read(UC_ARM_REG_R2), uc.reg_read(UC_ARM_REG_R3)))
        uc.emu_stop()

    identify, sendf_address = CHECKS[manifest["patch_id"]]["identify"], CHECKS[manifest["patch_id"]]["sendf"]
    machine.hook_add(UC_HOOK_CODE, sendf, begin=sendf_address, end=sendf_address + 1)
    data = b""
    while True:
        machine.mem_write(args, struct.pack("<II", len(data), 40))
        machine.reg_write(UC_ARM_REG_R0, args)
        machine.reg_write(UC_ARM_REG_SP, 0x2000F000)
        machine.reg_write(UC_ARM_REG_LR, sentinel)
        captured.clear()
        machine.emu_start(identify | 1, sentinel & ~1, count=200)
        require(len(captured) == 1, "THR identify did not send a response")
        offset, count, pointer = captured[0]
        require(offset == len(data), "THR identify answered the wrong offset")
        chunk = bytes(machine.mem_read(pointer, count)) if count else b""
        data += chunk
        if len(chunk) < 40:
            return data


def check_fifo_execution(stock: bytes, patched: bytes, manifest: dict) -> None:
    from capstone import Cs, CS_ARCH_ARM, CS_MODE_MCLASS, CS_MODE_THUMB
    from unicorn import Uc, UC_ARCH_ARM, UC_HOOK_CODE, UC_MODE_MCLASS, UC_MODE_THUMB
    from unicorn.arm_const import (
        UC_ARM_REG_LR, UC_ARM_REG_PC, UC_ARM_REG_R0, UC_ARM_REG_R1, UC_ARM_REG_R2, UC_ARM_REG_R3,
        UC_ARM_REG_R4, UC_ARM_REG_R5, UC_ARM_REG_SP,
    )

    base = int(manifest["thr"]["load_address"], 0)
    for patch in manifest["thr"]["patches"]:
        if "before" not in patch or len(patch["after"]) > 64:  # the CS1237 helpers are listed by check_cs1237_waits
            continue
        offset = int(patch["offset"], 0)
        instructions = Cs(CS_ARCH_ARM, CS_MODE_MCLASS | CS_MODE_THUMB).disasm(
            patched[offset:offset + len(bytes.fromhex(patch["after"]))], base + offset
        )
        print("Patched instructions:", "; ".join(f"{i.address:#010x}: {i.mnemonic} {i.op_str}" for i in instructions))

    checks = CHECKS[manifest["patch_id"]]
    ram, ax, stack, clock = 0x20000000, 0x20002000, 0x2000F000, 0xE0001000
    function = checks["query"] == "function"
    entry = base + checks["entry"]
    # A function returns to a sentinel just past the image; the inline query jumps to its handler's exit.
    exit_pc = base + 0x8F00 if function else base + checks["exit"]
    spi, sendf, add_timer = base + checks["spi"], checks["sendf"], base + checks["add_timer"]
    body = tuple((base + start, base + end) for start, end in checks["body"])
    sample = bytes([1, 2, 3, 4, 5, 6])
    cases = 0
    for image, fixed in ((stock, False), (patched, True)):
        machine = Uc(UC_ARCH_ARM, UC_MODE_MCLASS | UC_MODE_THUMB)
        machine.mem_map(base, 0x9000)
        machine.mem_write(base, image)
        machine.mem_map(ram, 0x10000)
        machine.mem_map(clock, 0x1000)
        state = {}

        def intercept(uc, address, size, user_data):
            if address == spi:
                length, pointer = uc.reg_read(UC_ARM_REG_R2), uc.reg_read(UC_ARM_REG_R3)
                command = uc.mem_read(pointer, 1)[0]
                state["spi"].append((command, length))
                if (command, length) == (0xA8, 7):
                    uc.mem_write(pointer + 1, sample)
                elif (command, length) == (0xAF, 2):
                    uc.mem_write(pointer + 1, bytes([state["status"]]))
                else:
                    raise ValueError("Unexpected SPI transaction")
            elif address == sendf:
                state["reports"].append((uc.reg_read(UC_ARM_REG_R1), uc.reg_read(UC_ARM_REG_R2),
                                         uc.reg_read(UC_ARM_REG_R3)))
            elif address == add_timer:
                state["timers"] += 1
            else:
                require(any(start <= address < end for start, end in body), f"Execution escaped FIFO block: {address:#x}")
                return
            uc.reg_write(UC_ARM_REG_PC, uc.reg_read(UC_ARM_REG_LR))

        machine.hook_add(UC_HOOK_CODE, intercept)
        for status in range(256):
            for buffered in (0, 42):
                state.update(status=status, spi=[], reports=[], timers=0)
                machine.mem_write(ram, bytes(0x10000))
                machine.mem_write(clock + 4, struct.pack("<I", 123456))
                machine.mem_write(ram + 8, b"\x01")
                machine.mem_write(ax + 0x0C, struct.pack("<I", 180000))
                machine.mem_write(ax + 0x10, struct.pack("<I", ram + 0x3000))
                machine.mem_write(ax + 0x14, b"\x01")
                machine.mem_write(ax + 0x16, struct.pack("<HHB", 7, 17, buffered))
                machine.reg_write(UC_ARM_REG_SP, stack)
                if function:
                    machine.reg_write(UC_ARM_REG_R0, ax)
                    machine.reg_write(UC_ARM_REG_R1, 3)
                    machine.reg_write(UC_ARM_REG_LR, exit_pc | 1)
                else:
                    machine.reg_write(UC_ARM_REG_R4, 3)
                    machine.reg_write(UC_ARM_REG_R5, ax)
                machine.emu_start(entry | 1, exit_pc, count=256)
                require(machine.reg_read(UC_ARM_REG_PC) == exit_pc, "FIFO block did not terminate")
                wake = bool(status & 0x3F) if fixed else not bool(status & 0x3F)
                context = f"{'patched' if fixed else 'stock'} status={status:#x} buffered={buffered}"
                require(state["spi"] == [(0xA8, 7), (0xAF, 2)], f"SPI sample read changed: {context}")
                require(state["timers"] == int(not wake), f"FIFO timer decision wrong: {context}")
                require(machine.mem_read(ram + checks["task_wake"], 1)[0] == int(wake), f"Task wake wrong: {context}")
                require(machine.mem_read(ram + 8, 1)[0] == int(not wake), f"Scheduler state wrong: {context}")
                require(machine.mem_read(ax + 0x14, 1)[0] == int(wake), f"Pending flag wrong: {context}")
                require(machine.mem_read(ax + 0x1B + buffered, 6) == sample, f"Sample copy changed: {context}")
                sequence, overflows, count = struct.unpack("<HHB", machine.mem_read(ax + 0x16, 5))
                require((sequence, overflows, count) == (7 + int(buffered == 42),
                        17 + int(bool(status & 0x40)), 0 if buffered == 42 else 6),
                        f"Reporting or overflow accounting changed: {context}")
                require(state["reports"] == ([(3, 7, 48)] if buffered == 42 else []),
                        f"Bulk report changed: {context}")
                if not wake:
                    waketime = struct.unpack("<I", machine.mem_read(ax + 8, 4))[0]
                    require(waketime == 303456, f"Polling interval changed: {context}")
                cases += 1
    print(f"Verified {cases} stock/patched ARM executions: all FIFO status bytes, partial/full report buffers")


# CS1237 emulation: DOUT on PA4 and SCLK on PB5. Each read of DOUT costs IDR_STEP virtual cycles and each read of the
# DWT cycle counter CYCCNT_STEP, so time passes in QIDI's polls too. The clock starts 5,000,000 cycles before the
# counter wraps, so every limit crosses the wrap.
DOUT_PIN, DOUT_PORT, DOUT_MASK = 4, 0x40010800, 1 << 4
SCLK_PORT, SCLK_MASK = 0x40010C00, 1 << 5
CYCCNT = 0xE0001004
IDR_STEP, CYCCNT_STEP = 251, 499
CLOCK_START = (1 << 32) - 5_000_000
GIVE_UP = 43_200_000  # 600 ms, past the watchdog's longest period of 546 ms
RETURN, STACK_TOP, SENSOR, OID_TABLE = 0x0801F000, 0x20007800, 0x20002000, 0x20001000
STACK_SPAN = 0x1000


class Cs1237:
    """The load cell on the emulated pins. Each wait for DOUT low starts at the first DOUT read after the previous
    reading's 27th SCLK rising edge and ends `delays[n]` cycles later, or never when it is None. Rising edges 1 to 24
    then shift out `values[n]` MSB first, and DOUT reads high after them. The last delay and value repeat."""

    def __init__(self, delays, values):
        self.delays, self.values = list(delays), list(values)
        self.readings, self.state, self.ready_at, self.edges = 0, "idle", None, 0

    def dout(self, clock: int) -> int:
        if self.state == "idle":
            delay = self.delays[min(self.readings, len(self.delays) - 1)]
            self.state, self.ready_at = "waiting", None if delay is None else clock + delay
        if self.state == "waiting":
            if self.ready_at is None or clock < self.ready_at:
                return 1
            self.state, self.edges = "ready", 0
        value = self.values[min(self.readings, len(self.values) - 1)]
        return (value >> (24 - self.edges)) & 1 if 1 <= self.edges <= 24 else int(self.edges > 24)

    def rising_edge(self) -> None:
        if self.state == "ready":
            self.edges += 1
            if self.edges == 27:
                self.state, self.readings = "idle", self.readings + 1


class Cs1237Bench:
    """One THR image in unicorn with the CS1237 model on its pins, QIDI's sendf recorded and sched_shutdown stopped."""

    def __init__(self, image: bytes, manifest: dict, chip: Cs1237):
        from unicorn import Uc, UC_ARCH_ARM, UC_HOOK_CODE, UC_HOOK_MEM_READ, UC_HOOK_MEM_WRITE, UC_MODE_MCLASS, UC_MODE_THUMB
        from unicorn import arm_const

        self.arm = arm_const
        self.chip, self.clock, self.given_up = chip, CLOCK_START, False
        self.sent, self.writes, self.shutdown, self.lowest = [], [], None, STACK_TOP
        self.helper_reads, self.site, self.sclk = [], None, False
        self.helpers = helper_span(manifest)
        checks = CHECKS[manifest["patch_id"]]
        self.cs = checks["cs1237"]
        uc = self.uc = Uc(UC_ARCH_ARM, UC_MODE_MCLASS | UC_MODE_THUMB)
        uc.mem_map(0x08000000, 0x20000)
        uc.mem_write(int(manifest["thr"]["load_address"], 0), image)
        uc.mem_map(0x20000000, 0x10000)
        uc.mem_map(0x40000000, 0x30000)
        uc.mem_map(CYCCNT & ~0xFFF, 0x1000)
        count, table, oid_type = struct.unpack_from("<III", image, self.cs["oids"] - 0x08008000)
        uc.mem_write(count, b"\x01")
        uc.mem_write(table, struct.pack("<I", OID_TABLE))
        uc.mem_write(OID_TABLE, struct.pack("<II", oid_type, SENSOR))
        # What config_cs1237 and an earlier exchange leave: DOUT as an input, SCLK as an output, and DOUT's pin.
        uc.mem_write(SENSOR + 0x0C, struct.pack("<IIII", DOUT_PORT, DOUT_MASK, SCLK_PORT, SCLK_MASK))
        uc.mem_write(SENSOR + 0x24, struct.pack("<I", DOUT_PIN))
        uc.hook_add(UC_HOOK_MEM_READ, self.read_dout, begin=DOUT_PORT + 8, end=DOUT_PORT + 11)
        uc.hook_add(UC_HOOK_MEM_READ, self.read_clock, begin=CYCCNT, end=CYCCNT + 3)
        uc.hook_add(UC_HOOK_MEM_WRITE, self.write_peripheral, begin=0x40000000, end=0x4002FFFF)
        uc.hook_add(UC_HOOK_MEM_WRITE, self.write_stack, begin=STACK_TOP - STACK_SPAN, end=STACK_TOP - 1)
        uc.hook_add(UC_HOOK_CODE, self.sendf, begin=checks["sendf"], end=checks["sendf"])
        uc.hook_add(UC_HOOK_CODE, self.stop_shutdown, begin=SHUTDOWN, end=SHUTDOWN)
        for site, _ in self.cs["waits"]:
            uc.hook_add(UC_HOOK_CODE, self.enter_wait, begin=site, end=site)

    def tick(self, cycles: int) -> None:
        self.clock += cycles
        if self.clock - CLOCK_START > GIVE_UP:
            self.given_up = True
            self.uc.emu_stop()

    def read_dout(self, uc, access, address, size, value, data):
        uc.mem_write(DOUT_PORT + 8, struct.pack("<I", DOUT_MASK if self.chip.dout(self.clock) else 0))
        self.tick(IDR_STEP)

    def read_clock(self, uc, access, address, size, value, data):
        uc.mem_write(CYCCNT, struct.pack("<I", self.clock & 0xFFFFFFFF))
        if self.helpers[0] <= uc.reg_read(self.arm.UC_ARM_REG_PC) < self.helpers[1]:
            self.helper_reads.append(self.clock)
        self.tick(CYCCNT_STEP)

    def write_peripheral(self, uc, access, address, size, value, data):
        self.writes.append((address, size, value & ((1 << (8 * size)) - 1)))
        if address == SCLK_PORT + 0x10 and size == 4:
            if value & SCLK_MASK and not self.sclk:
                self.chip.rising_edge()
            self.sclk = bool(value & SCLK_MASK) or (self.sclk and not value & (SCLK_MASK << 16))

    def write_stack(self, uc, access, address, size, value, data):
        self.lowest = min(self.lowest, address)

    def sendf(self, uc, address, size, data):
        a = self.arm
        r3 = uc.reg_read(a.UC_ARM_REG_R3)
        sp = uc.reg_read(a.UC_ARM_REG_SP)
        pointed = bytes(uc.mem_read(r3, 8)) if 0x20000000 <= r3 < 0x2000FFF8 else b""
        self.sent.append((*(uc.reg_read(r) for r in (a.UC_ARM_REG_R0, a.UC_ARM_REG_R1, a.UC_ARM_REG_R2)), r3, pointed,
                          bytes(uc.mem_read(sp, 16))))
        uc.reg_write(a.UC_ARM_REG_PC, uc.reg_read(a.UC_ARM_REG_LR))

    def stop_shutdown(self, uc, address, size, data):
        a = self.arm
        self.shutdown = (uc.reg_read(a.UC_ARM_REG_R0), uc.reg_read(a.UC_ARM_REG_LR))
        uc.emu_stop()

    def enter_wait(self, uc, address, size, data):
        self.helper_reads, self.site = [], address

    def registers(self) -> dict:
        a = self.arm
        names = [f"r{n}" for n in range(13)] + ["sp", "lr", "pc", "xpsr", "primask"]
        ids = [getattr(a, f"UC_ARM_REG_R{n}") for n in range(13)] + [a.UC_ARM_REG_SP, a.UC_ARM_REG_LR, a.UC_ARM_REG_PC,
                                                                      a.UC_ARM_REG_XPSR, a.UC_ARM_REG_PRIMASK]
        values = {name: self.uc.reg_read(reg) for name, reg in zip(names, ids)}
        values["xpsr"] &= 0xF8000000  # N, Z, C, V, Q
        return values

    def ram(self) -> bytes:
        """RAM other than the stack below the entry stack pointer, where only call frames differ."""
        memory = bytes(self.uc.mem_read(0x20000000, 0x10000))
        low, high = STACK_TOP - STACK_SPAN - 0x20000000, STACK_TOP - 0x20000000
        return memory[:low] + memory[high:]

    def call(self, handler: int, args: tuple[int, ...]) -> None:
        a = self.arm
        self.uc.mem_write(0x20003000, struct.pack(f"<{len(args)}I", *args))
        self.uc.reg_write(a.UC_ARM_REG_R0, 0x20003000)
        self.uc.reg_write(a.UC_ARM_REG_SP, STACK_TOP)
        self.uc.reg_write(a.UC_ARM_REG_LR, RETURN | 1)
        self.uc.emu_start(handler | 1, RETURN, count=40_000_000)

    def run_wait(self, site: int, exit_pc: int, registers: dict) -> None:
        a = self.arm
        for name, value in registers.items():
            self.uc.reg_write(getattr(a, f"UC_ARM_REG_{name.upper()}"), value)
        self.uc.emu_start(site | 1, exit_pc, count=40_000_000)

    def returned(self, exit_pc: int = RETURN) -> bool:
        return self.uc.reg_read(self.arm.UC_ARM_REG_PC) == exit_pc and not self.shutdown and not self.given_up


def helper_span(manifest: dict) -> tuple[int, int]:
    """Where the CS1237 helpers are: the one patch too long to be an instruction replacement."""
    base = int(manifest["thr"]["load_address"], 0)
    (offset, length), = ((int(p["offset"], 0), len(bytes.fromhex(p["after"]))) for p in manifest["thr"]["patches"]
                         if "before" in p and len(p["after"]) > 64)
    return base + offset, base + offset + length


BRANCH = re.compile(r"(b(eq|ne|hs|lo|cs|cc|mi|pl|vs|vc|hi|ls|ge|lt|gt|le|al)?|cbn?z)(\.w|\.n)?")


def require_lr_dead(image: bytes, base: int, start: int) -> None:
    """Every path from `start` overwrites LR, with a call or otherwise, before any instruction reads it."""
    from capstone import Cs, CS_ARCH_ARM, CS_MODE_MCLASS, CS_MODE_THUMB
    from capstone.arm import ARM_OP_IMM, ARM_REG_LR

    disassembler = Cs(CS_ARCH_ARM, CS_MODE_MCLASS | CS_MODE_THUMB)
    disassembler.detail = True
    pending, seen = [start], set()
    while pending:
        address = pending.pop()
        for _ in range(96):
            if address in seen:
                break
            seen.add(address)
            instruction = next(disassembler.disasm(image[address - base:address - base + 4], address, 1))
            require(ARM_REG_LR not in instruction.regs_access()[0], f"LR is read at {address:#x}")
            if instruction.mnemonic in ("bl", "blx"):
                break
            require(not instruction.mnemonic.startswith(("pop", "ldm", "bx", "mov", "tb")) or "pc" not in
                    instruction.op_str or instruction.mnemonic.startswith(("pop", "ldm")),
                    f"Unexpected control flow at {address:#x}")
            if instruction.mnemonic.startswith(("pop", "ldm")) and "pc" in instruction.op_str:
                break
            if ARM_REG_LR in instruction.regs_access()[1]:
                break
            target = instruction.operands[-1].imm if instruction.operands and \
                instruction.operands[-1].type == ARM_OP_IMM and BRANCH.fullmatch(instruction.mnemonic) else None
            if target is not None:
                pending.append(target)
                if instruction.mnemonic in ("b", "b.w"):
                    break
            address += instruction.size
        else:
            raise ValueError(f"LR liveness walk from {start:#x} did not end")


def check_cs1237_waits(stock: bytes, patched: bytes, manifest: dict) -> None:
    """Run QIDI's CS1237 commands and each patched wait on both images: a CS1237 that answers gives the same results,
    and one that never answers shuts the patched THR down with the CS1237 timeout string within the limit."""
    from capstone import Cs, CS_ARCH_ARM, CS_MODE_MCLASS, CS_MODE_THUMB
    import random

    base = int(manifest["thr"]["load_address"], 0)
    cs = CHECKS[manifest["patch_id"]]["cs1237"]
    cave, end = (address - base for address in helper_span(manifest))
    require(0x40 <= cave and end <= 0x40 + 37 * 4, "CS1237 helpers outside the vector slots of IRQs 0 to 36")
    require(set(struct.unpack_from(f"<{(end - cave) // 4}I", stock, cave)) == {struct.unpack_from("<I", stock, 8)[0]},
            "Replaced vector slots don't all hold the default handler")
    disassembler = Cs(CS_ARCH_ARM, CS_MODE_MCLASS | CS_MODE_THUMB)
    listing = [f"{i.address:#010x}: {i.mnemonic} {i.op_str}" for i in disassembler.disasm(patched[cave:end - 8], base + cave)]
    print("CS1237 helpers:", "; ".join(listing))
    literals = struct.unpack_from("<II", patched, end - 8)
    require(literals == (CYCCNT, TIMEOUT_CYCLES), "CS1237 helper literals changed")
    for site, exit_pc in cs["waits"]:
        require_lr_dead(stock, base, exit_pc)
    print(f"Verified LR is overwritten before it is read after each of the {len(cs['waits'])} patched waits")

    sample = 0x00A52C  # a small positive reading, far from QIDI's weight_error value 0x800000
    readings = [sample + 3 * n for n in range(16)]
    handlers = (("query_cs1237_config_r", cs["config_r"], (0,)), ("query_cs1237_begin", cs["begin"], (0, 0x3C)),
                ("query_cs1237_zero", cs["zero"], (0,)))
    answers = {"at once": [0], "after 1 ms": [72_000], "after 0.78 ms and 3.1 ms of settling": [56_250, 225_000],
               "just inside the limit": [TIMEOUT_CYCLES - 20_000, 0],
               "just inside the limit at the second wait": [0, TIMEOUT_CYCLES - 20_000, 0]}
    runs = 0
    for name, handler, args in handlers:
        for label, delays in answers.items():
            results = []
            for image in (stock, patched):
                bench = Cs1237Bench(image, manifest, Cs1237(delays, readings))
                bench.call(handler, args)
                context = f"{name} answering {label}"
                require(bench.returned(), f"{context} did not finish on the {'patched' if results else 'stock'} THR")
                registers = bench.registers()
                results.append(({k: v for k, v in registers.items() if k not in ("pc",)}, bench.sent, bench.writes,
                                bench.ram(), bench.lowest))
            (stock_registers, *stock_rest), (patched_registers, *patched_rest) = results
            require(stock_registers == patched_registers, f"{context}: registers on return differ")
            require(stock_rest[:3] == patched_rest[:3], f"{context}: replies, pin writes, or RAM differ from stock")
            require(stock_rest[0], f"{context}: no reply sent")
            require(patched_rest[3] >= stock_rest[3] - 8, f"{context}: stack use grew by more than 8 bytes")
            runs += 1
    print(f"Verified {runs} stock/patched runs of query_cs1237_config_r, query_cs1237_begin, and query_cs1237_zero "
          "with a CS1237 answering at once, after a delay, and just inside the limit: same replies, pin writes, RAM, "
          "and registers; at most 8 more bytes of stack")

    silent = [("query_cs1237_config_r", cs["config_r"], (0,), [None], readings, cs["waits"][0][0]),
              ("query_cs1237_begin", cs["begin"], (0, 0x3C), [None], readings, cs["waits"][1][0]),
              ("query_cs1237_begin", cs["begin"], (0, 0x3C), [0, None], readings, cs["waits"][0][0]),
              ("query_cs1237_zero", cs["zero"], (0,), [None], readings, cs["waits"][2][0]),
              ("query_cs1237_zero", cs["zero"], (0,), [0, 0, 0, None], readings, cs["waits"][2][0]),
              ("query_cs1237_zero", cs["zero"], (0,), [0], [0], cs["waits"][2][0])]
    for name, handler, args, delays, values, site in silent:
        context = f"{name} with delays {delays} and readings {values[:1]}"
        stuck = Cs1237Bench(stock, manifest, Cs1237(delays, values))
        stuck.call(handler, args)
        require(stuck.given_up and not stuck.shutdown, f"{context}: stock THR did not keep waiting")
        bench = Cs1237Bench(patched, manifest, Cs1237(delays, values))
        bench.call(handler, args)
        require(bench.shutdown is not None and bench.shutdown[0] == TIMEOUT_ID, f"{context}: no CS1237 timeout shutdown")
        require(base + cave <= bench.shutdown[1] < base + end, f"{context}: shutdown not called by the CS1237 helpers")
        start, *checks = bench.helper_reads
        require(checks and all(read - start < TIMEOUT_CYCLES for read in checks[:-1])
                and checks[-1] - start >= TIMEOUT_CYCLES, f"{context}: shutdown not at the first check past the limit")
        require(stuck.site == bench.site == site, f"{context}: stock stalls or the patched THR stops at another wait")
    print(f"Verified {len(silent)} CS1237 failures: a CS1237 that never pulls DOUT low, at the first wait and at later "
          "ones, and one that reads 0, keep the stock THR waiting past 600 ms and shut the patched THR down with "
          f"static string {TIMEOUT_ID} ({TIMEOUT_STRING}) at its first check {TIMEOUT_CYCLES / 72e3:.0f} ms or more after the "
          "wait starts")

    generator = random.Random(1237)
    cases = 0
    for index, (site, exit_pc) in enumerate(cs["waits"]):
        for label, delays in (("at once", [0]), ("after 1 ms", [72_000]), ("never", [None])):
            for _ in range(4):
                registers = {f"r{n}": generator.getrandbits(32) for n in range(13)}
                registers.update(sp=STACK_TOP, lr=generator.getrandbits(32) | 1,
                                 xpsr=(generator.getrandbits(5) << 27) | 0x01000000, primask=generator.getrandbits(1))
                if index < 2:
                    registers.update(r1=DOUT_PORT, r2=DOUT_MASK)
                else:
                    registers.update(r4=SENSOR)
                outcome = []
                for image in (stock, patched):
                    bench = Cs1237Bench(image, manifest, Cs1237(delays, readings))
                    if index == 3:
                        bench.uc.mem_write(SENSOR + 0x3A, bytes(4))
                    bench.run_wait(site, exit_pc, registers)
                    outcome.append(bench)
                old, new = outcome
                context = f"wait at {site:#x} answering {label}"
                if delays == [None]:
                    require(old.given_up and new.shutdown is not None and new.shutdown[0] == TIMEOUT_ID,
                            f"{context}: no CS1237 timeout shutdown")
                    continue
                require(old.returned(exit_pc) and new.returned(exit_pc), f"{context}: did not leave the wait")
                before, after = old.registers(), new.registers()
                require({k: v for k, v in before.items() if k != "lr"} == {k: v for k, v in after.items() if k != "lr"},
                        f"{context}: registers, flags, or PRIMASK differ from stock")
                require(old.ram() == new.ram() and old.writes == new.writes,
                        f"{context}: RAM or pin writes differ from stock")
                require(bytes(old.uc.mem_read(STACK_TOP, 0x100)) == bytes(new.uc.mem_read(STACK_TOP, 0x100)),
                        f"{context}: stack above the stack pointer differs")
                cases += 1
    print(f"Verified {cases} runs of the four patched waits from random registers and flags: on leaving each wait, "
          "every register but LR, the flags, PRIMASK, RAM, and pin writes match stock")


TRSYNC, SIGNALS, CALLBACK = 0x20004000, 0x20004100, 0x20005000


def check_trigger(stock: bytes, patched: bytes, manifest: dict) -> None:
    """Run the CS1237 homing trigger's call to trsync_do_trigger on both images: the patched THR runs it and the
    signal callbacks with interrupts masked, as QIDI's 02.02.01.09 does, unmasks them after, and otherwise leaves the
    same registers, flags, RAM, and stack as stock."""
    from capstone import Cs, CS_ARCH_ARM, CS_MODE_MCLASS, CS_MODE_THUMB
    import random

    base = int(manifest["thr"]["load_address"], 0)
    trigger = CHECKS[manifest["patch_id"]]["trigger"]
    helper = trigger["helper"]
    if helper is not None:
        offset = helper - base
        patch, = (p for p in manifest["thr"]["patches"] if int(p["offset"], 0) == offset)
        length = len(bytes.fromhex(patch["after"]))
        require(0x40 <= offset and offset + length <= 0x40 + 37 * 4 and length % 4 == 0,
                "Trigger helper outside the vector slots of IRQs 0 to 36")
        require(set(struct.unpack_from(f"<{length // 4}I", stock, offset)) == {struct.unpack_from("<I", stock, 8)[0]},
                "Trigger helper slots don't all hold the default handler")
        disassembler = Cs(CS_ARCH_ARM, CS_MODE_MCLASS | CS_MODE_THUMB)
        listing = [f"{i.mnemonic} {i.op_str}" for i in disassembler.disasm(patched[offset:offset + length], helper)]
        require(listing == ["push {r4, lr}", "cpsid i", f"bl #{trigger['function']:#x}", "cpsie i", "pop {r4, pc}"],
                f"Trigger helper changed: {listing}")
        print("Trigger helper:", "; ".join(listing))
        require_lr_dead(stock, base, trigger["exit"])

    generator = random.Random(1236)
    cases = 0
    for label, flags, nodes in (("armed with two signals", 0x0B, 2), ("armed with no signals", 0x01, 0),
                                ("not armed", 0x0A, 2)):
        for _ in range(4):
            registers = {f"r{n}": generator.getrandbits(32) for n in range(13)}
            registers.update(r0=TRSYNC, r1=generator.getrandbits(8), sp=STACK_TOP, lr=generator.getrandbits(32) | 1,
                             xpsr=(generator.getrandbits(5) << 27) | 0x01000000, primask=0)
            outcome = []
            for image in (stock, patched):
                bench = Cs1237Bench(image, manifest, Cs1237([0], [0]))
                uc, a = bench.uc, bench.arm
                # Two signal nodes {next, callback, spare}; each callback stores the reason in its node and returns.
                uc.mem_write(TRSYNC, bytes(28) + struct.pack("<IB", SIGNALS if nodes else 0, flags))
                uc.mem_write(SIGNALS, struct.pack("<8I", SIGNALS + 16, CALLBACK | 1, 0, 0, 0, CALLBACK | 1, 0, 0))
                uc.mem_write(CALLBACK, bytes.fromhex("81607047"))  # str r1, [r0, #8]; bx lr
                masked = []

                def record(uc, address, size, data, masked=masked, a=a):
                    masked.append((address, uc.reg_read(a.UC_ARM_REG_PRIMASK)))

                from unicorn import UC_HOOK_CODE
                for address in (trigger["function"], CALLBACK):
                    uc.hook_add(UC_HOOK_CODE, record, begin=address, end=address)
                bench.run_wait(trigger["call"], trigger["exit"], registers)
                outcome.append((bench, masked))
            (old, old_masked), (new, new_masked) = outcome
            context = f"trsync_do_trigger {label}"
            require(old.returned(trigger["exit"]) and new.returned(trigger["exit"]), f"{context}: did not return")
            expected = [trigger["function"]] + ([CALLBACK] * nodes if flags & 1 else [])
            require([address for address, _ in new_masked] == [address for address, _ in old_masked] == expected,
                    f"{context}: trsync_do_trigger or its callbacks ran differently")
            require(all(primask == 1 for _, primask in new_masked), f"{context}: ran with interrupts enabled")
            before, after = old.registers(), new.registers()
            require(after["primask"] == 0, f"{context}: interrupts stay masked after the trigger")
            require({k: v for k, v in before.items() if k != "lr"} == {k: v for k, v in after.items() if k != "lr"},
                    f"{context}: registers, flags, or PRIMASK differ from stock")
            require(old.ram() == new.ram(), f"{context}: trigger state or RAM differs from stock")
            require(bytes(old.uc.mem_read(STACK_TOP, 0x100)) == bytes(new.uc.mem_read(STACK_TOP, 0x100)),
                    f"{context}: stack above the stack pointer differs")
            require(new.lowest >= old.lowest - 8, f"{context}: stack use grew by more than 8 bytes")
            cases += 1
    stock_masked = "masked" if old_masked and old_masked[0][1] else "unmasked"
    print(f"Verified {cases} stock/patched runs of the CS1237 trigger's trsync_do_trigger call (interrupts {stock_masked} "
          "on stock): the patched THR runs it and its callbacks with interrupts masked and unmasks them after, with "
          "the same trigger state, RAM, registers, and flags as stock")


def check_rejections(stock_path: Path, patched_dir: Path, manifest: dict, manifest_path: Path = MANIFEST) -> None:
    choose = ["--manifest", manifest_path.name]
    with tempfile.TemporaryDirectory(prefix="thr-fifo-rejections-") as temporary:
        root = Path(temporary)
        corrupt = root / "corrupt.zip"
        shutil.copyfile(stock_path, corrupt)
        with corrupt.open("r+b") as handle:
            handle.write(b"\x00")
        for index, path in enumerate((corrupt, patched_dir / manifest["outputs"]["archive"],
                                      patched_dir / manifest["outputs"]["thr"])):
            output = root / f"rejected-{index}"
            result = subprocess.run([sys.executable, str(ROOT / "scripts/build_thr_firmware.py"),
                                     "--stock-archive", str(path), "--output-dir", str(output), *choose],
                                    capture_output=True, text=True)
            require(result.returncode == 1 and not output.exists(), "Unsafe input produced artifacts")
        existing = root / "existing"
        existing.mkdir()
        sentinel = existing / "keep.txt"
        sentinel.write_bytes(b"keep")
        result = subprocess.run([sys.executable, str(ROOT / "scripts/build_thr_firmware.py"),
                                 "--stock-archive", str(stock_path), "--output-dir", str(existing), *choose],
                                capture_output=True, text=True)
        require(result.returncode == 1 and list(existing.iterdir()) == [sentinel]
                and sentinel.read_bytes() == b"keep", "Existing output was overwritten")
    require(file_hash(stock_path) == manifest["stock_archive"]["sha256"], "Input archive was modified")
    print("Verified rejection of modified/already-patched archives, raw images, and existing destinations")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stock-archive", type=Path, required=True)
    parser.add_argument("--patched-dir", type=Path, required=True)
    parser.add_argument("--manifest", default=MANIFEST.name, choices=sorted(f"{patch_id}.json" for patch_id in CHECKS),
                        help="patch manifest in firmware/ the artifacts were built from (default: Max 4 and Plus 5)")
    args = parser.parse_args()
    try:
        manifest_path = ROOT / "firmware" / args.manifest
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        stock, patched = check_artifacts(args.stock_archive, args.patched_dir, manifest, manifest_path)
        check_fifo_execution(stock, patched, manifest)
        check_cs1237_waits(stock, patched, manifest)
        check_trigger(stock, patched, manifest)
        check_rejections(args.stock_archive, args.patched_dir, manifest, manifest_path)
    except ImportError as error:
        print(f"Missing checking dependency: {error}. Install firmware/check-requirements.txt", file=sys.stderr)
        return 1
    except (OSError, ValueError, zipfile.BadZipFile, zlib.error) as error:
        print(f"Firmware check failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
