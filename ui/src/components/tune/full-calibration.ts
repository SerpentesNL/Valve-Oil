import type { PrinterState } from '../../state/printer'
import type { PhaseStatus } from './phase-correction'
import { hasCommand } from '../../state/klipper-commands'

/** Tune → Full calibration shows where the printer can measure input shaper and take a bed mesh. */
export function supportsCalibration({ commands }: Pick<PrinterState, 'commands'>) {
  return hasCommand(commands, 'SHAPER_CALIBRATE') && hasCommand(commands, 'BED_MESH_CALIBRATE')
}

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

/** A saved input shaper calibration, as vo_macro_status reads it, that no warning says to run again. */
export function savedShaper(state: PrinterState) {
  return state.status.vo_macro_status?.input_shaper?.saved === true && !shaperWarningActive(state)
}

/** Whether a motor still needs phase correction calibrated: never calibrated, or its driver setup changed since. */
export function phaseNeeded(status: PhaseStatus) {
  return status.motors.some((m) => m.why === 'not calibrated' || m.why === 'setup changed')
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

/** SHAPER_CALIBRATE's console lines that make up its result, as Klipper's resonance tester writes them. */
export const SHAPER_LINE = /^(Calculating the best input shaper parameters for \w+ axis|Fitted shaper '|To avoid too much smoothing with '|Recommended shaper_type_)/
const AXIS_START = /^Calculating the best input shaper parameters for (\w+) axis/
const FITTED = /^Fitted shaper '(\w+)' frequency = ([\d.]+) Hz \(vibrations = ([\d.]+)%/
const MAX_ACCEL = /^To avoid too much smoothing with '(\w+)', suggested max_accel <= ([\d.]+)/
const RECOMMENDED = /^Recommended shaper_type_(\w+) = (\w+), shaper_freq_\w+ = ([\d.]+) Hz/

/** One axis of an input shaper calibration: the shaper chosen, the vibration it leaves in percent, and its max accel. */
export type ShaperResult = { axis: string; type: string; freq: number; vibrations: number | null; maxAccel: number | null; time: number }

/** The latest SHAPER_CALIBRATE result for each axis in the console lines, X before Y. */
export function lastShaperResults(lines: { text: string; time: number }[]): ShaperResult[] {
  const results = new Map<string, ShaperResult>()
  let fitted = new Map<string, { vibrations: number; maxAccel: number | null }>()
  for (const { text, time } of lines) {
    let m: RegExpExecArray | null
    if (AXIS_START.test(text)) fitted = new Map()
    else if ((m = FITTED.exec(text))) fitted.set(m[1].toLowerCase(), { vibrations: Number(m[3]), maxAccel: null })
    else if ((m = MAX_ACCEL.exec(text))) {
      const fit = fitted.get(m[1].toLowerCase())
      if (fit) fit.maxAccel = Number(m[2])
    } else if ((m = RECOMMENDED.exec(text))) {
      const fit = fitted.get(m[2].toLowerCase())
      results.set(m[1].toLowerCase(), { axis: m[1].toLowerCase(), type: m[2].toLowerCase(), freq: Number(m[3]), vibrations: fit?.vibrations ?? null, maxAccel: fit?.maxAccel ?? null, time })
    }
  }
  return [...results.values()].sort((a, b) => a.axis.localeCompare(b.axis))
}

const PROBE_POINT = /^probe at (-?[\d.]+),(-?[\d.]+) is z=(-?[\d.]+)/
// Z tilt's lines that end its probing, so its points don't count as the mesh's.
const TILT_DONE = /^(Retries:|Making the following Z adjustments)/

/** One probed point: where, and the height Klipper reported (the last sample where it probed one point more than once). */
export type ProbePoint = { x: number; y: number; z: number }

/** The bed mesh's points probed so far, from console lines that came after the mesh run started. */
export function meshPoints(lines: { text: string }[]): ProbePoint[] {
  let points = new Map<string, ProbePoint>()
  for (const { text } of lines) {
    if (TILT_DONE.test(text)) {
      points = new Map()
      continue
    }
    const m = PROBE_POINT.exec(text)
    if (m) points.set(`${m[1]},${m[2]}`, { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) })
  }
  return [...points.values()]
}

/** The mesh's grid from printer.cfg's [bed_mesh]: its corners and points per side, or null without them. */
export function meshLayout(settings: Record<string, unknown> | undefined): { min: [number, number]; max: [number, number]; count: [number, number] } | null {
  const pair = (v: unknown): [number, number] | null => {
    const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : typeof v === 'number' ? [v, v] : []
    const nums = list.map(Number)
    return nums.length === 1 && Number.isFinite(nums[0]) ? [nums[0], nums[0]] : nums.length === 2 && nums.every(Number.isFinite) ? [nums[0], nums[1]] : null
  }
  const min = pair(settings?.mesh_min)
  const max = pair(settings?.mesh_max)
  const count = pair(settings?.probe_count)
  return min && max && count && count[0] > 1 && count[1] > 1 ? { min, max, count } : null
}

/** Sent after the page's own G28, so Tune's header shows the home running. */
export const SHAPER_SCRIPT = 'SHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0'
export const PHASE_SCRIPT = 'VO_PHASE_CORRECTION_CALIBRATE'
/**
 * After the page's home: Z tilt where the printer has it and Z homed again, as print start does, then a full bed mesh
 * saved as "default". Klipper's own mesh command where QIDI's adaptive BED_MESH_CALIBRATE wraps it.
 */
export function bedScript(commands: string[], zTilt: boolean) {
  const mesh = commands.includes('_BED_MESH_CALIBRATE') ? '_BED_MESH_CALIBRATE' : 'BED_MESH_CALIBRATE'
  return [...(zTilt ? ['Z_TILT_ADJUST', 'G28 Z'] : []), `${mesh} PROFILE=default`, 'SAVE_CONFIG RESTART=0'].join('\n')
}
