import { ArrowDown, ArrowUp } from 'lucide-react'
import type { HistoryJob } from '../../state/files'
import { fmtBytes, fmtDuration } from '../../lib/format'
import { asList, columnValue, type FsEntry } from './fs'
import { locale, t } from '../../i18n'
import { statusLabel, statusTone } from '../history/logic'

/** Sizes up to disk sizes: B, KB, MB, GB. */
export function fmtSize(n: number): string {
  return n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : fmtBytes(n)
}

// Building a formatter costs ten times formatting with one, and a big folder formats thousands of dates.
const formatters = new Map<string, Intl.DateTimeFormat>()
function dateFormat(lang: string, withYear: boolean) {
  const key = `${withYear ? 'y' : '-'}${lang}`
  let f = formatters.get(key)
  if (!f) formatters.set(key, (f = new Intl.DateTimeFormat(lang, { year: withYear ? 'numeric' : undefined, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })))
  return f
}

export function fmtDate(epochSeconds: number | null | undefined): string {
  if (!epochSeconds) return '—'
  const d = new Date(epochSeconds * 1000)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return dateFormat(locale(), !sameYear).format(d)
}

export function outcomeText(job: HistoryJob): string {
  switch (job.status) {
    case 'completed':
      return t('files.outcome.completed')
    case 'cancelled':
      return t('files.outcome.cancelled')
    case 'in_progress':
      return t('files.outcome.printing')
    case 'klippy_shutdown':
    case 'klippy_disconnect':
    case 'interrupted':
    case 'server_exit':
      return t('files.outcome.interrupted')
    default:
      return t('files.outcome.failed')
  }
}

const num = (v: unknown) => (v == null || v === '' ? null : Number(v))

/** One table cell: the column's value for the entry, formatted the way Fluidd formats it. */
export function Cell({ entry, column, job }: { entry: FsEntry; column: string; job?: HistoryJob }) {
  const v = columnValue(entry, column, job)
  if (column === 'history.status') return job ? <StatusPill status={job.status} label={outcomeText(job)} /> : <span className="text-ink-3">—</span>
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return <span className="text-ink-3">—</span>
  const n = num(v)
  switch (column) {
    case 'modified':
    case 'print_start_time':
      return <>{fmtDate(n)}</>
    case 'size':
      return <>{fmtSize(n ?? 0)}</>
    case 'estimated_time':
    case 'history.print_duration':
    case 'history.total_duration':
      return <>{fmtDuration(n)}</>
    case 'filament_total':
    case 'history.filament_used':
      return <>{((n ?? 0) / 1000).toFixed(2)} m</>
    case 'filament_weight_total':
      return <>{(n ?? 0).toFixed(1)} g</>
    case 'filament_weights':
      return <>{asList(v).map((w) => `${Number(w).toFixed(1)} g`).join(', ')}</>
    case 'layer_height':
    case 'first_layer_height':
    case 'object_height':
    case 'nozzle_diameter':
      return <>{Number.isFinite(n) ? `${n} mm` : String(v)}</>
    case 'first_layer_bed_temp':
    case 'first_layer_extr_temp':
    case 'chamber_temp':
      return <>{n} °C</>
    case 'filament_temps':
      return <>{asList(v).map((x) => `${x} °C`).join(', ')}</>
    case 'filament_colors':
    case 'extruder_colors':
      return <Swatches colors={asList(v).map((c) => (c.startsWith('#') || !/^[0-9a-f]{6}$/i.test(c) ? c : `#${c}`))} />
    case 'filament_type':
    case 'filament_name':
      return <>{[...new Set(asList(v))].join(', ')}</>
    case 'mmu_print':
      return <>{n ? t('common.yes') : t('common.no')}</>
  }
  if (Array.isArray(v)) return <>{v.join(', ')}</>
  if (typeof v === 'object') return <>{JSON.stringify(v)}</>
  return <>{String(v)}</>
}

/** A print's status as a colored pill. */
export function StatusPill({ status, label = statusLabel(status) }: { status: string; label?: string }) {
  return <span className={`pill tone-${statusTone(status)} px-2.5 py-0.5 text-[12px]`}>{label}</span>
}

/** A row of color swatches. */
export function Swatches({ colors }: { colors: string[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {colors.map((c, i) => (
        <i key={i} className="swatch" style={{ background: c }} title={c} />
      ))}
    </span>
  )
}

/** A table header that sorts by its column, with an arrow on the sorted one. */
export function SortHeader({ label, on, desc, onSort }: { label: string; on: boolean; desc: boolean; onSort: () => void }) {
  return (
    <th aria-sort={on ? (desc ? 'descending' : 'ascending') : undefined}>
      <button className={`inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[11px] font-bold tracking-[0.06em] uppercase ${on ? 'text-accent-ink' : 'text-ink-3 hover:text-ink'}`} onClick={onSort}>
        {label}
        {on && (desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
      </button>
    </th>
  )
}
