import { describe, expect, it } from 'vitest'
import { autoCancelled } from './step-loss'

const REPORT = { filename: 'part.gcode', motor: 'x', cycles: 9, belt_mm: 7, slipped: 1000.4, started: 990, cancelled: 1001 }
const JOB = { filename: 'part.gcode', status: 'cancelled', end_time: 1001 }
const status = (state: string, cancellation: object | null = REPORT) => ({ print_stats: { state }, vo_step_loss_monitor: { cancellation } })

describe('autoCancelled', () => {
  it('marks the job the monitor cancelled, before and after the SD reset', () => {
    expect(autoCancelled(status('cancelled'), JOB)).toBe(true)
    expect(autoCancelled(status('standby'), JOB)).toBe(true)
  })

  it('leaves other jobs and a cancel still under way as they are', () => {
    expect(autoCancelled(status('standby'), { ...JOB, filename: 'other.gcode' })).toBe(false)
    expect(autoCancelled(status('standby'), { ...JOB, end_time: 900 })).toBe(false)
    expect(autoCancelled(status('standby'), { ...JOB, status: 'completed' })).toBe(false)
    expect(autoCancelled(status('standby', { ...REPORT, cancelled: null }), JOB)).toBe(false)
    expect(autoCancelled(status('printing'), JOB)).toBe(false)
    expect(autoCancelled(status('standby', null), JOB)).toBe(false)
    expect(autoCancelled({ print_stats: { state: 'standby' } }, JOB)).toBe(false)
  })
})
