// Valve Oil's X/Y step-loss monitor (`vo_step_loss_monitor`). `--step-loss-cancel` (or `VO_STEP_LOSS_CANCEL` from
// the console) starts as the monitor leaves a print it cancelled at its start after the X motor lost 9 step cycles:
// the SD reset done, the cancelled job first in history, and the report kept until the next print starts.
const OBJECT = 'vo_step_loss_monitor'

export function install(fake) {
  const { state, set, now, broadcast } = fake
  const idle = { monitoring: true, slipped_cycles: {}, cancellation: null, message: null }

  // The cancelled job, first in history, and the monitor's report of it.
  const cancelled = () => {
    const last = state.history[0]
    const end = now() - 120
    const slipped = end - 2.2
    const job = { ...last, job_id: String(Number(last.job_id) + 1).padStart(6, '0'), status: 'cancelled', start_time: slipped - 58, end_time: end, print_duration: 0, total_duration: 60, filament_used: 0 }
    state.history.unshift(job)
    const report = { filename: job.filename, motor: 'x', cycles: 9, belt_mm: 7.02, slipped, started: job.start_time, cancelled: end }
    return { job, monitor: { slipped_cycles: { x: 9 }, cancellation: report } }
  }
  const cancel = () => {
    const { job, monitor } = cancelled()
    set('print_stats', { state: 'standby', filename: '', print_duration: 0, total_duration: 0, message: '' })
    set(OBJECT, monitor)
    broadcast('notify_history_changed', [{ action: 'added', job }])
  }

  let seeded = false
  fake.status((st) => {
    st[OBJECT] = { ...idle }
    if (!('step-loss-cancel' in fake.args) || seeded) return
    seeded = true
    Object.assign(st.print_stats, { state: 'standby', filename: '' })
    Object.assign(st[OBJECT], cancelled().monitor)
  })

  fake.commands({ VO_STEP_LOSS_CANCEL: 'Fake Moonraker: the step-loss monitor cancelling a print at its start' })

  fake.wrap('printer.print.start', (p, ws, next) => {
    const result = next(p, ws)
    set(OBJECT, { cancellation: null })
    return result
  })

  fake.gcode((C) => {
    if (C !== 'VO_STEP_LOSS_CANCEL') return false
    cancel()
    return true
  })
}
