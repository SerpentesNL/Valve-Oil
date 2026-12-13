import { createStore, type Store } from '../../lib/store'
import { hasCommand } from '../../state/klipper-commands'
import type { PrinterState } from '../../state/printer'
import { qidiBoxTask } from '../../qidi/qidi-box-task'

const scripts = {
  shaper: 'TURN_OFF_HEATERS\nG28\nSHAPER_CALIBRATE\nSAVE_CONFIG RESTART=0',
  bed: 'M4029 R=0',
}
type Operation = keyof typeof scripts
type Printer = Pick<PrinterState, 'conn' | 'klippy' | 'commands' | 'status'>
type Rest =
  | { phase: 'ready' }
  | { phase: 'interrupted'; op: Operation }
  | { phase: 'failed'; op: Operation; error: string }
export type Progress = Rest
  | { phase: 'confirming'; before: Rest }
  | { phase: 'running'; op: Operation }
  | { phase: 'saving'; until: number }
  | { phase: 'complete' }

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

function unsafeToMove(p: Printer) {
  const s = p.status
  if (!online(p) || !supportsCalibration(p) || !s.print_stats?.state || typeof s.configfile?.save_config_pending !== 'boolean') return 'offline'
  if (['printing', 'paused'].includes(s.print_stats.state)) return 'printing'
  if (qidiBoxTask(s) || s.manual_probe?.is_active || s.bed_screws?.is_active) return 'busy'
  if (s.extruder?.target == null || s.heater_bed?.target == null) return 'offline'
  if (Object.entries(s).some(([name, value]) =>
    (name === 'extruder' || name === 'heater_bed' || name.startsWith('heater_generic ')) && value.target !== 0,
  )) return 'heating'
  return null
}

export function calibrationBlock(p: Printer) {
  const reason = unsafeToMove(p)
  if (reason) return reason
  if (!['Ready', 'Idle'].includes(p.status.idle_timeout?.state)) return 'busy'
  return p.status.configfile.save_config_pending ? 'pending' : null
}

// Keep the run on the printer connection across tab changes. Only the matching reply may advance it.
export function calibrationSession<P extends Printer>(printer: Store<P>, send: (script: string) => Promise<unknown>) {
  const progress = createStore<Progress>({ phase: 'ready' })
  let timeout: ReturnType<typeof setTimeout> | undefined

  function update() {
    const p = printer.get()
    const state = progress.get()
    if (state.phase === 'saving') {
      if (Date.now() >= state.until || unsafeToMove(p)) {
        clearTimeout(timeout)
        progress.set({ phase: 'interrupted', op: 'shaper' })
      } else if (!calibrationBlock(p) && savedShaper(p)) {
        clearTimeout(timeout)
        void execute('bed')
      }
    } else if (!online(p)) {
      if (state.phase === 'running') progress.set({ phase: 'interrupted', op: state.op })
      if (state.phase === 'confirming') progress.set(state.before)
      if (state.phase === 'complete') progress.set({ phase: 'ready' })
    }
  }
  printer.subscribe(update)

  async function execute(op: Operation) {
    const pending = { phase: 'running', op } as const
    progress.set(pending)
    try {
      await send(scripts[op])
    } catch (error) {
      if (progress.get() === pending) progress.set({ phase: 'failed', op, error: error instanceof Error ? error.message : String(error) })
      return
    }
    if (progress.get() !== pending) return
    if (op === 'bed') return progress.set({ phase: 'complete' })
    // The save reply may precede the status update. Never queue a move indefinitely.
    const grace = 5000
    progress.set({ phase: 'saving', until: Date.now() + grace })
    timeout = setTimeout(update, grace)
    update()
  }

  async function start(ask: () => Promise<boolean>) {
    const before = progress.get()
    if (before.phase !== 'ready' && before.phase !== 'interrupted' && before.phase !== 'failed') return
    if (calibrationBlock(printer.get())) return
    const dialog = { phase: 'confirming', before } as const
    progress.set(dialog)
    const confirmed = await ask()
    if (progress.get() !== dialog) return
    if (!confirmed || calibrationBlock(printer.get())) return progress.set(before)
    await execute('shaper')
  }

  function done() {
    if (progress.get().phase === 'complete') progress.set({ phase: 'ready' })
  }

  return { progress, start, done }
}
