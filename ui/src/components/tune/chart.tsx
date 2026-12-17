// What the Tune charts share: the series colours, round axis steps, value formatting, axis labels, legends, and the
// readout under the pointer.
import type { CSSProperties, ReactNode, SVGProps } from 'react'

export const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)', 'var(--series-7)', 'var(--series-8)', 'var(--series-9)']

export function niceStep(raw: number) {
  if (!(raw > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(raw))
  const n = raw / p
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p
}

/** A tick or value: plain for ordinary numbers, scientific for spectra's large powers. */
export function fmtValue(v: number) {
  if (!Number.isFinite(v)) return '—'
  const a = Math.abs(v)
  if (a === 0) return '0'
  if (a >= 1e5 || a < 1e-3) return v.toExponential(1).replace('e+', 'e').replace('-', '−')
  if (a >= 100) return String(Math.round(v)).replace('-', '−')
  return String(Number(v.toFixed(a >= 10 ? 1 : 3))).replace('-', '−')
}

/** A number with its sign: +3.2, −0.4, 0.0. */
export const signed = (v: number, digits: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`

/** The pointer's x across the chart it moves over. */
export const pointerX = (e: { clientX: number; currentTarget: Element }) => e.clientX - e.currentTarget.getBoundingClientRect().left

/** An axis's tick or title, in the charts' small grey figures. */
export const AxisText = (props: SVGProps<SVGTextElement>) => <text fontSize={11} fill="var(--ink-3)" className="num" {...props} />

/** A chart's readout under the pointer. `wrap` lets its lines wrap. */
export function Tip({ style, wrap, children }: { style: CSSProperties; wrap?: boolean; children: ReactNode }) {
  return (
    <div className={`pointer-events-none absolute z-10 rounded-lg bg-surface px-2.5 py-1.5 text-[12px] leading-snug${wrap ? '' : ' whitespace-nowrap'}`} style={{ ...style, boxShadow: 'var(--shadow-overlay)' }}>
      {children}
    </div>
  )
}

/** Where a readout beside `x` goes: right of it in the chart's left half, left of it in the right half. */
export const beside = (x: number, width: number) => (x > width / 2 ? { right: width - x + 12 } : { left: x + 12 })

/** One line of a readout: the series' colour, its value, and its name. */
export function TipRow({ color, value, children }: { color: string; value: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <i className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />
      <b className="num">{value}</b>
      <span className="text-ink-3">{children}</span>
    </div>
  )
}

/** The series' names, each after a swatch of its line, dashed where the line is. */
export function Legend({ items }: { items: { name: string; color: string; dash?: boolean }[] }) {
  return (
    <span className="inline-flex flex-wrap gap-x-3 text-[12px] text-ink-2">
      {items.map((s) => (
        <span key={s.name} className="whitespace-nowrap">
          <i className="mr-1.5 inline-block h-0.5 w-3 rounded-sm align-middle" style={{ background: s.dash ? `repeating-linear-gradient(90deg, ${s.color} 0 3px, transparent 3px 5px)` : s.color }} />
          {s.name}
        </span>
      ))}
    </span>
  )
}
