// The operator's own macros: the file Valve Oil's vo_user_macros module loads them from, the steps the editor builds
// them with, and the G-code each step writes. Klipper config syntax throughout, so a macro pasted from anywhere reads
// the same here as in printer.cfg.

import { gcodeNumber } from './gcode'

/** Where vo_user_macros reads the macros, in Moonraker's config root. */
export const USER_MACROS_FILE = 'vo-user-macros.cfg'
/** The editor's steps, kept in the section as a comment Klipper ignores. */
const STEPS_PREFIX = '# vo-steps:'
const FILE_HEADER = '# Macros added in Valve Oil UI. Valve Oil loads them without restarting Klipper.\n# Edit them in Valve Oil UI under Control, Macros, or here in Klipper config syntax.\n'

export type UserMacrosStatus = {
  generation: number
  macros: { name: string; description?: string }[]
  errors: { name: string; message: string }[]
}

export type Axis = 'X' | 'Y' | 'Z'
export type Heater = 'extruder' | 'heater_bed' | 'chamber'
export type Step =
  | { kind: 'home'; axes: 'all' | 'xy' | 'z' }
  | { kind: 'move'; x: number | null; y: number | null; z: number | null; speed: number }
  | { kind: 'sweep'; axis: Axis; from: number; to: number; times: number; speed: number }
  | { kind: 'repeat'; times: number; steps: Step[] }
  | { kind: 'wait'; seconds: number }
  | { kind: 'heat'; heater: Heater; target: number; wait: boolean }
  | { kind: 'fan'; percent: number }
  | { kind: 'message'; text: string }
  | { kind: 'macro'; name: string; params: string }
  | { kind: 'gcode'; text: string }
  | { kind: 'motors_off' }
export type StepKind = Step['kind']

/** A macro as the editor holds it. `steps` is null for a macro written as G-code. */
export type UserMacro = {
  name: string
  description: string
  gcode: string
  variables: [string, string][]
  steps: Step[] | null
}

/** One gcode_macro section of the file, the lines it takes (`to` exclusive), and what it says. */
export type FileMacro = UserMacro & { from: number; to: number; ignored: string[] }

const HEADER = /^\[([^\]]*)\]\s*(?:[#;].*)?$/
const OPTION = /^([^\s:=#;][^:=]*?)\s*[:=]\s?(.*)$/

/** The value with an inline comment (a # or ; after whitespace) taken off, as Klipper reads a one-line option. */
function stripInline(value: string) {
  const m = /\s[#;]/.exec(value)
  return (m ? value.slice(0, m.index) : value).trim()
}

/** The lines with their shared indent taken off and blank lines at either end dropped. */
function dedent(lines: string[]) {
  while (lines.length && !lines[0].trim()) lines.shift()
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length))
  return lines.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join('\n')
}

/**
 * Every [gcode_macro] section in the text, in order, with the line range each takes (header to the line before the
 * next header). Comment lines inside a gcode value stay in the G-code, so an edit keeps them.
 */
export function parseMacros(text: string): FileMacro[] {
  const lines = text.split(/\r\n?|\n/)
  const out: FileMacro[] = []
  let current: { macro: FileMacro; option: string | null; values: Map<string, string[]> } | null = null
  const finish = (to: number) => {
    if (!current) return
    const { macro, values } = current
    // Blank lines and comments at the left edge before the next section belong to that one.
    while (to > macro.from + 1 && (!lines[to - 1].trim() || /^[#;]/.test(lines[to - 1]))) to--
    macro.to = to
    for (const [key, raw] of values) {
      if (key === 'gcode') macro.gcode = dedent(raw)
      else if (key === 'description') macro.description = stripInline(raw.join(' '))
      else if (key.startsWith('variable_')) macro.variables.push([key.slice(9), stripInline(dedent(raw).replace(/\n/g, ' '))])
      else macro.ignored.push(key)
    }
    out.push(macro)
    current = null
  }
  lines.forEach((line, i) => {
    const header = HEADER.exec(line)
    if (header) {
      finish(i)
      const [type, name, ...rest] = header[1].trim().split(/\s+/)
      if (type.toLowerCase() === 'gcode_macro' && name && !rest.length) {
        current = { macro: { name, description: '', gcode: '', variables: [], steps: null, from: i, to: i + 1, ignored: [] }, option: null, values: new Map() }
      }
      return
    }
    if (!current) return
    if (line.startsWith(STEPS_PREFIX)) {
      current.macro.steps = parseSteps(line.slice(STEPS_PREFIX.length))
      return
    }
    // A comment or blank line at the left edge ends no value; inside an indented value it belongs to the value.
    if (/^\s/.test(line) || !line.trim()) {
      if (current.option) current.values.get(current.option)!.push(line)
      return
    }
    if (/^[#;]/.test(line)) return
    const option = OPTION.exec(line)
    if (!option) return
    const key = option[1].trim().toLowerCase()
    current.option = key
    current.values.set(key, option[2].trim() ? [option[2]] : [])
  })
  finish(lines.length)
  return out
}

function parseSteps(json: string): Step[] | null {
  try {
    const v = JSON.parse(json)
    return Array.isArray(v?.steps) ? (v.steps as Step[]) : null
  } catch {
    return null
  }
}

/** The macro as a config section. Steps go along only while the G-code is still what they write. */
export function serializeMacro(m: UserMacro): string {
  const lines = [`[gcode_macro ${m.name}]`]
  const description = m.description.replace(/\s+/g, ' ').trim()
  if (description) lines.push(`description: ${description}`)
  if (m.steps && stepsGcode(m.steps) === m.gcode) lines.push(`${STEPS_PREFIX} ${JSON.stringify({ v: 1, steps: m.steps })}`)
  for (const [key, value] of m.variables) if (key.trim()) lines.push(`variable_${key.trim().toLowerCase()}: ${value.trim() || "''"}`)
  lines.push('gcode:')
  for (const line of m.gcode.replace(/\s+$/, '').split('\n')) lines.push(line.trim() ? `  ${line}` : '')
  return lines.join('\n')
}

/**
 * The file's text with one macro put in, replaced, or (with `next` null) taken out. Everything else in the file stays as
 * it was, so a macro another session saved meanwhile, or an edit made by hand, isn't lost.
 */
export function replaceMacro(text: string, name: string | null, next: UserMacro | null): string {
  const lines = text.split(/\r\n?|\n/)
  const found = name == null ? undefined : parseMacros(text).find((m) => m.name.toLowerCase() === name.toLowerCase())
  const section = next ? serializeMacro(next).split('\n') : []
  if (found) {
    lines.splice(found.from, found.to - found.from, ...section)
    return lines.join('\n').replace(/\s*$/, '\n')
  }
  if (!next) return text
  const body = text.trim() ? text.replace(/\s*$/, '\n\n') : FILE_HEADER + '\n'
  return body + section.join('\n') + '\n'
}

/**
 * A pasted [gcode_macro] section as a macro, with how many more came with it and the options it had that a macro here
 * can't keep (such as rename_existing), or null for plain G-code.
 */
export function pastedMacro(text: string): { macro: UserMacro; others: number; ignored: string[] } | null {
  const found = parseMacros(text)
  if (!found.length) return null
  const [first] = found
  return { macro: { name: first.name, description: first.description, gcode: first.gcode, variables: first.variables, steps: null }, others: found.length - 1, ignored: first.ignored }
}

/**
 * Why Klipper couldn't call a macro by this name, as vo_user_macros checks it, or null. A name is one word of letters,
 * digits, and underscores. Unless it's a G-code like M601, its first two characters aren't digits, and digits come only
 * at its end, since Klipper reads LUBE1RAILS as the command LUBE1 with RAILS after it.
 */
export function macroNameProblem(name: string): 'characters' | 'digit_start' | 'digit_middle' | null {
  const alias = name.toUpperCase()
  if (!/^[A-Z0-9_]+$/.test(alias)) return 'characters'
  if (/^[A-Z]\d+(\.\d+)?$/.test(alias)) return null
  if (/^\d|^.\d/.test(alias)) return 'digit_start'
  const parts = alias.split(/([A-Z_]+|[A-Z*])/)
  const key = parts.length < 3 ? parts[0] : parts[0] + parts[1] + parts[2]
  return key === alias ? null : 'digit_middle'
}

// ---- steps ----

const n = gcodeNumber
const feed = (mmPerSecond: number) => n(Math.round(mmPerSecond * 60))
const loop = (times: number, body: string[]) => (times <= 1 ? body : [`{% for pass in range(${Math.max(1, Math.round(times))}) %}`, ...body.map((l) => `  ${l}`), '{% endfor %}'])

function moves(steps: Step[]): boolean {
  return steps.some((s) => s.kind === 'move' || s.kind === 'sweep' || (s.kind === 'repeat' && moves(s.steps)))
}

/** A Jinja string literal, so a message can hold quotes and braces. */
const jinjaString = (text: string) => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

function stepLines(step: Step): string[] {
  switch (step.kind) {
    case 'home':
      return [step.axes === 'all' ? 'G28' : step.axes === 'xy' ? 'G28 X Y' : 'G28 Z']
    case 'move': {
      const words = (['x', 'y', 'z'] as const).filter((a) => step[a] != null).map((a) => `${a.toUpperCase()}${n(step[a]!)}`)
      return words.length ? [`G1 ${words.join(' ')} F${feed(step.speed)}`] : []
    }
    case 'sweep':
      return loop(step.times, [`G1 ${step.axis}${n(step.from)} F${feed(step.speed)}`, `G1 ${step.axis}${n(step.to)} F${feed(step.speed)}`])
    case 'repeat':
      return loop(step.times, step.steps.flatMap(stepLines))
    case 'wait':
      return [`G4 P${Math.round(step.seconds * 1000)}`]
    case 'heat': {
      const t = n(step.target)
      if (step.heater === 'extruder') return [`${step.wait && step.target > 0 ? 'M109' : 'M104'} S${t}`]
      if (step.heater === 'heater_bed') return [`${step.wait && step.target > 0 ? 'M190' : 'M140'} S${t}`]
      const set = `SET_HEATER_TEMPERATURE HEATER=chamber TARGET=${t}`
      return step.wait && step.target > 0 ? [set, `TEMPERATURE_WAIT SENSOR="heater_generic chamber" MINIMUM=${t}`] : [set]
    }
    case 'fan':
      return [step.percent > 0 ? `M106 S${Math.round((Math.min(100, step.percent) * 255) / 100)}` : 'M107']
    case 'message':
      return step.text.trim() ? [`{action_respond_info(${jinjaString(step.text.trim())})}`] : []
    case 'macro':
      return step.name.trim() ? [`${step.name.trim().toUpperCase()}${step.params.trim() ? ` ${step.params.trim()}` : ''}`] : []
    case 'gcode':
      return step.text.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim())
    case 'motors_off':
      return ['M84']
  }
}

/**
 * The G-code the steps write. Moves are absolute, so a macro with any switches to G90 for them, and back to G91 at
 * the end when it was called in relative mode.
 */
export function stepsGcode(steps: Step[]): string {
  const lines = steps.flatMap(stepLines)
  if (!moves(steps)) return lines.join('\n')
  return ['{% set relative = not printer.gcode_move.absolute_coordinates %}', 'G90', ...lines, '{% if relative %}G91{% endif %}'].join('\n')
}

/** Whether a step moves an axis before any step homes, at the top level: Klipper stops such a macro unhomed. */
export function movesBeforeHome(steps: Step[]): boolean {
  for (const s of steps) {
    if (s.kind === 'home') return false
    if (s.kind === 'move' || s.kind === 'sweep' || (s.kind === 'repeat' && moves(s.steps))) return true
  }
  return false
}

export type Limits = Record<Axis, { min: number; max: number }>

/** A new step of this kind, with values that suit this printer. */
export function newStep(kind: StepKind, limits: Limits): Step {
  const mid = (a: Axis) => Math.round((limits[a].min + limits[a].max) / 2)
  switch (kind) {
    case 'home':
      return { kind, axes: 'all' }
    case 'move':
      return { kind, x: mid('X'), y: mid('Y'), z: null, speed: 100 }
    case 'sweep':
      return sweep('X', limits, 5)
    case 'repeat':
      return { kind, times: 3, steps: [] }
    case 'wait':
      return { kind, seconds: 5 }
    case 'heat':
      return { kind, heater: 'extruder', target: 200, wait: true }
    case 'fan':
      return { kind, percent: 100 }
    case 'message':
      return { kind, text: '' }
    case 'macro':
      return { kind, name: '', params: '' }
    case 'gcode':
      return { kind, text: '' }
    case 'motors_off':
      return { kind }
  }
}

/** End to end along an axis, 10 mm in from each end, at a speed the axis takes. */
function sweep(axis: Axis, limits: Limits, times: number): Step {
  const { min, max } = limits[axis]
  return { kind: 'sweep', axis, from: Math.ceil(min + 10), to: Math.floor(max - 10), times, speed: axis === 'Z' ? 10 : 100 }
}

/** The relube example: every axis end to end a few times, then the toolhead back to the middle. */
export function lubeExample(limits: Limits, text: { message: string; description: string }): UserMacro {
  const steps: Step[] = [
    { kind: 'home', axes: 'all' },
    { kind: 'message', text: text.message },
    sweep('X', limits, 5),
    sweep('Y', limits, 5),
    sweep('Z', limits, 3),
    { kind: 'move', x: Math.round((limits.X.min + limits.X.max) / 2), y: Math.round((limits.Y.min + limits.Y.max) / 2), z: null, speed: 100 },
  ]
  return { name: 'LUBE_RAILS', description: text.description, gcode: stepsGcode(steps), variables: [], steps }
}

/** A step's positions that fall outside the printer's travel, by field. */
export function outOfRange(step: Step, limits: Limits): string[] {
  const outside = (a: Axis, v: number | null) => v != null && (v < limits[a].min || v > limits[a].max)
  if (step.kind === 'move') return (['x', 'y', 'z'] as const).filter((a) => outside(a.toUpperCase() as Axis, step[a]))
  if (step.kind === 'sweep') return (['from', 'to'] as const).filter((f) => outside(step.axis, step[f]))
  return []
}
