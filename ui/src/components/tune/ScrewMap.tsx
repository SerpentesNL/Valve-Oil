// The bed from above with a screw in each corner, for Tune → Bed's bed screws check and Klipper's by-hand helper. The
// VO screen draws the same map (rust/crates/vo-screen, Settings → Calibration → Bed screws).
import type { ReactNode } from 'react'
import { Anchor, Check, Hand } from 'lucide-react'
import { usePrinter } from '../../state/printer'
import { formatOffset, formatTurn, type BedScrew } from './calibrate'
import { useWidth } from './common'
import { t } from '../../i18n'

type Tone = 'good' | 'warn' | 'muted' | 'accent'
const STROKE: Record<Tone, string> = { good: 'var(--green)', warn: 'var(--orange)', muted: 'var(--ink-3)', accent: 'var(--accent)' }

/** A screw head from above: the arc runs from 12 o'clock as far as the screw turns, its arrow the way it turns. */
function Dial({ minutes, sign, tone, size, children }: { minutes?: number; sign?: 'CW' | 'CCW' | null; tone: Tone; size: number; children?: ReactNode }) {
  const r = size / 2 - 6
  const c = size / 2
  const turns = minutes != null ? Math.floor(minutes / 60) : 0
  const f = minutes != null ? (minutes % 60) / 60 : 0
  const dir = sign === 'CCW' ? -1 : 1
  const end = -Math.PI / 2 + dir * f * 2 * Math.PI
  const ex = c + r * Math.cos(end)
  const ey = c + r * Math.sin(end)
  const arc = f > 0 ? `M ${c} ${c - r} A ${r} ${r} 0 ${f > 0.5 ? 1 : 0} ${dir > 0 ? 1 : 0} ${ex} ${ey}` : ''
  // The arrowhead points along the arc's tangent at its end.
  const tx = -Math.sin(end) * dir
  const ty = Math.cos(end) * dir
  const nx = Math.cos(end)
  const ny = Math.sin(end)
  const head = `${ex + tx * 7},${ey + ty * 7} ${ex - tx * 3 + nx * 6},${ey - ty * 3 + ny * 6} ${ex - tx * 3 - nx * 6},${ey - ty * 3 - ny * 6}`
  return (
    <div className="relative grid flex-none place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0" aria-hidden>
        <circle cx={c} cy={c} r={r} fill="var(--surface)" stroke={turns ? STROKE[tone] : 'var(--line-strong)'} strokeWidth={6} opacity={turns ? 0.45 : 1} />
        {[0, 1, 2, 3].map((q) => (
          <line key={q} x1={c} y1={c - r - 3} x2={c} y2={c - r + 3} stroke="var(--ink-3)" strokeWidth={1.5} transform={`rotate(${q * 90} ${c} ${c})`} />
        ))}
        {arc && <path d={arc} fill="none" stroke={STROKE[tone]} strokeWidth={6} strokeLinecap="round" />}
        {arc && <polygon points={head} fill={STROKE[tone]} />}
      </svg>
      <div className="relative grid place-items-center">{children}</div>
    </div>
  )
}

/** What a screw shows on the map. */
export type ScrewState =
  | { kind: 'idle' }
  | { kind: 'waiting' }
  | { kind: 'probing' }
  | { kind: 'probed' }
  | { kind: 'base' }
  | { kind: 'turn'; minutes: number; sign: 'CW' | 'CCW' | null; level: boolean; offset: number | null }
  | { kind: 'here' }
  | { kind: 'accepted' }

const Dot = () => <span className="h-2.5 w-2.5 rounded-full bg-ink-3" />

/** The accent ring of the screw the printer is at. */
const Ringed = ({ children }: { children: ReactNode }) => <div className="rounded-full shadow-[0_0_0_3px_var(--accent),0_0_0_9px_var(--accent-tint)]">{children}</div>

function ScrewCell({ name, state, right, compact }: { name: string; state: ScrewState; right: boolean; compact: boolean }) {
  const size = compact ? 50 : 64
  const icon = compact ? 20 : 24
  const big = compact ? 'text-[19px]' : 'text-[24px]'
  let dial: ReactNode
  let line1: ReactNode = null
  let line2: ReactNode = null
  switch (state.kind) {
    case 'idle':
      dial = <Dial tone="muted" size={size}><Dot /></Dial>
      break
    case 'waiting':
      dial = <Dial tone="muted" size={size}><Dot /></Dial>
      line1 = <span className="text-[12.5px] text-ink-3">{t('tune.calibrate.waiting')}</span>
      break
    case 'probing':
      dial = <Ringed><Dial tone="accent" size={size}><span className="h-3 w-3 rounded-full bg-accent" /></Dial></Ringed>
      line1 = <span className="text-[12.5px] font-semibold text-accent-ink">{t('tune.calibrate.probing')}</span>
      break
    case 'probed':
      dial = <Dial tone="muted" size={size}><Check size={icon - 2} className="text-ink-2" /></Dial>
      line1 = <span className="text-[12.5px] text-ink-3">{t('tune.calibrate.probed')}</span>
      break
    case 'base':
      dial = <Dial tone="muted" size={size}><Anchor size={icon - 2} className="text-ink-2" /></Dial>
      line1 = <span className={`${big} leading-tight font-bold text-ink-2`}>{t('tune.calibrate.base')}</span>
      line2 = <span className="text-[12.5px] text-ink-3">{t('tune.calibrate.dont_turn')}</span>
      break
    case 'turn':
      dial = state.level ? (
        <Dial tone="good" size={size}><Check size={icon} className="text-good" /></Dial>
      ) : (
        <Dial tone="warn" size={size} minutes={state.minutes} sign={state.sign} />
      )
      line1 = <span className={`num ${big} leading-tight font-bold ${state.level ? 'text-good' : ''}`}>{formatTurn(state.minutes)}</span>
      line2 = (
        <span className="text-[12.5px] leading-tight text-ink-2">
          {state.level ? t('tune.calibrate.level') : state.sign === 'CCW' ? t('tune.calibrate.counterclockwise') : t('tune.calibrate.clockwise')}
          {/* i18n-ignore: a height in mm */}
          {state.offset != null && <span className="num block text-ink-3">{`${formatOffset(state.offset)} mm`}</span>}
        </span>
      )
      break
    case 'here':
      dial = <Ringed><Dial tone="accent" size={size}><Hand size={icon - 2} className="text-accent-ink" /></Dial></Ringed>
      line1 = <span className="text-[12.5px] font-semibold text-accent-ink">{t('tune.calibrate.nozzle_here')}</span>
      break
    case 'accepted':
      dial = <Dial tone="good" size={size}><Check size={icon} className="text-good" /></Dial>
      line1 = <span className="text-[12.5px] font-semibold text-good">{t('tune.calibrate.accepted')}</span>
      break
  }
  return (
    <div className={`flex items-center gap-2.5 ${right ? 'flex-row-reverse text-right' : ''}`}>
      {dial}
      <div className="flex min-w-0 flex-col">
        <span className="text-[13.5px] leading-tight font-semibold text-ink-2">{name}</span>
        {line1}
        {line2}
      </div>
    </div>
  )
}

/** The bed from above, front at the bottom, each screw in the corner of its quarter of the bed. */
export function ScrewMap({ screws, state }: { screws: BedScrew[]; state: (index: number) => ScrewState }) {
  const [min, max] = usePrinter((s) => [s.status.toolhead?.axis_minimum, s.status.toolhead?.axis_maximum] as const)
  const [ref, width] = useWidth<HTMLDivElement>()
  const minX = Math.max(0, (min as number[] | undefined)?.[0] ?? 0)
  const minY = Math.max(0, (min as number[] | undefined)?.[1] ?? 0)
  const maxX = (max as number[] | undefined)?.[0] ?? Math.max(0, ...screws.map((s) => s.x)) + 30
  const maxY = (max as number[] | undefined)?.[1] ?? Math.max(0, ...screws.map((s) => s.y)) + 30
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2
  const compact = width < 400
  return (
    <div className="flex flex-col">
      <div ref={ref} className="relative w-full rounded-xl border border-line-strong bg-inset" style={{ aspectRatio: `${maxX - minX || 1} / ${maxY - minY || 1}` }}>
        <div className="absolute inset-0 rounded-xl opacity-40" style={{ backgroundImage: 'linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)', backgroundSize: '40px 40px' }} />
        {screws.map((s, i) => {
          const right = s.x > midX
          const rear = s.y > midY
          return (
            <div key={s.key} className={`absolute ${compact ? 'm-2.5' : 'm-4'} ${rear ? 'top-0' : 'bottom-0'} ${right ? 'right-0' : 'left-0'}`}>
              <ScrewCell name={s.name} state={state(i)} right={right} compact={compact} />
            </div>
          )
        })}
      </div>
      <div className="pt-1 text-center text-[10.5px] font-semibold tracking-wider text-ink-3 uppercase">{t('tune.calibrate.front')}</div>
    </div>
  )
}
