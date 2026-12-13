import { describe, expect, it, vi } from 'vitest'
import { createStore } from '../../lib/store'
import type { PrinterState } from '../../state/printer'
import { calibrationBlock, calibrationSession, supportsCalibration } from './full-calibration'

function ready(status: PrinterState['status'] = {}): Pick<PrinterState, 'conn' | 'klippy' | 'status' | 'commands'> {
  return {
    conn: 'open', klippy: 'ready', commands: ['SHAPER_CALIBRATE', 'SAVE_CONFIG', 'M4029'],
    status: {
      print_stats: { state: 'standby' }, idle_timeout: { state: 'Ready' }, configfile: { save_config_pending: false },
      extruder: { target: 0 }, heater_bed: { target: 0 }, vo_printer_warnings: { warnings: [] },
      vo_macro_status: { input_shaper: { saved: true } }, ...status,
    },
  }
}
const yes = async () => true

describe('full printer calibration', () => {
  it('requires both routines and a save command', () => {
    for (const missing of ready().commands) expect(supportsCalibration({ ...ready(), commands: ready().commands.filter((c) => c !== missing) })).toBe(false)
  })
  it('measures both axes even on a calibrated printer and ends with the bed reply', async () => {
    const ask = vi.fn(yes)
    let finish!: () => void
    const send = vi.fn(async (script: string) => {
      if (script === 'M4029 R=0') await new Promise<void>((resolve) => { finish = resolve })
    })
    const session = calibrationSession(createStore(ready()), send)
    await session.start(ask)
    await session.start(ask)
    expect(ask).toHaveBeenCalledTimes(1)
    expect(session.progress.get()).toEqual({ phase: 'running', op: 'bed' })
    finish()
    await vi.waitFor(() => expect(session.progress.get().phase).toBe('complete'))
    await session.start(ask)
    session.done()
    expect(session.progress.get().phase).toBe('ready')
    expect(send.mock.calls).toEqual([['TURN_OFF_HEATERS\nG28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0'], ['M4029 R=0']])
  })
  it('waits for the saved result, the cleared warning and an idle printer', async () => {
    for (const id of ['input_shaper_after_thr_firmware', 'input_shaper_uncalibrated', 'input_shaper_off']) {
      const p = createStore(ready({ vo_printer_warnings: { warnings: [{ id }] } }))
      const send = vi.fn(async () => 'ok')
      const session = calibrationSession(p, send)
      await session.start(yes)
      p.set(ready({ vo_macro_status: { input_shaper: { saved: false } } }))
      p.set(ready({ idle_timeout: { state: 'Printing' } }))
      expect(send).toHaveBeenCalledTimes(1)
      p.set(ready())
      p.set(ready())
      expect(send).toHaveBeenCalledTimes(2)
      expect(send).toHaveBeenLastCalledWith('M4029 R=0')
    }
  })
  it('does not queue a bed run after a pause, disconnect or expired save', async () => {
    vi.useFakeTimers()
    try {
      for (const cause of ['paused', 'offline', 'expired']) {
        const p = createStore(ready({ configfile: { save_config_pending: false }, vo_macro_status: {} }))
        const send = vi.fn(async () => 'ok')
        const session = calibrationSession(p, send)
        await session.start(yes)
        if (cause === 'paused') p.set(ready({ print_stats: { state: 'paused' } }))
        if (cause === 'offline') p.set({ ...ready(), conn: 'closed' })
        if (cause === 'expired') vi.advanceTimersByTime(6000)
        p.set(ready())
        expect(session.progress.get()).toEqual({ phase: 'interrupted', op: 'shaper' })
        expect(send).toHaveBeenCalledTimes(1)
      }
    } finally { vi.useRealTimers() }
  })
  it('blocks unsafe and incomplete snapshots', () => {
    const unsafe: PrinterState['status'][] = [
      { print_stats: { state: 'paused' } }, { print_stats: { state: 'printing' } }, { idle_timeout: { state: 'Printing' } },
      { multi_color_controller: { task: { current_queue: ['load'] } } }, { configfile: { save_config_pending: true } },
      { configfile: {} }, { idle_timeout: {} }, { manual_probe: { is_active: true } }, { bed_screws: { is_active: true } },
    ]
    for (const change of unsafe) expect(calibrationBlock(ready(change))).not.toBeNull()
    expect(calibrationBlock(ready({ 'heater_generic chamber': { target: 45 } }))).toBe('heating')
    expect(calibrationBlock(ready({ heater_bed: { target: 60 } }))).toBe('heating')
  })
  it('rechecks after confirmation, including a disconnect followed by a reconnect', async () => {
    const p = createStore(ready())
    const send = vi.fn(async () => 'ok')
    const session = calibrationSession(p, send)
    await session.start(async () => false)
    await session.start(async () => {
      p.set({ ...ready(), conn: 'closed' })
      p.set(ready())
      return true
    })
    await session.start(async () => {
      p.set(ready({ configfile: { save_config_pending: true } }))
      return true
    })
    expect(send).not.toHaveBeenCalled()
  })
  it('ignores a stale reply and preserves an interrupted run when a retry is cancelled', async () => {
    const p = createStore(ready())
    let finish!: () => void
    const send = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    const session = calibrationSession(p, send)
    const first = session.start(yes)
    await Promise.resolve()
    const late = finish
    p.set({ ...ready(), klippy: 'startup' })
    p.set(ready())
    await session.start(async () => false)
    expect(session.progress.get()).toEqual({ phase: 'interrupted', op: 'shaper' })
    const second = session.start(yes)
    await Promise.resolve()
    late()
    await first
    expect(send).toHaveBeenCalledTimes(2)
    finish()
    await second
    expect(session.progress.get()).toEqual({ phase: 'running', op: 'bed' })
    p.set({ ...ready(), conn: 'closed' })
    finish()
    await Promise.resolve()
    expect(session.progress.get()).toEqual({ phase: 'interrupted', op: 'bed' })
    expect(send).toHaveBeenCalledTimes(3)
  })
  it.each(['shaper', 'bed'])('stops after a %s error', async (op) => {
    const send = vi.fn(async (script: string) => {
      if ((script === 'M4029 R=0') === (op === 'bed')) throw new Error('Rejected')
    })
    const session = calibrationSession(createStore(ready()), send)
    await session.start(yes)
    session.done()
    expect(session.progress.get()).toEqual({ phase: 'failed', op, error: 'Rejected' })
    expect(send).toHaveBeenCalledTimes(op === 'bed' ? 2 : 1)
  })
})
