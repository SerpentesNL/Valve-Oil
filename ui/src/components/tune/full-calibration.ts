import type { PrinterState } from '../../state/printer'

/** These warning IDs come from Valve Oil's printer_warnings Klipper object. */
export const SHAPER_WARNINGS = ['input_shaper_after_thr_firmware', 'input_shaper_uncalibrated', 'input_shaper_off'] as const

export function shaperWarning(id: string) {
  return SHAPER_WARNINGS.some((warning) => warning === id)
}

export function shaperWarningActive(state: PrinterState) {
  const warnings: unknown = state.status.vo_printer_warnings?.warnings
  return Array.isArray(warnings) && warnings.some((item: unknown) =>
    typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string' && shaperWarning(item.id),
  )
}

/** A stock/factory shaper is useful only if it predates no THR firmware change. */
export function savedShaper(settings: PrinterState['settings'], warningIds: string[]) {
  const shaper = settings.input_shaper
  return !warningIds.some(shaperWarning) && Number(shaper?.shaper_freq_x) > 0 && Number(shaper?.shaper_freq_y) > 0
}

/** A pending save is not ours to silently write along with a new calibration. */
export function calibrationBlock(state: PrinterState, heaterTargetsMustBeZero: boolean): 'offline' | 'printing' | 'busy' | 'heating' | 'pending' | null {
  if (state.conn !== 'open' || state.klippy !== 'ready') return 'offline'
  if (['printing', 'paused'].includes(state.status.print_stats?.state)) return 'printing'
  if (state.status.idle_timeout?.state === 'Printing') return 'busy'
  if (state.status.configfile?.save_config_pending) return 'pending'
  if (
    heaterTargetsMustBeZero &&
    Object.entries(state.status).some(([name, value]) =>
      (name === 'extruder' || name.startsWith('extruder') || name === 'heater_bed' || name.startsWith('heater_generic ')) && Number(value.target) > 0,
    )
  ) return 'heating'
  return null
}

export const SHAPER_SCRIPT = 'G28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0'
export const BED_SCRIPT = 'M4029 R=0'
