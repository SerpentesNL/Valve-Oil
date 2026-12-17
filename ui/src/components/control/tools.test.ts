// The Tools menu's calibrations wait for a paused print to end, while parking and cleaning the nozzle stay offered then.
import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  vi.stubGlobal('location', new URL('http://printer.test/valve-oil/'))
  vi.stubGlobal('localStorage', undefined)
})

import { toolLocked, tools } from './Move'

const objects = ['gcode_macro CLEAN_NOZZLE', 'gcode_macro PARK_TOOLHEAD']
const list = tools({ probe: {}, z_tilt: {}, bed_screws: {}, stepper_z: { position_endstop: 0 } }, objects, false).filter((x) => x != null)
const locked = (printing: boolean, active: boolean) => list.filter((tool) => toolLocked(tool, printing, active)).map((tool) => tool.name)

describe('toolLocked', () => {
  it('locks every tool while a print runs', () => {
    expect(locked(true, true)).toEqual(list.map((tool) => tool.name))
  })

  it('locks the calibrations while a print is paused, and leaves parking and cleaning the nozzle', () => {
    expect(locked(false, true)).toEqual(['BED_SCREWS_ADJUST', 'MANUAL_PROBE', 'PROBE_ACCURACY', 'PROBE_CALIBRATE', 'Z_ENDSTOP_CALIBRATE', 'Z_TILT_ADJUST'])
  })

  it('locks nothing between prints', () => {
    expect(locked(false, false)).toEqual([])
  })
})
