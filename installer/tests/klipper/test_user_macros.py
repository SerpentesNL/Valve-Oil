"""vo_user_macros (installer/klipper/extras/user_macros.py): the operator's own macros in vo-user-macros.cfg load at
start and on VO_USER_MACROS_RELOAD, run as Klipper's gcode_macro runs them, and a section that can't load is reported
and left out without stopping Klipper or the other macros. Run against Klipper's own G-code and macro modules on an
installed printer. The print guard's refusal of them during a print is in
installer/tests/gcode_flow/test_operator_moves.py."""
from __future__ import annotations

import textwrap
import unittest

from installer.tests.gcode_flow import checks
from installer.tests.gcode_flow.printer import FIRMWARE, FlowPrinter
from installer.tests.gcode_flow.qidi import BoxSetup

PRINTERS = (*FIRMWARE, "q2")
FILE = "vo-user-macros.cfg"

LUBE_RAILS = """\
# vo-steps: [{"kind": "move", "x": 100, "y": 100}]
[gcode_macro LUBE_RAILS]
description: Run the axes back and forth after lubing the rails
variable_passes: 2
gcode:
  {% set speed = params.SPEED|default(6000)|int %}
  {% for i in range(passes) %}
  G1 X100 Y100 F{speed}   ; front left
  G1 X150 Y150 F{speed}
  {% endfor %}
  {action_respond_info("lubed %s" % rawparams)}
"""

BROKEN = """\
[gcode_macro GOOD_ONE]
gcode:
  G1 X100 Y100 F6000

[gcode_macro BAD_TEMPLATE]
gcode:
  {% if %}

[gcode_macro G28]
gcode:
  G1 X100 F6000

[gcode_macro TWICE]
gcode:
  M400

[gcode_macro twice]
gcode:
  M400

[heater_bed]
max_temp: 200

[gcode_macro RENAMER]
rename_existing: BASE_RENAMER
gcode:
  M400

[gcode_macro UNKNOWN_OPTION]
speed: 1
gcode:
  M400

[gcode_macro BAD_VARIABLE]
variable_x: not a literal
gcode:
  M400

[gcode_macro LOST_INDENT]
gcode:
G1 X10

[gcode_macro GOOD_TWO]
gcode:
  G1 X150 Y150 F6000
"""


def write(printer, text):
    (printer.config_root / FILE).write_text(textwrap.dedent(text), encoding="utf-8")


def reload(printer) -> list[str]:
    """VO_USER_MACROS_RELOAD from the operator; the lines it answered."""
    printer.responses.lines.clear()
    printer.operator("VO_USER_MACROS_RELOAD")
    return [line[3:] for entry in printer.responses.lines for line in entry.split("\n")]


def loaded(printer) -> list[str]:
    return [macro["name"] for macro in printer.status("vo_user_macros")["macros"]]


def errors(printer) -> dict[str, str]:
    return {error["name"]: error["message"] for error in printer.status("vo_user_macros")["errors"]}


class UserMacroTests(checks.FlowTestCase):
    def printer(self, printer_id="max4"):
        printer = FlowPrinter(printer_id, box=BoxSetup())
        printer.idle()
        return printer

    def test_a_pasted_macro_runs_with_its_variables_and_params_without_a_restart(self):
        """An operator pastes the macro they already use to run the axes back and forth after lubing the rails, and
        runs it at once, as Klipper would run it from printer.cfg after a restart."""
        printer = self.printer()
        write(printer, LUBE_RAILS)
        self.assertEqual(reload(printer), ["Loaded 1 user macro."])
        printer.responses.lines.clear()
        printer.operator("LUBE_RAILS SPEED=3000")
        checks.assert_no_errors(self, printer)
        self.assertEqual([tuple(move.end[:2]) for move in printer.toolhead.moves],
                         [(100., 100.), (150., 150.)] * 2)
        self.assertIn("// lubed SPEED=3000", printer.responses.lines)
        self.assertEqual(printer.status("gcode_macro LUBE_RAILS"), {"passes": 2})
        help_text = printer.status("gcode")["commands"]["LUBE_RAILS"]["help"]
        self.assertEqual(help_text, "Run the axes back and forth after lubing the rails")

    def test_macros_load_when_klipper_starts_and_a_broken_one_doesnt_stop_it(self):
        """A [gcode_macro] in printer.cfg that doesn't load stops Klipper from starting. The operator's own macros
        load at start with every broken section left out, on every printer, including one named for a command a
        Valve Oil module registers only after they load, which would otherwise make that registration fail Klipper's
        start."""
        self.expect_errors("Error loading template", "Klipper's TemplateWrapper logs the template error that "
                                                     "vo_user_macros reports and leaves out")
        for printer_id in PRINTERS:
            with self.subTest(printer=printer_id):
                built = FlowPrinter(printer_id, box=BoxSetup())
                write(built, LUBE_RAILS + "\n" + BROKEN
                      + "\n[gcode_macro _VO_CHUTE_FAN_COOLDOWN_END]\ngcode:\n  G1 X100 F6000\n")
                printer = FlowPrinter(printer_id, box=BoxSetup(), printer_data=built.root)
                self.assertFalse(printer.is_shutdown(), printer.shutdown_message)
                self.assertEqual(loaded(printer), ["LUBE_RAILS", "GOOD_ONE", "GOOD_TWO"])
                self.assertEqual(errors(printer)["_VO_CHUTE_FAN_COOLDOWN_END"],
                                 "_VO_CHUTE_FAN_COOLDOWN_END is already a printer command")
                self.assertFalse(printer.lookup_object("vo_user_macros").is_user_macro("_VO_CHUTE_FAN_COOLDOWN_END"))
                printer.idle()
                printer.operator("LUBE_RAILS")
                checks.assert_no_errors(self, printer)
                self.assertEqual(len(printer.toolhead.moves), 4)

    def test_each_broken_section_fails_alone_and_the_rest_load(self):
        """A template that doesn't compile, a name that is already a command, a name given twice, a section that
        isn't a macro, rename_existing, an unknown option, a variable that isn't a literal, and lost indentation each
        leave only their own section out, so one bad paste doesn't take the operator's other macros away, and none
        replaces a printer command."""
        printer = self.printer()
        write(printer, BROKEN)
        lines = reload(printer)
        self.assertEqual(lines[0], "Loaded 2 user macros.")
        self.assertEqual(loaded(printer), ["GOOD_ONE", "GOOD_TWO"])
        found = errors(printer)
        self.assertEqual(sorted(found), sorted(["BAD_TEMPLATE", "G28", "TWICE", "heater_bed", "RENAMER",
                                                "UNKNOWN_OPTION", "BAD_VARIABLE", "LOST_INDENT"]))
        self.assertEqual(found["G28"], "G28 is already a printer command")
        self.assertEqual(sorted(lines[1:]), sorted("%s: %s" % item for item in found.items()))
        for name in ("BAD_TEMPLATE", "TWICE", "RENAMER", "UNKNOWN_OPTION", "BAD_VARIABLE", "LOST_INDENT"):
            self.assertNotIn(name, printer.gcode.ready_gcode_handlers)
        printer.operator("G28")
        self.assertEqual(set(printer.toolhead.homed) & set("xyz"), set("xyz"))
        printer.idle()
        printer.operator("GOOD_ONE\nGOOD_TWO")
        checks.assert_no_errors(self, printer)
        self.assertEqual([tuple(move.end[:2]) for move in printer.toolhead.moves], [(100., 100.), (150., 150.)])

    def test_a_reload_picks_up_an_edit_and_drops_a_deleted_macro(self):
        """The operator edits or deletes a macro in Valve Oil UI and runs it straight after, with no restart, so the
        edit runs and the deleted one is gone, from the commands and from printer objects."""
        printer = self.printer()
        write(printer, LUBE_RAILS + "[gcode_macro PARK_FRONT]\ngcode:\n  G1 X100 Y100 F6000\n")
        reload(printer)
        write(printer, LUBE_RAILS.replace("variable_passes: 2", "variable_passes: 1"))
        self.assertEqual(reload(printer), ["Loaded 1 user macro."])
        printer.operator("LUBE_RAILS")
        self.assertEqual(len(printer.toolhead.moves), 2)
        self.assertNotIn("PARK_FRONT", printer.gcode.ready_gcode_handlers)
        self.assertIsNone(printer.lookup_object("gcode_macro PARK_FRONT", None))
        (printer.config_root / FILE).unlink()
        self.assertEqual(reload(printer), ["Loaded 0 user macros."])
        self.assertNotIn("LUBE_RAILS", printer.gcode.ready_gcode_handlers)
        self.assertEqual(printer.status("vo_user_macros")["errors"], [])

    def test_a_file_it_cant_read_leaves_no_macros(self):
        """A file Klipper can't read says so and keeps none of the earlier macros, rather than running ones the
        operator may have changed or deleted."""
        printer = self.printer()
        write(printer, LUBE_RAILS)
        reload(printer)
        (printer.config_root / FILE).unlink()
        (printer.config_root / FILE).mkdir()
        self.addCleanup((printer.config_root / FILE).rmdir)
        lines = reload(printer)
        self.assertEqual(lines[0], "Loaded 0 user macros.")
        self.assertRegex(lines[1], "^vo-user-macros.cfg: Can't read the file")
        self.assertNotIn("LUBE_RAILS", printer.gcode.ready_gcode_handlers)

    def test_set_gcode_variable_works_and_survives_a_reload_of_another_macro(self):
        """Operators' macros keep state in variables with SET_GCODE_VARIABLE, as in printer.cfg. Saving another
        macro reloads the file, which keeps a macro that didn't change as it was, its variables included, and
        re-registers one that did without a clash in SET_GCODE_VARIABLE."""
        printer = self.printer()
        counter = "[gcode_macro COUNTER]\nvariable_count: 0\ngcode:\n  M400\n"
        write(printer, counter + "[gcode_macro OTHER]\ngcode:\n  M400\n")
        reload(printer)
        printer.operator("SET_GCODE_VARIABLE MACRO=COUNTER VARIABLE=count VALUE=5")
        self.assertEqual(printer.status("gcode_macro COUNTER"), {"count": 5})
        write(printer, counter + "[gcode_macro OTHER]\ngcode:\n  M400\n  M400\n")
        reload(printer)
        self.assertEqual(printer.status("gcode_macro COUNTER"), {"count": 5})
        printer.operator("SET_GCODE_VARIABLE MACRO=COUNTER VARIABLE=count VALUE=6")
        self.assertEqual(printer.status("gcode_macro COUNTER"), {"count": 6})
        write(printer, counter.replace("variable_count: 0", "variable_count: 1"))
        reload(printer)
        self.assertEqual(printer.status("gcode_macro COUNTER"), {"count": 1})
        printer.operator("SET_GCODE_VARIABLE MACRO=COUNTER VARIABLE=count VALUE=2")
        self.assertEqual(printer.status("gcode_macro COUNTER"), {"count": 2})
        checks.assert_no_errors(self, printer)
        write(printer, "")
        reload(printer)
        with self.assertRaisesRegex(printer.command_error, "COUNTER"):
            printer.operator("SET_GCODE_VARIABLE MACRO=COUNTER VARIABLE=count VALUE=3")

    def test_the_status_lists_names_descriptions_and_errors_and_changes_only_on_a_load(self):
        """Valve Oil UI and the VO screen show what loaded and what didn't from this status, which Moonraker sends
        only when it changes, so a reload gives a new one and leaves the last one as it was."""
        printer = self.printer()
        first = printer.status("vo_user_macros")
        self.assertEqual(first, {"generation": 1, "macros": [], "errors": []})
        self.assertIs(printer.status("vo_user_macros"), first)
        write(printer, LUBE_RAILS + "[gcode_macro NO_DESCRIPTION]\ngcode:\n  M400\n[gcode_macro BAD]\ngcode:\n"
                                    "  {% if %}\n")
        reload(printer)
        second = printer.status("vo_user_macros")
        self.assertEqual(first, {"generation": 1, "macros": [], "errors": []})
        self.assertEqual(second["generation"], 2)
        self.assertEqual(second["macros"], [
            {"name": "LUBE_RAILS", "description": "Run the axes back and forth after lubing the rails"},
            {"name": "NO_DESCRIPTION", "description": ""}])
        self.assertEqual([error["name"] for error in second["errors"]], ["BAD"])
        self.assertEqual(set(second["errors"][0]), {"name", "message"})
        reload(printer)
        self.assertEqual(printer.status("vo_user_macros")["generation"], 3)
        self.assertEqual(second["generation"], 2)

    def test_a_command_registered_later_takes_the_name(self):
        """A module or macro that registers a command after the operator's macros loaded would fail on the clash,
        and at start that stops Klipper. The operator's macro gives the name up and says so."""
        printer = self.printer()
        write(printer, "[gcode_macro LATER]\ngcode:\n  M400\n")
        reload(printer)
        ran = []
        printer.gcode.register_command("LATER", ran.append, desc="A module's command")
        printer.operator("LATER")
        self.assertEqual(len(ran), 1)
        self.assertEqual(errors(printer), {"LATER": "LATER is already a printer command"})
        self.assertEqual(loaded(printer), [])
        reload(printer)
        printer.operator("LATER")
        self.assertEqual(len(ran), 2)


if __name__ == "__main__":
    unittest.main()
