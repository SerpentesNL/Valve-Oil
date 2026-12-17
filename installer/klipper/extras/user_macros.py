# The operator's own macros, which Valve Oil UI writes to
# vo-user-macros.cfg beside printer.cfg, loaded without a Klipper restart.
#
# A [gcode_macro] in printer.cfg that doesn't load stops Klipper from
# starting. These load once every config command exists (klippy:connect) and
# again on VO_USER_MACROS_RELOAD, and a section that can't load is reported
# and left out while the rest load. A missing file means no macros.
#
# The file is Klipper config. Each section is [gcode_macro NAME] with gcode:,
# and optionally description: and variable_<name>: options, read and run as
# Klipper's own gcode_macro reads and runs them: the same comments, template,
# params and rawparams, variables, SET_GCODE_VARIABLE, recursion check, and
# printer["gcode_macro NAME"]. A section of another kind, rename_existing, an
# unknown option, a name that is already a command, a template that doesn't
# compile, and a variable that isn't a literal each leave that section out. A
# name given twice leaves out every section with it, since either could be
# the one the operator meant.
#
# A reload builds every macro before it changes anything, then swaps them in.
# A macro whose section didn't change keeps its object, so it keeps the
# values SET_GCODE_VARIABLE gave it, and its recursion check when the reload
# runs inside it.
#
# A module or macro that registers a command after these loaded, such as a
# rename_existing at klippy:connect or a module at klippy:ready, takes the
# name, and the operator's macro is dropped with an error. Klipper would
# otherwise stop starting on the clash.
#
# vo_print_guard refuses the operator's own call of one of these while a print
# runs or is paused (is_user_macro).

import ast
import configparser
import json
import logging
import os
import re

DEFAULT_FILE = "vo-user-macros.cfg"
SECTION_TYPE = "gcode_macro"
VARIABLE_PREFIX = "variable_"
OPTIONS = ("gcode", "description")
DEFAULT_DESCRIPTION = "G-Code macro"
NAME = re.compile(r"[A-Za-z0-9_]+$")
# Klipper's own split of a line into its command and parameters (gcode.py).
ARGS = re.compile('([A-Z_]+|[A-Z*])')
SET_VARIABLE = "SET_GCODE_VARIABLE"
SET_VARIABLE_HELP = "Set the value of a G-Code macro variable"


class LoadError(Exception):
    pass


class _Section:
    """The part of Klipper's ConfigWrapper gcode_macro's load_template reads."""

    def __init__(self, name, options):
        self.name = name
        self.options = options

    def get_name(self):
        return self.name

    def get(self, option, default=None):
        return self.options.get(option, default)


class UserMacro:
    """One of the operator's macros, as Klipper's GCodeMacro runs it."""

    def __init__(self, gcode, section, name, template, description,
                 variables, definition):
        self.gcode = gcode
        self.section = section
        self.name = name
        self.alias = name.upper()
        self.template = template
        self.description = description
        self.cmd_desc = description or DEFAULT_DESCRIPTION
        self.variables = variables
        self.definition = definition
        self.in_script = False

    def get_status(self, eventtime=None):
        return self.variables

    def cmd_SET_GCODE_VARIABLE(self, gcmd):
        variable = gcmd.get('VARIABLE')
        value = gcmd.get('VALUE')
        if variable not in self.variables:
            raise gcmd.error("Unknown gcode_macro variable '%s'" % (variable,))
        try:
            literal = ast.literal_eval(value)
            json.dumps(literal, separators=(',', ':'))
        except (SyntaxError, TypeError, ValueError) as e:
            raise gcmd.error("Unable to parse '%s' as a literal: %s in '%s'" %
                             (value, e, gcmd.get_commandline()))
        variables = dict(self.variables)
        variables[variable] = literal
        self.variables = variables

    def cmd(self, gcmd):
        if self.in_script:
            raise gcmd.error("Macro %s called recursively" % (self.alias,))
        kwparams = dict(self.variables)
        kwparams.update(self.template.create_template_context())
        kwparams['params'] = gcmd.get_command_parameters()
        raw = getattr(gcmd, "get_raw_command_parameters", None)
        kwparams['rawparams'] = raw() if raw is not None else ""
        self.in_script = True
        try:
            self.template.run_gcode_from_command(kwparams)
        finally:
            self.in_script = False


def _message(error):
    return " ".join(line.strip() for line in str(error).strip().split("\n")
                    if line.strip())


def _command_key(alias):
    """The command Klipper looks a line naming `alias` up by."""
    parts = ARGS.split(alias)
    if len(parts) < 3:
        return parts[0].strip()
    return (parts[0] + parts[1] + parts[2]).strip()


def split_sections(text):
    """[(header, first line number, section text)] for each section, as
    Klipper strips comments (from '#' to the end of each line), and the line
    number of any text before the first section, or None."""
    sections, stray = [], None
    current = None
    for number, line in enumerate(text.replace("\r\n", "\n").split("\n"), 1):
        position = line.find("#")
        if position >= 0:
            line = line[:position]
        match = configparser.RawConfigParser.SECTCRE.match(line)
        if match:
            current = [match.group("header"), number, [line]]
            sections.append(current)
        elif current is not None:
            current[2].append(line)
        elif line.strip() and not line.strip().startswith(";") \
                and stray is None:
            stray = number
    return [(h, n, "\n".join(lines)) for h, n, lines in sections], stray


def parse_section(header, text):
    """{option: value} of one section, read as Klipper reads its config."""
    fileconfig = configparser.RawConfigParser(
        strict=False, inline_comment_prefixes=(';', '#'))
    try:
        fileconfig.read_string(text)
    except configparser.Error as e:
        raise LoadError(_message(e))
    if fileconfig.sections() != [header]:
        raise LoadError("Holds more than one section header")
    return dict(fileconfig.items(header))


class UserMacros:
    def __init__(self, config):
        self.printer = config.get_printer()
        self.gcode = self.printer.lookup_object("gcode")
        self.gcode_macro = self.printer.load_object(config, "gcode_macro")
        config_dir = os.path.dirname(os.path.abspath(
            self.printer.get_start_args()["config_file"]))
        path = os.path.expanduser(config.get("path", DEFAULT_FILE))
        self.path = os.path.join(config_dir, path)
        self.macros = {}  # alias: UserMacro, in the file's order
        self.generation = 0
        self.status = {"generation": 0, "macros": [], "errors": []}
        self._register_command = self.gcode.register_command
        self.gcode.register_command = self._yielding_register_command
        self.gcode.register_command(
            "VO_USER_MACROS_RELOAD", self.cmd_VO_USER_MACROS_RELOAD,
            desc=self.cmd_VO_USER_MACROS_RELOAD_help)
        self.printer.register_event_handler("klippy:connect", self._connect)

    def _connect(self):
        loaded, errors = self.load()
        if errors:
            logging.info("vo_user_macros: %d loaded; %s", loaded, "; ".join(
                "%s: %s" % (e["name"], e["message"]) for e in errors))

    # Klipper's own commands win over the operator's macros
    def _yielding_register_command(self, cmd, func, *args, **kwargs):
        macro = self.macros.get(cmd)
        if func is not None and macro is not None \
                and self.gcode.ready_gcode_handlers.get(cmd) is not None:
            logging.info("vo_user_macros: %s registered by Klipper or a "
                         "module; the operator's macro is dropped", cmd)
            self._unregister(macro)
            macros = dict(self.macros)
            del macros[cmd]
            self.macros = macros
            self.generation += 1
            self._publish(list(self.status["errors"]) + [{
                "name": macro.name,
                "message": "%s is already a printer command" % (cmd,)}])
        return self._register_command(cmd, func, *args, **kwargs)

    def is_user_macro(self, command):
        return command in self.macros

    def get_status(self, eventtime=None):
        return self.status

    cmd_VO_USER_MACROS_RELOAD_help = "Load the macros in vo-user-macros.cfg"

    def cmd_VO_USER_MACROS_RELOAD(self, gcmd):
        loaded, errors = self.load()
        lines = ["Loaded %d user macro%s." % (loaded, "" if loaded == 1 else "s")]
        lines += ["%s: %s" % (e["name"], e["message"]) for e in errors]
        gcmd.respond_info("\n".join(lines))

    # Loading
    def load(self):
        """Reads the file and swaps its macros in; (loaded, errors)."""
        built, errors = self._build()
        old = self.macros
        kept = {alias: macro for alias, macro in built.items()
                if old.get(alias) is macro}
        for alias, macro in old.items():
            if kept.get(alias) is not macro:
                self._unregister(macro)
        macros = {}
        for alias, macro in built.items():
            if alias in kept:
                macros[alias] = macro
                continue
            try:
                self._register(macro)
            except Exception as e:
                logging.exception("vo_user_macros: %s not registered", alias)
                errors.append({"name": macro.name, "message": _message(e)})
                continue
            macros[alias] = macro
        self.macros = macros
        self.generation += 1
        self._publish(errors)
        return len(macros), errors

    def _publish(self, errors):
        self.status = {
            "generation": self.generation,
            "macros": [{"name": m.name, "description": m.description}
                       for m in self.macros.values()],
            "errors": [dict(e) for e in errors],
        }

    def _build(self):
        """({alias: UserMacro} in the file's order, errors), changing
        nothing."""
        try:
            with open(self.path, "r", encoding="utf-8") as f:
                text = f.read()
        except FileNotFoundError:
            return {}, []
        except (OSError, UnicodeDecodeError) as e:
            logging.info("vo_user_macros: can't read %s: %s", self.path, e)
            return {}, [{"name": os.path.basename(self.path),
                         "message": "Can't read the file (%s)" % (_message(e),)}]
        errors = []
        sections, stray = split_sections(text)
        if stray is not None:
            errors.append({"name": os.path.basename(self.path),
                           "message": "Line %d is outside any section" % (stray,)})
        counts = {}
        for header, number, body in sections:
            parts = header.split()
            if len(parts) == 2 and parts[0] == SECTION_TYPE:
                alias = parts[1].upper()
                counts[alias] = counts.get(alias, 0) + 1
        built, reported = {}, set()
        for header, number, body in sections:
            parts = header.split()
            macro = len(parts) == 2 and parts[0] == SECTION_TYPE
            name = parts[1] if macro else header.strip()
            alias = name.upper()
            if macro and counts[alias] > 1:
                if alias not in reported:
                    reported.add(alias)
                    errors.append({"name": name, "message":
                                   "%s is defined more than once" % (alias,)})
                continue
            try:
                built[alias] = self._build_macro(header, body)
            except LoadError as e:
                errors.append({"name": name, "message": str(e)})
        return built, errors

    def _build_macro(self, header, body):
        parts = header.split()
        if not parts or parts[0] != SECTION_TYPE:
            raise LoadError("Only [gcode_macro NAME] sections can be added here")
        if len(parts) != 2:
            raise LoadError("A macro's name is one word")
        name = parts[1]
        alias = name.upper()
        if not NAME.match(name):
            raise LoadError("A macro's name has only letters, digits, and "
                            "underscores")
        if not self.gcode.is_traditional_gcode(alias) and (
                alias[0].isdigit() or alias[1:2].isdigit()):
            raise LoadError("A macro's name can't have a digit as its first "
                            "or second character")
        key = _command_key(alias)
        if key != alias:
            raise LoadError("Klipper reads %s as %s, so it can't be called. "
                            "Put digits only at the end of the name"
                            % (alias, key))
        options = parse_section(header, body)
        for option in options:
            if option == "rename_existing":
                raise LoadError("rename_existing isn't allowed here. A macro "
                                "added here can't replace a printer command")
            if option not in OPTIONS and not option.startswith(VARIABLE_PREFIX):
                raise LoadError("Unknown option '%s'" % (option,))
        if "gcode" not in options:
            raise LoadError("Option 'gcode' must be specified")
        ours = self.macros.get(alias)
        if alias in self.gcode.ready_gcode_handlers and ours is None:
            raise LoadError("%s is already a printer command" % (alias,))
        object_name = "%s %s" % (SECTION_TYPE, name)
        existing = self.printer.lookup_object(object_name, None)
        if existing is not None and (ours is None or existing is not ours):
            raise LoadError("%s is already a printer command" % (alias,))
        variables = {}
        for option in sorted(options):
            if not option.startswith(VARIABLE_PREFIX):
                continue
            try:
                literal = ast.literal_eval(options[option])
                json.dumps(literal, separators=(',', ':'))
            except (SyntaxError, TypeError, ValueError) as e:
                raise LoadError("Option '%s' isn't a valid literal (%s)"
                                % (option, _message(e)))
            variables[option[len(VARIABLE_PREFIX):]] = literal
        description = options.get("description", "")
        definition = (header, tuple(sorted(options.items())))
        if ours is not None and ours.definition == definition:
            return ours
        try:
            template = self.gcode_macro.load_template(
                _Section(header, options), "gcode")
        except Exception as e:
            raise LoadError(_message(e))
        return UserMacro(self.gcode, object_name, name, template, description,
                         variables, definition)

    def _register(self, macro):
        """Registers the macro's object, SET_GCODE_VARIABLE value, and command,
        or none of them."""
        done = []
        try:
            self.printer.add_object(macro.section, macro)
            done.append(self._remove_object)
            self.gcode.register_mux_command(
                "SET_GCODE_VARIABLE", "MACRO", macro.name,
                macro.cmd_SET_GCODE_VARIABLE, desc=SET_VARIABLE_HELP)
            done.append(self._remove_mux)
            self._register_command(macro.alias, macro.cmd, desc=macro.cmd_desc)
        except Exception:
            for undo in reversed(done):
                undo(macro)
            raise

    def _unregister(self, macro):
        if self.gcode.ready_gcode_handlers.get(macro.alias) is not None:
            self._register_command(macro.alias, None)
            getattr(self.gcode, "gcode_help", {}).pop(macro.alias, None)
        self._remove_mux(macro)
        self._remove_object(macro)

    def _remove_object(self, macro):
        objects = getattr(self.printer, "objects", None)
        if isinstance(objects, dict) and objects.get(macro.section) is macro:
            del objects[macro.section]

    def _remove_mux(self, macro):
        entry = getattr(self.gcode, "mux_commands", {}).get(SET_VARIABLE)
        if not isinstance(entry, tuple) or len(entry) != 2:
            return
        values = entry[1]
        if isinstance(values, dict) and \
                values.get(macro.name) == macro.cmd_SET_GCODE_VARIABLE:
            del values[macro.name]


def load_config(config):
    return UserMacros(config)
