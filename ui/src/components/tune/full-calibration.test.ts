import { describe, expect, it } from 'vitest'
import type { PrinterState } from '../../state/printer'
import { bedScript, calibrationBlock, lastShaperResults, meshLayout, meshPoints, PHASE_SCRIPT, phaseNeeded, savedShaper, SHAPER_SCRIPT, shaperWarning } from './full-calibration'
import { phaseStatus } from './phase-correction'

const ready = (status: PrinterState['status'] = {}): PrinterState => ({ conn: 'open', klippy: 'ready', status } as PrinterState)

describe('full printer calibration', () => {
  it('uses the documented order without the stock combined M4032 macro', () => {
    expect(SHAPER_SCRIPT).toBe('SHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0')
    expect(PHASE_SCRIPT).toBe('VO_PHASE_CORRECTION_CALIBRATE')
    expect(bedScript(['BED_MESH_CALIBRATE', '_BED_MESH_CALIBRATE'], true)).toBe('Z_TILT_ADJUST\nG28 Z\n_BED_MESH_CALIBRATE PROFILE=default\nSAVE_CONFIG RESTART=0')
    expect(bedScript(['BED_MESH_CALIBRATE'], false)).toBe('BED_MESH_CALIBRATE PROFILE=default\nSAVE_CONFIG RESTART=0')
  })
  it('recognizes the post-THR and uncalibrated warnings but not unrelated warnings', () => {
    for (const id of ['input_shaper_after_thr_firmware', 'input_shaper_uncalibrated', 'input_shaper_off']) expect(shaperWarning(id)).toBe(true)
    expect(shaperWarning('closed_loop_driver')).toBe(false)
    expect(shaperWarning('valve_oil_update_running')).toBe(false)
  })
  it('keeps a saved shaper only while no warning says to run it again', () => {
    const saved = { vo_macro_status: { input_shaper: { saved: true } } }
    expect(savedShaper(ready(saved))).toBe(true)
    expect(savedShaper(ready({ ...saved, vo_printer_warnings: { warnings: [{ id: 'input_shaper_after_thr_firmware' }] } }))).toBe(false)
    expect(savedShaper(ready({ vo_macro_status: { input_shaper: { saved: false } } }))).toBe(false)
    expect(savedShaper(ready())).toBe(false)
  })
  it('asks for phase correction only for a motor never calibrated or whose setup changed', () => {
    const motors = (why: string | null) => phaseStatus({ available: true, motors: { stepper_x: { corrected: !why, why }, stepper_y: { corrected: true, why: null } } })
    expect(phaseNeeded(motors(null))).toBe(false)
    expect(phaseNeeded(motors('off'))).toBe(false)
    expect(phaseNeeded(motors('not calibrated'))).toBe(true)
    expect(phaseNeeded(motors('setup changed'))).toBe(true)
  })
  it('blocks prints, other commands, offline Klipper, heating, and unsaved changes', () => {
    expect(calibrationBlock({ ...ready(), conn: 'closed' }, true)).toBe('offline')
    expect(calibrationBlock({ ...ready(), klippy: 'startup' }, true)).toBe('offline')
    expect(calibrationBlock(ready({ print_stats: { state: 'paused' } }), false)).toBe('printing')
    expect(calibrationBlock(ready({ idle_timeout: { state: 'Printing' } }), false)).toBe('busy')
    expect(calibrationBlock(ready({ 'heater_generic chamber': { target: 45 } }), true)).toBe('heating')
    expect(calibrationBlock(ready({ heater_bed: { target: 60 } }), false)).toBe(null)
    expect(calibrationBlock(ready({ configfile: { save_config_pending: true } }), false)).toBe('pending')
    expect(calibrationBlock(ready({ idle_timeout: { state: 'Ready' } }), true)).toBe(null)
  })
})

describe('full calibration results', () => {
  it('reads each axis of SHAPER_CALIBRATE as the shaper chosen and the vibration it leaves', () => {
    const lines = [
      'Calculating the best input shaper parameters for x axis',
      "Fitted shaper 'zv' frequency = 59.6 Hz (vibrations = 9.1%, smoothing ~= 0.045)",
      "To avoid too much smoothing with 'zv', suggested max_accel <= 13300 mm/sec^2",
      "Fitted shaper 'mzv' frequency = 54.4 Hz (vibrations = 2.3%, smoothing ~= 0.040)",
      "To avoid too much smoothing with 'mzv', suggested max_accel <= 12000 mm/sec^2",
      'Recommended shaper_type_x = mzv, shaper_freq_x = 54.4 Hz',
      'Calculating the best input shaper parameters for y axis',
      "Fitted shaper 'ei' frequency = 40.2 Hz (vibrations = 4.0%, smoothing ~= 0.090)",
      'Recommended shaper_type_y = ei, shaper_freq_y = 40.2 Hz',
    ].map((text) => ({ text, time: 1 }))
    expect(lastShaperResults(lines)).toEqual([
      { axis: 'x', type: 'mzv', freq: 54.4, vibrations: 2.3, maxAccel: 12000, time: 1 },
      { axis: 'y', type: 'ei', freq: 40.2, vibrations: 4, maxAccel: null, time: 1 },
    ])
  })
  it('counts only the mesh probes after Z tilt, once per point', () => {
    const lines = ['probe at 10.000,195.000 is z=0.100000', 'Retries: 1/5 Probed points range: 0.004 tolerance: 0.01', 'probe at 10.000,10.000 is z=0.020000', 'probe at 10.000,10.000 is z=0.021000', 'probe at 55.000,10.000 is z=-0.010000'].map((text) => ({ text }))
    expect(meshPoints(lines)).toEqual([{ x: 10, y: 10, z: 0.021 }, { x: 55, y: 10, z: -0.01 }])
  })
  it('reads the mesh grid from printer.cfg', () => {
    expect(meshLayout({ mesh_min: [10, 10], mesh_max: [380, 380], probe_count: [9, 9] })).toEqual({ min: [10, 10], max: [380, 380], count: [9, 9] })
    expect(meshLayout({ mesh_min: '10,10', mesh_max: '380,380', probe_count: 5 })).toEqual({ min: [10, 10], max: [380, 380], count: [5, 5] })
    expect(meshLayout({})).toBeNull()
  })
})
