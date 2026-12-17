import { useMemo } from 'react'
import { useTicking } from '../lib/browser'
import { printerNow, usePrinter, type PrinterState } from './printer'
import { bedDry, bedDryHome, bedDryLeft } from './bed-dry'
import type { FileMeta, HistoryJob } from './files'
import { startStages } from './start-stages'
import { startSpoolChoicePending } from './start-spool-choice'
import { runoutStatus } from './runout'
import { pauseReason } from './pause-reason'
import { autoCancelled } from './step-loss'

/** The step-loss monitor cancelled this job at its start. */
export function useAutoCancelled(job: HistoryJob | undefined) {
  return usePrinter((s) => job != null && s.klippy === 'ready' && autoCancelled(s.status, job))
}

/** The print start's stages while one is under way, else null. */
export function useStartStages() {
  const [status, state] = usePrinter((s) => [s.status.vo_start_stages, s.status.print_stats?.state] as const)
  return useMemo(() => startStages(status, state), [status, state])
}

/** The print start is paused to ask whether to print every filament from the external spool. */
export function useStartSpoolChoice() {
  return usePrinter((s) => startSpoolChoicePending(s.status))
}

/** The print is paused because a Box slot or the external spool ran out, with the sources it can continue from. */
export function useRunout() {
  const [runout, state] = usePrinter((s) => [s.status.vo_box_runout_continue, s.status.print_stats?.state] as const)
  return useMemo(() => runoutStatus(runout, state), [runout, state])
}

/** Why the print paused without the operator asking, for Home's pause card. */
export function usePauseReason() {
  return usePrinter((s) => pauseReason(s.status))
}

export type JobState = 'printing' | 'paused' | 'complete' | 'cancelled' | 'error' | 'standby'

export function useJob() {
  return usePrinter((s) => {
    const ps = s.status.print_stats ?? {}
    const vsd = s.status.virtual_sdcard ?? {}
    const ds = s.status.display_status ?? {}
    return {
      state: (ps.state ?? 'standby') as JobState,
      filename: (ps.filename ?? '') as string,
      printDuration: (ps.print_duration ?? 0) as number,
      totalDuration: (ps.total_duration ?? 0) as number,
      filamentUsed: (ps.filament_used ?? 0) as number,
      message: (ps.message ?? '') as string,
      currentLayer: (ps.info?.current_layer ?? null) as number | null,
      totalLayers: (ps.info?.total_layer ?? null) as number | null,
      fileProgress: (vsd.progress ?? 0) as number,
      displayProgress: (ds.progress ?? 0) as number,
      displayMessage: (ds.message ?? null) as string | null,
      speedFactor: (s.status.gcode_move?.speed_factor ?? 1) as number,
      extrudeFactor: (s.status.gcode_move?.extrude_factor ?? 1) as number,
      zOffset: (s.status.gcode_move?.homing_origin?.[2] ?? 0) as number,
    }
  })
}

export type Job = ReturnType<typeof useJob>

/** Progress 0..1; QIDI's M73 display progress when the slicer sends it, else file position. */
export function jobProgress(job: Pick<Job, 'displayProgress' | 'fileProgress'>): number {
  return job.displayProgress > 0 ? job.displayProgress : job.fileProgress
}

/**
 * Remaining seconds. Early on the slicer's estimate is the better guide; later the file-based
 * extrapolation catches up with how this printer actually runs. Blend the two by progress.
 */
export function remainingSeconds(job: Job, meta: FileMeta | null | undefined): number | null {
  const p = jobProgress(job)
  const t = job.printDuration
  const slicer = meta?.estimated_time ? Math.max(0, meta.estimated_time - t) : null
  const file = p > 0.02 && t > 60 ? t / p - t : null
  if (slicer == null) return file
  if (file == null) return slicer
  const w = Math.min(1, Math.max(0, (p - 0.05) / 0.45))
  return slicer * (1 - w) + file * w
}

export function isActive(state: JobState) {
  return state === 'printing' || state === 'paused'
}

/**
 * A paused print's RESUME while it runs, or null. Klipper reports the print paused until RESUME's
 * last step, after it heats the nozzle, purges, and wipes; Valve Oil's vo_pause_timeout reports
 * the RESUME however it was sent. `heating` while the nozzle is still short of its target.
 */
export function useResuming() {
  return usePrinter((s) => {
    if (s.status.print_stats?.state !== 'paused' || s.status.vo_pause_timeout?.resuming !== true) return null
    const target = (s.status.extruder?.target ?? 0) as number
    const temp = (s.status.extruder?.temperature ?? 0) as number
    return { heating: target > 0 && temp < target - 2, target: Math.round(target) }
  })
}

/** True while a print is running (not paused): what Fluidd locks moves and some controls on. */
export function usePrinting() {
  return usePrinter((s) => s.status.print_stats?.state === 'printing')
}

/**
 * The running or paused print, as its file and when it started by this page's clock (print_stats counts total_duration
 * from the start, pauses included), or null between prints. Two prints of one file start at different times.
 */
export function printIdentity(s: PrinterState): { filename: string; start: number } | null {
  const ps = s.status.print_stats
  if (!isActive(ps?.state) || !ps?.filename) return null
  return { filename: ps.filename as string, start: Date.now() / 1000 - ((ps.total_duration as number | undefined) ?? 0) }
}

/** Whether two printIdentity readings are the same print, allowing for status updates a few seconds apart. */
export const samePrint = (a: ReturnType<typeof printIdentity>, b: ReturnType<typeof printIdentity>) => !!a && !!b && a.filename === b.filename && Math.abs(a.start - b.start) < 10

/** True while a print is running or paused. */
export function useJobActive() {
  return usePrinter((s) => isActive(s.status.print_stats?.state))
}

/** The dry on the bed while one runs (vo_bed_dry), else null. */
export function useBedDry() {
  return usePrinter((s) => bedDry(s.status))
}

/** What Home offers around a dry on the bed: Dry itself, and Preheat, Move, and print starts, hidden while one runs. */
export function useBedDryHome() {
  return usePrinter(bedDryHome)
}

/** A dry's seconds left, from the clock at each render, which runs again every 15 seconds while it dries. */
export function useBedDryLeft(): number | null {
  const dry = useBedDry()
  useTicking(dry != null, 15_000)
  return dry ? bedDryLeft(dry, printerNow()) : null
}
