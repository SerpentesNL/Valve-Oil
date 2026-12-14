"""Valve Oil's Klipper works out the short lines of dense infill with less CPU: bed mesh sends a move no longer than
its split distance without setting up a split, looks the mesh up with plain comparisons, the dispatcher takes a
"G1 X Y E" line's words from one match, CoreXY checks only Z again for a move with Z, and a Move keeps its attributes
in slots. Each must give the toolhead exactly what the code before it gave, so each test runs the old code beside the
new on the same inputs."""
from __future__ import annotations

import itertools
import math
import random
import struct
import types
import unittest

from installer.tests.helpers import REPO_ROOT, load_source
from installer.tests.klipper.test_step_underrun import toolhead

KLIPPY = REPO_ROOT / "klipper/klippy"


def load_bed_mesh():
    package = types.ModuleType("vo_test_short_extras")
    package.__path__ = []
    package.probe = types.ModuleType("vo_test_short_extras.probe")
    return load_source("vo_test_short_extras.bed_mesh", KLIPPY / "extras/bed_mesh.py",
                       stand_ins={"vo_test_short_extras": package, "vo_test_short_extras.probe": package.probe})


bed_mesh = load_bed_mesh()
gcode = load_source("vo_test_short_gcode", KLIPPY / "gcode.py")
corexy = load_source("vo_test_short_corexy", KLIPPY / "kinematics/corexy.py",
                     stand_ins={"stepper": types.ModuleType("stepper")})


def same(a, b):
    """Equal down to the bits, so 0. and -0. differ and NaN matches NaN."""
    if isinstance(a, float) and isinstance(b, float):
        return struct.pack("<d", a) == struct.pack("<d", b)
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        return type(a) is type(b) and len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    return type(a) is type(b) and a == b


def outcome(call):
    try:
        return ("value", call())
    except Exception as e:  # the old and new code must raise the same error
        return ("error", type(e).__name__, str(e))


def mesh(count=25, dist=15., low=15.):
    z = object.__new__(bed_mesh.ZMesh)
    rng = random.Random(686)
    z.mesh_matrix = [[rng.uniform(-.3, .3) for _ in range(count)] for _ in range(count)]
    z.mesh_offsets = [0., 0.]
    z.mesh_x_min = z.mesh_y_min = low
    z.mesh_x_count = z.mesh_y_count = count
    z.mesh_x_dist = z.mesh_y_dist = dist
    return z


def calc_z_before(self, x, y):
    """ZMesh.calc_z with min() and max() clamps, as before."""
    tbl = self.mesh_matrix
    coord = x + self.mesh_offsets[0]
    xidx = int(math.floor((coord - self.mesh_x_min) / self.mesh_x_dist))
    xidx = min(self.mesh_x_count - 2, max(0, xidx))
    tx = (coord - (self.mesh_x_min + self.mesh_x_dist * xidx)) / self.mesh_x_dist
    tx = min(1., max(0., tx))
    coord = y + self.mesh_offsets[1]
    yidx = int(math.floor((coord - self.mesh_y_min) / self.mesh_y_dist))
    yidx = min(self.mesh_y_count - 2, max(0, yidx))
    ty = (coord - (self.mesh_y_min + self.mesh_y_dist * yidx)) / self.mesh_y_dist
    ty = min(1., max(0., ty))
    row0, row1 = tbl[yidx], tbl[yidx + 1]
    omtx = 1. - tx
    z0 = omtx * row0[xidx] + tx * row0[xidx + 1]
    z1 = omtx * row1[xidx] + tx * row1[xidx + 1]
    return (1. - ty) * z0 + ty * z1


class MeshLookupTest(unittest.TestCase):
    def test_the_mesh_gives_the_same_height_everywhere(self) -> None:
        z = mesh()
        edges = [15., 15. + 15. * 24, 15. + 15. * 23, 15. + 15. * 23 + 1e-12, 15. - 1e-12]
        values = edges + [-1e300, -500., -0., 0., 7.5, 200.3, 374.999999, 375., 375.0000001, 1e300,
                          float("inf"), float("-inf"), float("nan")]
        rng = random.Random(1)
        values += [rng.uniform(-50., 450.) for _ in range(300)]
        for offsets in ([0., 0.], [-3.25, 7.5], [float("nan"), 0.]):
            z.mesh_offsets = offsets
            for x, y in itertools.product(values[:18], values[:18]):
                self.assertTrue(same(outcome(lambda: z.calc_z(x, y)), outcome(lambda: calc_z_before(z, x, y))), (x, y))
            for x, y in zip(values, reversed(values)):
                self.assertTrue(same(outcome(lambda: z.calc_z(x, y)), outcome(lambda: calc_z_before(z, x, y))), (x, y))


class Toolhead:
    def __init__(self):
        self.moves = []

    def move(self, pos, speed):
        self.moves.append((list(pos), speed))


def mesh_bed():
    """A BedMesh with the mesh above, fading out from 1 to 10 mm."""
    bm = object.__new__(bed_mesh.BedMesh)
    bm.toolhead = Toolhead()
    bm.z_mesh = mesh()
    bm.fade_start, bm.fade_end, bm.fade_target = 1., 10., .01
    bm.fade_dist = bm.fade_end - bm.fade_start
    bm.log_fade_complete = False
    bm.tool_offset = 0.
    bm.gcode = types.SimpleNamespace(error=gcode.CommandError)
    config = types.SimpleNamespace(getfloat=lambda name, default, **kwargs: default)
    bm.splitter = bed_mesh.MoveSplitter(config, bm.gcode)
    bm.splitter.initialize(bm.z_mesh, bm.fade_target)
    bm.last_position = [100., 100., 1.3, 0.]
    return bm


class MeshMoveTest(unittest.TestCase):
    def moves(self):
        rng = random.Random(714)
        x, y, z, e = 100., 100., 1.3, 0.
        out = [[105., 100., 1.3, .1], [105., 100., 1.3, .1], [105., 100., 1.5, .1], [105., 100., 1.5, .3],
               [105. + 5. / math.sqrt(2.), 100. + 5. / math.sqrt(2.), 1.5, .4], [110.0000001, 100., 1.5, .5]]
        x, y, z, e = out[-1]
        for i in range(4000):
            length = rng.choice([0., 1e-12, rng.uniform(0., .6), rng.uniform(0., 5.), 5., rng.uniform(5., 40.)])
            angle = rng.uniform(0., 2. * math.pi)
            x = min(390., max(-20., x + length * math.cos(angle)))
            y = min(390., max(-20., y + length * math.sin(angle)))
            if i % 50 == 0:
                z += .075
            e += rng.choice([0., .01, -.8])
            out.append([x, y, z, e])
        return out

    def test_short_moves_reach_the_toolhead_as_the_splitter_sent_them(self) -> None:
        new, old = mesh_bed(), mesh_bed()
        short = 0
        for pos in self.moves():
            factor = old.get_z_factor(pos[2])
            if factor and math.dist(pos[:3], old.last_position[:3]) <= 5.:
                short += 1
            new.move(list(pos), 450.)
            # As BedMesh.move was, every meshed move through build_move() and split()
            if not factor:
                old.toolhead.move([pos[0], pos[1], pos[2] + old.fade_target, pos[3]], 450.)
            else:
                old.splitter.build_move(old.last_position, pos, factor)
                while not old.splitter.traverse_complete:
                    old.toolhead.move(old.splitter.split(), 450.)
            old.last_position[:] = pos
        self.assertGreater(short, 2500)
        self.assertEqual(len(new.toolhead.moves), len(old.toolhead.moves))
        for a, b in zip(new.toolhead.moves, old.toolhead.moves):
            self.assertTrue(same(a[0], b[0]), (a, b))
        self.assertTrue(same(new.last_position, old.last_position))


def parse(dispatcher, line):
    seen = []
    dispatcher.gcode_handlers = collections_default(seen)
    dispatcher._process_commands([line], need_ack=False)
    return seen[0]


def collections_default(seen):
    class Handlers(dict):
        def get(self, cmd, default=None):
            return lambda gcmd: seen.append((gcmd.get_command(), list(gcmd.get_command_parameters().items()),
                                             gcmd.get_commandline()))
    return Handlers()


def dispatcher(fast):
    printer = types.SimpleNamespace(
        get_start_args=lambda: {}, register_event_handler=lambda *args: None,
        get_reactor=lambda: types.SimpleNamespace(mutex=lambda: None))
    d = gcode.GCodeDispatch(printer)
    d.is_printer_ready = True
    if not fast:
        d.xye_move_r = lambda line: None
    return d


class XyeParseTest(unittest.TestCase):
    NUMBERS = ["1", "-1", "1.", "-1.", ".5", "-.5", "0", "-0", "123.456", "-0.00001", "", "-", ".", "-.", "007",
               "1.2.3", "1e3", "+1", "1,5"]

    def lines(self):
        out = []
        for x, y, e in itertools.product(self.NUMBERS[:15], repeat=3):
            out.append(f"G1 X{x} Y{y} E{e}")
        for x, e in itertools.product(self.NUMBERS, repeat=2):
            out += [f"G1 X{x} Y1 E{e}", f"G0 X{x} Y1 E{e}", f"g1 X{x} Y1 E{e}", f"G1 X{x}  Y1 E{e}",
                    f"G1 X{x} Y1 E{e} ", f" G1 X{x} Y1 E{e}", f"G1 X{x} Y1 E{e} F300", f"G1 Y{x} X1 E{e}",
                    f"G1 X{x} Y1 E{e};c", f"G1 X{x} Y1 E{e} ;c", f"G1 X{x} Y1", f"G1 X{x} Y1 Z{e}", f"G1 E{e}",
                    f"G1 X{x} Y1 E{e} E2", f"G1 X{x}\tY1 E{e}", f"N5 G1 X{x} Y1 E{e}*12", f"G10 X{x} Y1 E{e}",
                    f"G1 X{x} Y1 e{e}", f"G1 X{x} Y1 E{e} X3"]
        return out

    def test_g1_xye_lines_parse_as_before(self) -> None:
        fast, slow = dispatcher(True), dispatcher(False)
        lines = self.lines()
        matched = sum(fast.xye_move_r(line.strip()) is not None for line in lines)
        self.assertGreater(matched, 3000)
        for line in lines:
            self.assertEqual(parse(fast, line), parse(slow, line), line)


class Move:
    def __init__(self, start, end):
        self.end_pos = tuple(end)
        self.axes_d = [e - s for s, e in zip(start, end)]
        self.move_d = math.sqrt(sum(d * d for d in self.axes_d[:3]))
        self.limits = []

    def limit_speed(self, speed, accel):
        self.limits.append((speed, accel))

    def move_error(self, msg="Move out of range"):
        return gcode.CommandError(msg)


def check_move_before(self, move):
    """CoreXYKinematics.check_move as before, with the second _check_endstops() for every move with Z."""
    limits = self.limits
    xpos, ypos = move.end_pos[:2]
    if (xpos < limits[0][0] or xpos > limits[0][1]
            or ypos < limits[1][0] or ypos > limits[1][1]):
        self._check_endstops(move)
    if not move.axes_d[2]:
        return
    self._check_endstops(move)
    z_ratio = move.move_d / abs(move.axes_d[2])
    move.limit_speed(self.max_z_velocity * z_ratio, self.max_z_accel * z_ratio)


class CoreXYCheckTest(unittest.TestCase):
    def kin(self, limits):
        k = object.__new__(corexy.CoreXYKinematics)
        k.limits = limits
        k.max_z_velocity, k.max_z_accel = 20., 500.
        return k

    def test_moves_are_refused_and_slowed_as_before(self) -> None:
        homed = [(-5., 395.), (-5., 395.), (0., 390.)]
        unhomed = [(1., -1.)] * 3
        z_unhomed = homed[:2] + [(1., -1.)]
        xy = [-10., -5., 0., 200., 395., 395.0001, float("nan")]
        zs = [-1., 0., 1.3, 390., 391., float("nan")]
        starts = [(200., 200., 1.3, 0.), (400., 200., 1.3, 0.), (200., -10., 1.3, 0.), (200., 200., 400., 0.)]
        checked = 0
        for limits in (homed, unhomed, z_unhomed):
            for start, x, y, z in itertools.product(starts, xy, xy, zs):
                end = (x, y, z, 1.)
                new, old = Move(start, end), Move(start, end)
                kin = self.kin(limits)
                a = outcome(lambda: kin.check_move(new))
                b = outcome(lambda: check_move_before(kin, old))
                self.assertEqual(a[0], b[0], (limits, start, end))
                if a[0] == "error":
                    self.assertEqual(a[1:], b[1:], (limits, start, end))
                self.assertTrue(same(new.limits, old.limits), (limits, start, end))
                checked += 1
        self.assertGreater(checked, 3000)


class MoveSlotsTest(unittest.TestCase):
    def test_planned_moves_keep_every_attribute_in_a_slot(self) -> None:
        th = types.SimpleNamespace(max_accel=10000., junction_deviation=.01, max_velocity=565.,
                                   mcr_pseudo_accel=5000., extra_axes=[])
        prev = toolhead.Move(th, [0., 0., 0., 0.], [1., 0., 0., .1], 450.)
        move = toolhead.Move(th, [1., 0., 0., .1], [1.3, .3, 0., .2], 450.)
        extrude = toolhead.Move(th, [1.3, .3, 0., .2], [1.3, .3, 0., -.6], 30.)
        move.calc_junction(prev)
        for m in (prev, move, extrude):
            m.set_junction(0., m.max_cruise_v2, 0.)
            self.assertEqual(vars(m), {})
        move.vo_note = 1
        self.assertEqual(move.vo_note, 1)


if __name__ == "__main__":
    unittest.main()
