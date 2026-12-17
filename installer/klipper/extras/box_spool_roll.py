# QIDI Box spool rolling for Valve Oil.
#
# Each Box slot's motor also drives the roller under that slot's spool. QIDI's
# drying turned every slot's motor back 50 mm every 300 s so the spools turn
# in the heat, but with G-code (RUN_STEPPER, then G4 P5000 per slot) that
# would pause a print. vo_box_heat runs QIDI's drying commands as timed Box
# heat instead, so that never runs.
#
# This module turns the spools of empty slots whenever their Box heater has a
# target, including during prints: every ROLL_INTERVAL seconds each empty slot
# of a heated Box is turned DISTANCE mm, one slot at a time. A slot counts as
# empty only when QIDI's saved state for it is 0 (empty) and its inlet sensor
# sees no filament; a slot with filament anywhere is never moved.
#
# The roll never touches the toolhead's queue. The slot motor is moved on this
# module's own motion queue, starting after every step Klipper has already
# generated, so nothing the print does waits for it and nothing it does is
# reordered. Klipper's toolhead generates the slot motor's steps as it does
# for any other motor. The motor is handed back once the roll has run; if
# QIDI's Box code takes it first, the module lets go without switching it off.
# vo_box_spare_slots moves slots the same way, through SlotMover, and a slot
# it holds is never rolled.

import logging

import chelper
from . import force_move

try:
    # Klipper 0.14 and later
    from . import motion_queuing as _motion_queuing_module
except ImportError:
    _motion_queuing_module = None

ROLL_INTERVAL = 300.
# Half QIDI's 50 mm drying roll, in the same direction, at a gentler speed.
DISTANCE = -25.
SPEED = 20.
ACCEL = 50.
CHECK_TIME = 1.0
# Room ahead of the Box MCU's clock for the motor enable, which QIDI's
# stepper_enable sends 0.3 s before the time it's given, and for host delays.
MIN_LEAD = 0.8
QUEUE_MARGIN = 0.1
ENABLE_SETTLE = 0.1
STEPCOMPRESS_FLUSH_TIME = 0.050
RELEASE_MARGIN = 0.25
EMPTY_STATE = 0
SENSOR_EMPTY = 1


def slot_label(slot):
    """Name a slot the way the QIDI Box card does: slot 5 is 2B."""
    return "%d%s" % (slot // 4 + 1, "ABCD"[slot % 4])


def status(printer, name, eventtime):
    """An object's status, or {} when it has none."""
    obj = printer.lookup_object(name, None)
    if obj is None or not hasattr(obj, "get_status"):
        return {}
    result = obj.get_status(eventtime)
    return result if hasattr(result, "get") else {}


def box_busy(printer, eventtime):
    """Whether QIDI's Box code or the operator may be using the Box: a
    paused print, a QIDI Box task running or paused, or a tool change."""
    if status(printer, "print_stats", eventtime).get("state") == "paused":
        return True
    task = status(printer, "multi_color_controller", eventtime).get("task")
    if hasattr(task, "get") and (task.get("is_paused")
                                 or task.get("flow_id") not in (None, 0)
                                 or task.get("current_queue")
                                 or task.get("current_step")):
        return True
    return bool(status(printer, "box_extras", eventtime).get(
        "is_tool_change"))


def load_motion_queuing(config):
    """Klipper 0.14's motion_queuing, or None on older Klipper."""
    if _motion_queuing_module is None:
        return None
    return config.get_printer().load_object(config, "motion_queuing")


def toolhead_timing(toolhead):
    """Whether the toolhead has the timing a slot move is placed after."""
    return all(hasattr(toolhead, attr) for attr in (
        "print_time", "last_flush_time", "min_restart_time",
        "kin_flush_delay", "note_mcu_movequeue_activity"))


class SlotMover:
    """A motion queue of Valve Oil's own that borrows one Box slot motor at a
    time. Moves start after every step Klipper has already generated, so
    nothing the print does is reordered, and the motor is handed back once
    they have run. Toolhead moves queue behind nothing here, but on Klipper
    0.14 a flush of step generation waits for these moves (see append)."""

    def __init__(self, printer, motion_queuing):
        self.printer = printer
        self.motion_queuing = motion_queuing
        ffi_main, ffi_lib = chelper.get_ffi()
        # Klipper 0.14 and later queue and expire every motion queue through
        # motion_queuing; older Klipper leaves that to whoever owns the queue.
        if motion_queuing is not None:
            self.trapq = motion_queuing.allocate_trapq()
        else:
            self.trapq = ffi_main.gc(ffi_lib.trapq_alloc(),
                                     ffi_lib.trapq_free)
        self.sk = ffi_main.gc(ffi_lib.cartesian_stepper_alloc(b"x"),
                              ffi_lib.free)
        self.trapq_append = ffi_lib.trapq_append
        self.trapq_finalize_moves = ffi_lib.trapq_finalize_moves
        self.held = None

    def earliest_start(self, obj, eventtime):
        """The soonest a move of OBJ's motor may start."""
        toolhead = self.printer.lookup_object("toolhead")
        est = obj.stepper.get_mcu().estimated_print_time(eventtime)
        vendor_time = getattr(obj, "next_cmd_time", 0.)
        if not isinstance(vendor_time, (int, float)):
            vendor_time = 0.
        # No step of any motor has been generated past these times, so a move
        # that starts after them can't land among steps already sent.
        start = max(toolhead.print_time, toolhead.min_restart_time,
                    toolhead.last_flush_time + STEPCOMPRESS_FLUSH_TIME,
                    vendor_time) + QUEUE_MARGIN
        start = max(start, est + MIN_LEAD)
        if self.motion_queuing is not None:
            start = max(start, self.motion_queuing.calc_step_gen_restart(est))
        return start

    def take(self, slot, obj, start):
        """Borrow OBJ's motor, switched on at START; return when its first
        move may start."""
        stepper = obj.stepper
        enable = self.printer.lookup_object("stepper_enable").lookup_enable(
            stepper.get_name())
        was_enabled = enable.is_motor_enabled()
        old_tq = stepper.set_trapq(None)
        old_sk = stepper.set_stepper_kinematics(self.sk)
        stepper.set_trapq(self.trapq)
        stepper.set_position([0., 0., 0.])
        enable.motor_enable(start)
        start += ENABLE_SETTLE
        self.held = {"slot": slot, "obj": obj, "stepper": stepper,
                     "old_tq": old_tq, "old_sk": old_sk, "end": start,
                     "pos": 0., "enable": enable,
                     "was_enabled": was_enabled}
        return start

    def append(self, start, distance, speed, accel):
        """Queue a move of DISTANCE mm at START; return when it ends."""
        held = self.held
        axis_r, accel_t, cruise_t, cruise_v = force_move.calc_move_time(
            distance, speed, accel)
        self.trapq_append(self.trapq, start, accel_t, cruise_t, accel_t,
                          held["pos"], 0., 0., axis_r, 0., 0., 0., cruise_v,
                          accel)
        end = start + accel_t + cruise_t + accel_t
        held["pos"] += distance
        held["end"] = end
        # Keeps Klipper generating steps through the end of the move when
        # nothing else moves. Toolhead moves still queue as before, but on
        # Klipper 0.14 flush_step_generation (a tool change's extruder sync,
        # SET_PRESSURE_ADVANCE, homing) waits until near the move's end, so
        # callers keep moves short.
        if self.motion_queuing is not None:
            self.motion_queuing.note_mcu_movequeue_activity(end)
        else:
            toolhead = self.printer.lookup_object("toolhead")
            toolhead.note_mcu_movequeue_activity(
                end + toolhead.kin_flush_delay)
        return end

    def owns(self):
        held = self.held
        return held is not None \
            and held["stepper"].get_trapq() == self.trapq \
            and held["stepper"].get_stepper_kinematics() == self.sk

    def release(self, eventtime, busy=False, switch_off=False, force=False):
        """Hand the motor back once its moves have run, switching it off if
        it was off before or SWITCH_OFF; True once it's handed back. FORCE
        hands it back now, dropping the moves not yet generated, and leaves
        it switched on for whoever takes it next."""
        held = self.held
        stepper = held["stepper"]
        est = stepper.get_mcu().estimated_print_time(eventtime)
        if not force and est < held["end"] + RELEASE_MARGIN:
            return False
        owns_tq = stepper.get_trapq() == self.trapq
        owns_sk = stepper.get_stepper_kinematics() == self.sk
        if owns_sk and not owns_tq and not force:
            # QIDI's Box code took the motor on its own queue, which it drives
            # through whatever kinematics the motor has. Give its own back once
            # its moves have run.
            vendor_time = getattr(held["obj"], "next_cmd_time", 0.)
            if busy or (isinstance(vendor_time, (int, float))
                        and est < vendor_time + RELEASE_MARGIN):
                return False
            logging.info("vo_box: QIDI's Box code moved %s while Valve Oil "
                         "had its motor", slot_label(held["slot"]))
        if owns_tq:
            stepper.set_trapq(None)
        if owns_sk:
            stepper.set_stepper_kinematics(held["old_sk"])
        if owns_tq:
            stepper.set_trapq(held["old_tq"])
            if not force and (switch_off or not held["was_enabled"]):
                held["enable"].motor_disable(est + RELEASE_MARGIN)
        if self.motion_queuing is not None:
            self.motion_queuing.wipe_trapq(self.trapq)
        else:
            self.trapq_finalize_moves(self.trapq, held["end"] + 99999.9,
                                      held["end"] + 99999.9)
        self.held = None
        return True


class BoxSpoolRoll:
    def __init__(self, config):
        self.printer = config.get_printer()
        self.reactor = self.printer.get_reactor()
        self.mover = SlotMover(self.printer, load_motion_queuing(config))
        self.slots = {}
        self.toolhead = None
        self.pending = []
        self.next_roll = {}
        self.timer = None
        self.printer.register_event_handler("klippy:ready", self._ready)

    @property
    def held(self):
        return self.mover.held

    @property
    def sk(self):
        return self.mover.sk

    @property
    def trapq(self):
        return self.mover.trapq

    # ----------------------------------------------------------------- setup
    def _ready(self):
        slots = {}
        for name, obj in self.printer.lookup_objects("box_stepper"):
            slot = name.split()[-1]
            stepper = getattr(obj, "stepper", None)
            if not slot.startswith("slot") or not slot[4:].isdigit() \
                    or not hasattr(stepper, "set_stepper_kinematics"):
                continue
            slots[int(slot[4:])] = obj
        toolhead = self.printer.lookup_object("toolhead")
        if not slots or not toolhead_timing(toolhead):
            logging.info("vo_box_spool_roll: inactive: QIDI Box slots or "
                         "toolhead timing not found")
            return
        self.slots = slots
        self.toolhead = toolhead
        # vo-actor: a heated Box; rolls only empty slots, one at a time, and
        # none while box_busy() (a paused print, a QIDI Box task, a tool
        # change) or vo_box_spare_slots moves a motor.
        self.timer = self.reactor.register_timer(self._tick, self.reactor.NOW)
        logging.info("vo_box_spool_roll: active, %d slots", len(slots))

    # ----------------------------------------------------------------- state
    def _heated_boxes(self, eventtime):
        """Box numbers (0-based) whose heater has a target."""
        return set(box for box in set(slot // 4 for slot in self.slots)
                   if status(self.printer, "heater_generic heater_box%d"
                             % (box + 1), eventtime).get("target"))

    def _slot_empty(self, slot):
        variables = getattr(self.printer.lookup_object("save_variables", None),
                            "allVariables", None) or {}
        name = "slot%d" % slot
        if variables.get(name) != EMPTY_STATE \
                or name in (variables.get("slot_sync"),
                            variables.get("last_load_slot")):
            return False
        # A slot vo_box_spare_slots is moving or about to move holds filament.
        spare = self.printer.lookup_object("vo_box_spare_slots", None)
        if spare is not None and spare.holds(slot):
            return False
        return getattr(self.slots[slot], "r_endstop_state", None) \
            == SENSOR_EMPTY

    # ----------------------------------------------------------------- timer
    def _tick(self, eventtime):
        if self.printer.is_shutdown():
            return self.reactor.NEVER
        try:
            if self.mover.held is not None:
                self.mover.release(eventtime,
                                   box_busy(self.printer, eventtime))
            if self.mover.held is None:
                self._roll_next(eventtime)
        except Exception:
            logging.exception("vo_box_spool_roll: roll failed")
            self.pending = []
        return eventtime + CHECK_TIME

    def _roll_next(self, eventtime):
        heated = self._heated_boxes(eventtime)
        for box in list(self.next_roll):
            if box not in heated:
                del self.next_roll[box]
        for box in sorted(heated):
            # The first roll comes one interval after the heater comes on.
            due = self.next_roll.setdefault(box, eventtime + ROLL_INTERVAL)
            if eventtime >= due:
                self.next_roll[box] = eventtime + ROLL_INTERVAL
                self.pending.extend(
                    slot for slot in sorted(self.slots) if slot // 4 == box
                    and slot not in self.pending)
        # vo_box_spare_slots' moves and the QIDI motions it holds back come
        # first, one slot motor at a time.
        spare = self.printer.lookup_object("vo_box_spare_slots", None)
        while self.pending:
            if box_busy(self.printer, eventtime) or (
                    spare is not None and spare.motors_busy()):
                return
            slot = self.pending.pop(0)
            if slot // 4 in heated and self._slot_empty(slot):
                self._start(slot, eventtime)
                return

    # ------------------------------------------------------------------ move
    def _start(self, slot, eventtime):
        obj = self.slots[slot]
        extruder = self.printer.lookup_object("extruder", None)
        if extruder is not None and hasattr(extruder, "get_trapq") \
                and obj.stepper.get_trapq() == extruder.get_trapq():
            return
        start = self.mover.take(slot, obj,
                                self.mover.earliest_start(obj, eventtime))
        self.mover.append(start, DISTANCE, SPEED, ACCEL)
        logging.info("vo_box_spool_roll: turning %s's spool %.0f mm",
                     slot_label(slot), abs(DISTANCE))

    def get_status(self, eventtime):
        held = self.mover.held
        return {"rolling": None if held is None
                else slot_label(held["slot"])}


def load_config(config):
    return BoxSpoolRoll(config)
