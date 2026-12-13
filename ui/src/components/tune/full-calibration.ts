import { createStore, type Store } from '../../lib/store'
import { hasCommand } from '../../state/klipper-commands'
import type { PrinterState } from '../../state/printer'
import { qidiBoxTask } from '../../qidi/qidi-box-task'

const scripts = {
  shaper: 'TURN_OFF_HEATERS\nG28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0',
  bed: 'M4029 R=0',
}
export type Operation = keyof typeof scripts
type Printer = Pick<PrinterState, 'conn' | 'klippy' | 'commands' | 'status'>
type Step =
  | { phase: 'ready' | 'measure' | 'leveled' }
  | { phase: 'interrupted'; op: Operation }
  | { phase: 'failed'; op: Operation; error: string }
type Progress = Step
  | { phase: 'confirming'; op: Operation; before: Step }
  | { phase: 'running'; op: Operation }

export function supportsCalibration({ commands }: Printer) {
  return ['SHAPER_CALIBRATE', 'SAVE_CONFIG', 'M4029'].every((name) => hasCommand(commands, name))
}

export function shaperWarning(id: string) {
  return id === 'input_shaper_after_thr_firmware' || id === 'input_shaper_uncalibrated' || id === 'input_shaper_off'
}

// Unlike configfile.settings, this includes a save made without restarting Klipper.
function savedShaper({ status }: Printer) {
  const warnings: unknown = status.vo_printer_warnings?.warnings
  return status.vo_macro_status?.input_shaper?.saved === true && Array.isArray(warnings) &&
    !warnings.some((w) => shaperWarning(w?.id))
}

function online(p: Printer) {
  return p.conn === 'open' && p.klippy === 'ready'
}

export function calibrationBlock(p: Printer, op: Operation) {
  const s = p.status
  if (!online(p) || !supportsCalibration(p) || !s.print_stats?.state || typeof s.configfile?.save_config_pending !== 'boolean') return 'offline'
  if (['printing', 'paused'].includes(s.print_stats.state)) return 'printing'
  if (!['Ready', 'Idle'].includes(s.idle_timeout?.state) || qidiBoxTask(s) || s.manual_probe?.is_active || s.bed_screws?.is_active) return 'busy'
  if (s.configfile.save_config_pending) return 'pending'
  if (op === 'bed') return savedShaper(p) ? null : 'shaper'
  if (s.extruder?.target == null || s.heater_bed?.target == null) return 'offline'
  return Object.entries(s).some(([name, value]) =>
    (name === 'extruder' || name === 'heater_bed' || name.startsWith('heater_generic ')) && value.target !== 0,
  ) ? 'heating' : null
}

export function currentStep(p: Printer, progress: Progress) {
  if ('op' in progress) return progress.op
  if (progress.phase === 'leveled') return 'offset'
  return progress.phase === 'ready' && savedShaper(p) ? 'bed' : 'shaper'
}

// The session belongs to the printer connection, not a mounted tab. Each pending object owns one reply.
export function calibrationSession<P extends Printer>(printer: Store<P>, send: (script: string) => Promise<unknown>) {
  const progress = createStore<Progress>({ phase: 'ready' })
  printer.subscribe(() => {
    if (online(printer.get())) return
    const state = progress.get()
    if (state.phase === 'running') progress.set({ phase: 'interrupted', op: state.op })
    else if (state.phase === 'confirming') progress.set(state.before)
    else if (state.phase === 'leveled') progress.set({ phase: 'ready' })
  })

  async function run(op: Operation, ask: () => Promise<boolean>) {
    const before = progress.get()
    if (before.phase === 'running' || before.phase === 'confirming') return
    const allowed = () => currentStep(printer.get(), before) === op && !calibrationBlock(printer.get(), op)
    if (!allowed()) return
    const dialog = { phase: 'confirming', op, before } as const
    progress.set(dialog)
    const confirmed = await ask()
    if (progress.get() !== dialog) return
    if (!confirmed || !allowed()) return progress.set(before)

    const pending = { phase: 'running', op } as const
    progress.set(pending)
    try {
      await send(scripts[op])
      if (progress.get() === pending) progress.set({ phase: op === 'bed' ? 'leveled' : 'ready' })
    } catch (error) {
      if (progress.get() === pending) progress.set({ phase: 'failed', op, error: error instanceof Error ? error.message : String(error) })
    }
  }

  function checkedMesh() {
    const state = progress.get()
    if (state.phase === 'interrupted' && state.op === 'bed' && !calibrationBlock(printer.get(), 'bed')) progress.set({ phase: 'leveled' })
  }

  function measureAgain() {
    const state = progress.get()
    if (state.phase !== 'running' && state.phase !== 'confirming') progress.set({ phase: 'measure' })
  }

  return { progress, run, checkedMesh, measureAgain }
}
