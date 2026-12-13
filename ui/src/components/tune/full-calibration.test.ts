import { describe, expect, it } from 'vitest'
import type { PrinterState } from '../../state/printer'
import { BED_SCRIPT, calibrationBlock, savedShaper, SHAPER_SCRIPT, shaperWarning } from './full-calibration'

const ready = (status: PrinterState['status'] = {}): PrinterState => ({ conn: 'open', klippy: 'ready', status } as PrinterState)

describe('full printer calibration', () => {
  it('uses the documented order without the stock combined M4032 macro', () => {
    expect(SHAPER_SCRIPT).toBe('G28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0')
    expect(BED_SCRIPT).toBe('M4029 R=0')
  })
  it('recognizes the post-THR and uncalibrated warnings but not unrelated warnings', () => {
    for (const id of ['input_shaper_after_thr_firmware', 'input_shaper_uncalibrated', 'input_shaper_off']) expect(shaperWarning(id)).toBe(true)
    expect(shaperWarning('closed_loop_driver')).toBe(false)
    expect(shaperWarning('valve_oil_update_running')).toBe(false)
  })
  it('does not trust an old factory shaper after a THR firmware change', () => {
    const config = { input_shaper: { shaper_freq_x: 54.4, shaper_freq_y: 36.2 } }
    expect(savedShaper(config, [])).toBe(true)
    expect(savedShaper(config, ['input_shaper_after_thr_firmware'])).toBe(false)
    expect(savedShaper(config, ['input_shaper_uncalibrated'])).toBe(false)
    expect(savedShaper({ input_shaper: { shaper_freq_x: 0, shaper_freq_y: 36.2 } }, [])).toBe(false)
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
