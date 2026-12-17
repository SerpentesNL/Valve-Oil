import { dateTimeFormat, locale, t } from '../i18n'

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds == null || !isFinite(seconds) || seconds < 0) return '—'
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return t('common.time.hours_minutes', { h, mm: String(m).padStart(2, '0') })
  if (m > 0) return t('common.time.minutes', { m })
  return t('common.time.seconds', { s })
}

export function fmtEta(remainingSeconds: number | null | undefined): string {
  if (remainingSeconds == null || !isFinite(remainingSeconds)) return '—'
  return dateTimeFormat({ hour: 'numeric', minute: '2-digit' }).format(Date.now() + remainingSeconds * 1000)
}

/** A date and time from epoch milliseconds, in the locale's medium date and short time. */
export const fmtDateTime = (ms: number) => new Date(ms).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })
/** A time from epoch milliseconds, in the locale's short time. */
export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { timeStyle: 'short' })

/** A file or disk size: bytes, whole KB, then MB and GB to one decimal. */
export function fmtSize(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
}

const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)))

/** Millimetres, as Fluidd's getReadableLengthString: mm, then m, then km when asked. */
export function fmtLength(mm: number | null | undefined, km = false): string {
  if (mm == null || !isFinite(mm)) return '—'
  if (km && Math.abs(mm) >= 1e6) return `${trim(mm / 1e6, 2)} km`
  if (Math.abs(mm) >= 1000) return `${trim(mm / 1000, 2)} m`
  return `${trim(mm, 1)} mm`
}

/** Grams, then kilograms. */
export function fmtWeight(g: number | null | undefined): string {
  if (g == null || !isFinite(g)) return '—'
  if (Math.abs(g) >= 1000) return `${trim(g / 1000, 2)} kg`
  return `${trim(g, 1)} g`
}

export function fmtAgo(epochSeconds: number): string {
  const d = Date.now() / 1000 - epochSeconds
  if (d < 90) return t('common.time.just_now')
  if (d < 3600) return t('common.time.minutes_ago', { m: Math.round(d / 60) })
  if (d < 86400) return t('common.time.hours_ago', { h: Math.round(d / 3600) })
  if (d < 86400 * 14) return t('common.time.days_ago', { count: Math.round(d / 86400) })
  return dateTimeFormat().format(epochSeconds * 1000)
}

/** Name without directories and without .gcode / .gcode.3mf. */
export function displayName(path: string): string {
  const base = path.split('/').pop() ?? path
  return base.replace(/\.gcode(\.3mf)?$/i, '')
}

/** Sensible title case for Klipper object names: "heater_generic chamber" -> "Chamber". */
export function prettyName(obj: string): string {
  const name = obj.includes(' ') ? obj.slice(obj.indexOf(' ') + 1) : obj
  // QIDI's chamber heater and sensor, named in the language shown like the nozzle and bed.
  if (name.toLowerCase() === 'chamber') return t('common.chamber')
  return name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}
