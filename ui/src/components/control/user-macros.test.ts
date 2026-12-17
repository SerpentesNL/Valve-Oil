import { describe, expect, it } from 'vitest'
import { lubeExample, macroNameProblem, movesBeforeHome, parseMacros, pastedMacro, replaceMacro, serializeMacro, stepsGcode, type Limits, type UserMacro } from './user-macros'

const TEXT = { message: 'Spreading grease on the rails and screws', description: 'Runs every axis end to end' }
const LIMITS: Limits = { X: { min: 0, max: 390 }, Y: { min: 0, max: 390 }, Z: { min: 0, max: 340 } }

// A macro as operators share them: variables, params, Jinja, and comments inside the G-code.
const SHARED = `[gcode_macro LUBE]
description: Relube the rails # after maintenance
variable_passes: 5
gcode:
  {% set speed = params.SPEED|default(6000)|int %}
  # home first
  G28

  {% for i in range(passes) %}
    G1 X10 F{speed}
    G1 X380 F{speed}
  {% endfor %}
`

describe('parseMacros', () => {
  it('reads a pasted macro the way Klipper does, keeping its comments and indentation', () => {
    const [m] = parseMacros(SHARED)
    expect(m.name).toBe('LUBE')
    expect(m.description).toBe('Relube the rails')
    expect(m.variables).toEqual([['passes', '5']])
    expect(m.gcode).toBe('{% set speed = params.SPEED|default(6000)|int %}\n# home first\nG28\n\n{% for i in range(passes) %}\n  G1 X10 F{speed}\n  G1 X380 F{speed}\n{% endfor %}')
  })

  it('skips sections that are not one gcode_macro', () => {
    const text = '[printer]\nkinematics: corexy\n[gcode_macro A]\ngcode:\n  G28\n[delayed_gcode B]\ngcode:\n  M84\n'
    expect(parseMacros(text).map((m) => m.name)).toEqual(['A'])
  })
})

describe('serializeMacro', () => {
  it('round-trips through the parser', () => {
    const [m] = parseMacros(SHARED)
    const [again] = parseMacros(serializeMacro(m))
    expect({ ...again, from: 0, to: 0 }).toEqual({ ...m, from: 0, to: 0 })
  })

  it('keeps the steps only while the G-code is still theirs', () => {
    const lube = lubeExample(LIMITS, TEXT)
    expect(parseMacros(serializeMacro(lube))[0].steps).toEqual(lube.steps)
    expect(parseMacros(serializeMacro({ ...lube, gcode: lube.gcode + '\nM84' }))[0].steps).toBeNull()
  })
})

describe('replaceMacro', () => {
  const a: UserMacro = { name: 'A', description: '', gcode: 'G28', variables: [], steps: null }
  const b: UserMacro = { name: 'B', description: '', gcode: 'M84', variables: [], steps: null }

  it('starts a new file with a header and adds macros after what is there', () => {
    const one = replaceMacro('', null, a)
    expect(one.startsWith('# Macros added in Valve Oil UI')).toBe(true)
    const two = replaceMacro(one, null, b)
    expect(parseMacros(two).map((m) => m.name)).toEqual(['A', 'B'])
  })

  it('replaces or removes only the named macro, leaving hand edits elsewhere alone', () => {
    const text = '# mine\n[gcode_macro A]\ngcode:\n  G28\n\n# keep this\n[gcode_macro B]\ngcode:\n  M84\n'
    const renamed = replaceMacro(text, 'a', { ...a, name: 'A2', gcode: 'G28 X' })
    expect(renamed).toBe('# mine\n[gcode_macro A2]\ngcode:\n  G28 X\n\n# keep this\n[gcode_macro B]\ngcode:\n  M84\n')
    expect(replaceMacro(text, 'B', null)).toBe('# mine\n[gcode_macro A]\ngcode:\n  G28\n\n# keep this\n')
  })
})

describe('pastedMacro', () => {
  it('takes the first macro of a paste and counts the rest', () => {
    const r = pastedMacro(SHARED + '\n[gcode_macro OTHER]\ngcode:\n  M84\n')
    expect(r?.macro.name).toBe('LUBE')
    expect(r?.others).toBe(1)
    expect(pastedMacro('G28\nG1 X10')).toBeNull()
  })
})

describe('stepsGcode', () => {
  it('writes the relube example as readable G-code', () => {
    expect(lubeExample(LIMITS, TEXT).gcode).toBe(
      [
        '{% set relative = not printer.gcode_move.absolute_coordinates %}',
        'G90',
        'G28',
        '{action_respond_info("Spreading grease on the rails and screws")}',
        '{% for pass in range(5) %}',
        '  G1 X10 F6000',
        '  G1 X380 F6000',
        '{% endfor %}',
        '{% for pass in range(5) %}',
        '  G1 Y10 F6000',
        '  G1 Y380 F6000',
        '{% endfor %}',
        '{% for pass in range(3) %}',
        '  G1 Z10 F600',
        '  G1 Z330 F600',
        '{% endfor %}',
        'G1 X195 Y195 F6000',
        '{% if relative %}G91{% endif %}',
      ].join('\n'),
    )
  })

  it('writes each step kind', () => {
    expect(
      stepsGcode([
        { kind: 'heat', heater: 'extruder', target: 200, wait: true },
        { kind: 'heat', heater: 'heater_bed', target: 60, wait: false },
        { kind: 'heat', heater: 'chamber', target: 45, wait: true },
        { kind: 'heat', heater: 'extruder', target: 0, wait: true },
        { kind: 'fan', percent: 50 },
        { kind: 'fan', percent: 0 },
        { kind: 'wait', seconds: 1.5 },
        { kind: 'message', text: 'Say "hi" {x}' },
        { kind: 'macro', name: 'clean_nozzle', params: 'TIMES=2' },
        { kind: 'gcode', text: 'M400\n\nM117 done' },
        { kind: 'motors_off' },
        { kind: 'home', axes: 'xy' },
      ]),
    ).toBe(
      [
        'M109 S200',
        'M140 S60',
        'SET_HEATER_TEMPERATURE HEATER=chamber TARGET=45',
        'TEMPERATURE_WAIT SENSOR="heater_generic chamber" MINIMUM=45',
        'M104 S0',
        'M106 S128',
        'M107',
        'G4 P1500',
        '{action_respond_info("Say \\"hi\\" {x}")}',
        'CLEAN_NOZZLE TIMES=2',
        'M400',
        'M117 done',
        'M84',
        'G28 X Y',
      ].join('\n'),
    )
  })

  it('repeats nested steps in one loop, and a single pass needs none', () => {
    expect(stepsGcode([{ kind: 'repeat', times: 2, steps: [{ kind: 'sweep', axis: 'Y', from: 0, to: 5, times: 1, speed: 50 }] }])).toBe(
      '{% set relative = not printer.gcode_move.absolute_coordinates %}\nG90\n{% for pass in range(2) %}\n  G1 Y0 F3000\n  G1 Y5 F3000\n{% endfor %}\n{% if relative %}G91{% endif %}',
    )
  })
})

describe('movesBeforeHome', () => {
  it('flags a move that comes before any home', () => {
    expect(movesBeforeHome([{ kind: 'move', x: 1, y: null, z: null, speed: 10 }])).toBe(true)
    expect(movesBeforeHome([{ kind: 'home', axes: 'all' }, { kind: 'move', x: 1, y: null, z: null, speed: 10 }])).toBe(false)
    expect(movesBeforeHome([{ kind: 'wait', seconds: 1 }])).toBe(false)
  })
})

describe('macroNameProblem', () => {
  it("refuses the names vo_user_macros can't register or Klipper can't call", () => {
    expect(['LUBE_RAILS', 'LUBE2', 'M601', 'G28', 'lube']).toEqual(['LUBE_RAILS', 'LUBE2', 'M601', 'G28', 'lube'].filter((n) => macroNameProblem(n) == null))
    expect(macroNameProblem('MY MACRO')).toBe('characters')
    expect(macroNameProblem('1ABC')).toBe('digit_start')
    expect(macroNameProblem('A1B')).toBe('digit_start')
    expect(macroNameProblem('LUBE1RAILS')).toBe('digit_middle')
    expect(macroNameProblem('A_1_B')).toBe('digit_middle')
  })
})

describe('pastedMacro options', () => {
  it('names the options a macro here leaves out', () => {
    expect(pastedMacro('[gcode_macro G28]\nrename_existing: G28.1\ngcode:\n  G28.1')?.ignored).toEqual(['rename_existing'])
  })
})
