// Drying filament on the bed (Valve Oil's vo_bed_dry), between prints. VO_BED_DRY homes what isn't homed, lowers the
// bed, parks the toolhead in front of the chute, and returns once the bed heats; VO_BED_DRY_STOP ends it. vo_bed_dry
// reports the drying temperature and when it ends, in epoch seconds like vo_box_heat's end_times, and a dry runs while
// it reports an end. Nothing here touches Moonraker or the browser, so tests import it directly.
import type { PrinterState } from './printer'
import { QIDI_BOX_EXTERNAL_SLOT, type QidiBoxSlot } from '../qidi/qidi-box'
import { BED_DRY_HOURS, BED_DRY_TEMP, type LibraryFilament } from './filament-library-model'

export const BED_DRY_OBJECT = 'vo_bed_dry'
export const BED_DRY_STOP = 'VO_BED_DRY_STOP'
/** QIDI PLA Basic, the pick when the filament at the toolhead isn't known. */
export const BED_DRY_DEFAULT_FILAMENT = 'QFA00'
/** The values before a filament with drying values is picked: QIDI PLA Basic's. */
export const BED_DRY_FALLBACK = { temp: 50, hours: 12 }

export type BedDry = { temperature: number | null; endTime: number }

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** The running dry, or null when none runs. */
export function bedDry(status: PrinterState['status']): BedDry | null {
  const st = status[BED_DRY_OBJECT]
  const endTime = num(st?.end_time)
  return endTime == null ? null : { temperature: num(st?.temperature), endTime }
}

/**
 * Seconds left in a dry, counted down from the end the printer reports by this browser's clock, up to the whole minute
 * as a Box's timed heat counts (heatLeft), so a 12-hour dry shows 12 hours the moment it starts.
 */
export function bedDryLeft(dry: BedDry, now: number): number {
  return Math.max(0, Math.ceil((dry.endTime - now) / 60) * 60)
}

/**
 * What Home offers around a dry. Dry is offered between prints on a printer with vo_bed_dry while Klipper is ready and
 * no dry runs. While one runs, Preheat, Move, and print starts are hidden, as Klipper refuses homing and print starts.
 */
export function bedDryHome(s: Pick<PrinterState, 'klippy' | 'objects' | 'status'>) {
  const running = bedDry(s.status) != null
  const printState = s.status.print_stats?.state
  const between = printState !== 'printing' && printState !== 'paused'
  return {
    running,
    dry: !running && between && s.klippy === 'ready' && s.objects.includes(BED_DRY_OBJECT),
    preheat: !running,
    move: !running,
    printStart: !running,
  }
}

export type BedDryHome = ReturnType<typeof bedDryHome>

const clamp = (v: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, v))
export const clampDryTemp = (v: number) => clamp(Math.round(v), BED_DRY_TEMP)
export const clampDryHours = (v: number) => clamp(Math.round(v * 10) / 10, BED_DRY_HOURS)

/** The command that starts a dry. */
export function bedDryCommand(temp: number, hours: number) {
  return `VO_BED_DRY TEMP=${clampDryTemp(temp)} HOURS=${clampDryHours(hours)}`
}

const within = (v: number | null | undefined, { min, max }: { min: number; max: number }) => v != null && v >= min && v <= max

/** A filament's drying values, each kept from `previous` where the library has none in range. */
export function bedDryValues(f: Pick<LibraryFilament, 'bedDryTemp' | 'bedDryHours'> | undefined, previous: { temp: number; hours: number }) {
  return {
    temp: within(f?.bedDryTemp, BED_DRY_TEMP) ? clampDryTemp(f!.bedDryTemp!) : previous.temp,
    hours: within(f?.bedDryHours, BED_DRY_HOURS) ? clampDryHours(f!.bedDryHours!) : previous.hours,
  }
}

/** The filament at the toolhead where it's known: the loaded Box slot's, or the external spool's saved filament. */
export function toolheadFilamentId(box: { toolheadSlot: number | null; externalAtToolhead: boolean; slots: readonly QidiBoxSlot[] }) {
  const index = box.externalAtToolhead ? QIDI_BOX_EXTERNAL_SLOT : box.toolheadSlot
  if (index == null) return null
  return box.slots.find((s) => s.index === index)?.filamentId ?? null
}

/** Dry's first pick: the filament at the toolhead when the library has it, else QIDI PLA Basic, else the first. */
export function defaultDryFilament(database: readonly LibraryFilament[], toolhead: string | null) {
  return (
    database.find((f) => f.id === toolhead) ??
    database.find((f) => f.id === BED_DRY_DEFAULT_FILAMENT) ??
    database[0] ??
    null
  )
}

/**
 * The Dry dialog's steps: the form, the empty-bed check, getting ready while VO_BED_DRY runs, then the spools. A start
 * that fails goes back to the form.
 */
export type DryStep = 'form' | 'check' | 'preparing' | 'ready'
export type DryEvent = 'start' | 'back' | 'confirm' | 'started' | 'failed'

export function nextDryStep(step: DryStep, event: DryEvent): DryStep {
  if (step === 'form' && event === 'start') return 'check'
  if (step === 'check' && event === 'back') return 'form'
  if (step === 'check' && event === 'confirm') return 'preparing'
  if (step === 'preparing' && event === 'started') return 'ready'
  if (step === 'preparing' && event === 'failed') return 'form'
  return step
}
