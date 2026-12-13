import { describe, expect, it, vi } from 'vitest'
import { createStore } from '../../lib/store'
import type { PrinterState } from '../../state/printer'
import { calibrationBlock, calibrationSession, currentStep, supportsCalibration } from './full-calibration'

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
  it('only skips shaper when the saved result is usable', async () => {
    for (const id of ['input_shaper_after_thr_firmware', 'input_shaper_uncalibrated', 'input_shaper_off']) {
      const p = createStore(ready({ vo_printer_warnings: { warnings: [{ id }] } }))
      const send = vi.fn(async () => 'ok')
      const session = calibrationSession(p, send)
      await session.run('bed', yes)
      expect(send).not.toHaveBeenCalled()
      await session.run('shaper', yes)
      expect(send).toHaveBeenCalledWith('TURN_OFF_HEATERS\nG28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0')
      expect(currentStep(p.get(), session.progress.get())).toBe('shaper')
      p.set(ready({ vo_printer_warnings: { warnings: [{ id: 'closed_loop_driver' }] } }))
      expect(currentStep(p.get(), session.progress.get())).toBe('bed')
    }
  })
  it('blocks unsafe and incomplete snapshots, but the bed may already be warm', () => {
    const unsafe: PrinterState['status'][] = [
      { print_stats: { state: 'paused' } }, { print_stats: { state: 'printing' } }, { idle_timeout: { state: 'Printing' } },
      { multi_color_controller: { task: { current_queue: ['load'] } } }, { configfile: { save_config_pending: true } },
      { configfile: {} }, { idle_timeout: {} }, { manual_probe: { is_active: true } }, { bed_screws: { is_active: true } },
    ]
    for (const change of unsafe) expect(calibrationBlock(ready(change), 'bed')).not.toBeNull()
    expect(calibrationBlock(ready({ 'heater_generic chamber': { target: 45 } }), 'shaper')).toBe('heating')
    expect(calibrationBlock(ready({ heater_bed: { target: 60 } }), 'bed')).toBeNull()
  })
  it('rechecks after confirmation, including a disconnect followed by a reconnect', async () => {
    const p = createStore(ready())
    const send = vi.fn(async () => 'ok')
    const session = calibrationSession(p, send)
    await session.run('bed', async () => false)
    await session.run('bed', async () => {
      p.set({ ...ready(), conn: 'closed' })
      p.set(ready())
      return true
    })
    await session.run('bed', async () => {
      p.set(ready({ configfile: { save_config_pending: true } }))
      return true
    })
    expect(send).not.toHaveBeenCalled()
  })
  it('keeps the active run across navigation and ignores an earlier reply after restart', async () => {
    const p = createStore(ready())
    let finish!: () => void
    const send = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    const session = calibrationSession(p, send)
    const first = session.run('bed', yes)
    await session.run('bed', yes)
    expect(send).toHaveBeenCalledExactlyOnceWith('M4029 R=0')
    const late = finish
    p.set({ ...ready(), klippy: 'startup' })
    p.set(ready())
    expect(session.progress.get().phase).toBe('interrupted')
    expect(send).toHaveBeenCalledTimes(1)
    // Losing the connection in a retry dialog must not discard the mesh review.
    await session.run('bed', async () => {
      p.set({ ...ready(), conn: 'closed' })
      p.set(ready())
      return true
    })
    expect(session.progress.get()).toEqual({ phase: 'interrupted', op: 'bed' })
    expect(send).toHaveBeenCalledTimes(1)
    const second = session.run('bed', yes)
    await Promise.resolve()
    late()
    await first
    expect(session.progress.get().phase).toBe('running')
    finish()
    await second
    expect(currentStep(p.get(), session.progress.get())).toBe('offset')
  })
  it('does not let a failed bed run pass as a reviewed mesh', async () => {
    const session = calibrationSession(createStore(ready()), async () => { throw new Error('Probe failed') })
    await session.run('bed', yes)
    session.checkedMesh()
    expect(session.progress.get()).toEqual({ phase: 'failed', op: 'bed', error: 'Probe failed' })
  })
})
