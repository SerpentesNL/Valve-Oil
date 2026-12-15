// A print the X/Y step-loss monitor cancelled at its start, as Valve Oil's vo_step_loss_monitor reports it until the
// next print. The VO screen's Slip::read and Slip::matches read it the same way.
import type { HistoryJob } from './files'
import type { Status } from './printer'

type Cancellation = { filename?: unknown; slipped?: unknown; cancelled?: unknown }

/** The step-loss monitor cancelled this job, so Home marks it Auto-cancelled. */
export function autoCancelled(status: Status, job: Pick<HistoryJob, 'filename' | 'status' | 'end_time'>): boolean {
  const report = status.vo_step_loss_monitor?.cancellation as Cancellation | null | undefined
  const state = status.print_stats?.state
  if (job.status !== 'cancelled' || (state !== 'cancelled' && state !== 'standby')) return false
  if (!report || typeof report.cancelled !== 'number' || typeof report.slipped !== 'number') return false
  return report.filename === job.filename && job.end_time != null && job.end_time >= Math.floor(report.slipped)
}
