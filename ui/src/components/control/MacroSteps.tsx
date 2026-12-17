import { useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Clock, Code, Copy, Fan, Flame, House, MessageSquare, MoveHorizontal, Move3d, Plus, PowerOff, Repeat, Sparkles, ClipboardPaste, Trash2, Zap } from 'lucide-react'
import { Choices, MenuButton, Notice, Toggle } from '../ui'
import { usePrinter } from '../../state/printer'
import { useGcodeHelp } from '../console/store'
import { movesBeforeHome, newStep, outOfRange, type Axis, type Limits, type Step, type StepKind } from './user-macros'
import { t, type MessageKey } from '../../i18n'

const KINDS: { kind: StepKind; icon: ReactNode }[] = [
  { kind: 'home', icon: <House size={15} /> },
  { kind: 'move', icon: <Move3d size={15} /> },
  { kind: 'sweep', icon: <MoveHorizontal size={15} /> },
  { kind: 'repeat', icon: <Repeat size={15} /> },
  { kind: 'wait', icon: <Clock size={15} /> },
  { kind: 'heat', icon: <Flame size={15} /> },
  { kind: 'fan', icon: <Fan size={15} /> },
  { kind: 'message', icon: <MessageSquare size={15} /> },
  { kind: 'macro', icon: <Zap size={15} /> },
  { kind: 'gcode', icon: <Code size={15} /> },
  { kind: 'motors_off', icon: <PowerOff size={15} /> },
]
const icon = (kind: StepKind) => KINDS.find((k) => k.kind === kind)!.icon
const kindLabel = (kind: StepKind) => t(`control.macro_steps.kind.${kind}` as MessageKey)

/** The steps of a macro built without writing G-code, with a step menu to add more. */
export function StepsEditor({ steps, limits, onChange, onExample, onPaste }: { steps: Step[]; limits: Limits; onChange: (steps: Step[]) => void; onExample?: () => void; onPaste: () => void }) {
  if (!steps.length)
    return (
      <div className="grid justify-items-center gap-3 rounded-[14px] border border-dashed border-line-strong px-5 py-10 text-center">
        <div className="text-ink-2">{t('control.macro_steps.empty')}</div>
        <div className="flex flex-wrap justify-center gap-2">
          <AddStep limits={limits} onAdd={(s) => onChange([s])} primary />
          {onExample && (
            <button className="btn" onClick={onExample}>
              <Sparkles size={14} /> {t('control.macro_steps.example')}
            </button>
          )}
          <button className="btn" onClick={onPaste}>
            <ClipboardPaste size={14} /> {t('control.macro_steps.paste')}
          </button>
        </div>
      </div>
    )
  return (
    <div className="grid gap-2.5">
      {movesBeforeHome(steps) && (
        <Notice tone="warn">
          {t('control.macro_steps.home_first')}{' '}
          <button className="border-0 bg-transparent p-0 font-semibold text-accent-ink" onClick={() => onChange([{ kind: 'home', axes: 'all' }, ...steps])}>
            {t('control.macro_steps.add_home')}
          </button>
        </Notice>
      )}
      <StepList steps={steps} limits={limits} onChange={onChange} />
      <div>
        <AddStep limits={limits} onAdd={(s) => onChange([...steps, s])} />
      </div>
    </div>
  )
}

function AddStep({ limits, onAdd, nested, primary }: { limits: Limits; onAdd: (s: Step) => void; nested?: boolean; primary?: boolean }) {
  return (
    <MenuButton
      align="left"
      className={`btn ${primary ? 'btn-primary' : nested ? 'btn-sm' : ''}`}
      label={t('control.macro_steps.add')}
      button={<><Plus size={14} /> {t('control.macro_steps.add')}</>}
      items={KINDS.filter((k) => !(nested && k.kind === 'repeat')).map(({ kind, icon }) => ({
        label: kindLabel(kind),
        icon,
        onSelect: () => onAdd(newStep(kind, limits)),
      }))}
    />
  )
}

function StepList({ steps, limits, onChange, nested }: { steps: Step[]; limits: Limits; onChange: (steps: Step[]) => void; nested?: boolean }) {
  const set = (i: number, s: Step) => onChange(steps.map((x, j) => (j === i ? s : x)))
  const move = (i: number, by: number) => {
    const next = [...steps]
    const [s] = next.splice(i, 1)
    next.splice(i + by, 0, s)
    onChange(next)
  }
  return (
    <ol className="m-0 grid list-none gap-2.5 p-0">
      {steps.map((s, i) => (
        <li key={i}>
          <StepCard
            index={i}
            step={s}
            limits={limits}
            nested={nested}
            onChange={(x) => set(i, x)}
            onUp={i > 0 ? () => move(i, -1) : undefined}
            onDown={i < steps.length - 1 ? () => move(i, 1) : undefined}
            onCopy={() => onChange([...steps.slice(0, i + 1), structuredClone(s), ...steps.slice(i + 1)])}
            onRemove={() => onChange(steps.filter((_, j) => j !== i))}
          />
        </li>
      ))}
    </ol>
  )
}

function StepCard({ index, step, limits, nested, onChange, onUp, onDown, onCopy, onRemove }: { index: number; step: Step; limits: Limits; nested?: boolean; onChange: (s: Step) => void; onUp?: () => void; onDown?: () => void; onCopy: () => void; onRemove: () => void }) {
  const label = kindLabel(step.kind)
  return (
    <section className={`rounded-[14px] p-3 ${nested ? 'bg-inset' : 'bg-surface shadow-[var(--shadow-card)]'}`}>
      <div className="flex items-center gap-2">
        <span className="grid h-6 min-w-6 place-items-center rounded-md bg-inset px-1 text-[12px] font-bold text-ink-3">{index + 1}</span>
        <span className="text-accent-ink">{icon(step.kind)}</span>
        <span className="font-semibold">{label}</span>
        <span className="ml-auto flex">
          {onUp && <button className="iconbtn h-7 w-7" aria-label={t('control.macro_steps.up', { n: index + 1 })} onClick={onUp}><ArrowUp size={14} /></button>}
          {onDown && <button className="iconbtn h-7 w-7" aria-label={t('control.macro_steps.down', { n: index + 1 })} onClick={onDown}><ArrowDown size={14} /></button>}
          <button className="iconbtn h-7 w-7" aria-label={t('control.macro_steps.copy', { n: index + 1 })} onClick={onCopy}><Copy size={14} /></button>
          <button className="iconbtn h-7 w-7" aria-label={t('control.macro_steps.remove', { n: index + 1 })} onClick={onRemove}><Trash2 size={14} /></button>
        </span>
      </div>
      <StepFields step={step} limits={limits} onChange={onChange} />
    </section>
  )
}

const row = 'mt-2.5 flex flex-wrap items-end gap-x-3 gap-y-2'

function StepFields({ step, limits, onChange }: { step: Step; limits: Limits; onChange: (s: Step) => void }) {
  const chamber = usePrinter((s) => s.objects.includes('heater_generic chamber'))
  const outside = outOfRange(step, limits)
  const travel = (axis: Axis) => t('control.macro_steps.outside', { axis, min: limits[axis].min, max: limits[axis].max })
  switch (step.kind) {
    case 'home':
      return (
        <div className={row}>
          <Choices value={step.axes} onChange={(axes) => onChange({ ...step, axes })} options={[{ value: 'all', label: t('control.macro_steps.axes_all') }, { value: 'xy', label: t('control.macro_steps.axes_xy') }, { value: 'z', label: 'Z' /* i18n-ignore */ }]} />
        </div>
      )
    case 'move':
      return (
        <>
          <div className={row}>
            {(['x', 'y', 'z'] as const).map((a) => (
              <Num key={a} label={a.toUpperCase()} unit="mm" value={step[a]} optional warn={outside.includes(a)} onChange={(v) => onChange({ ...step, [a]: v })} />
            ))}
            <Num label={t('control.macro_steps.speed')} unit="mm/s" value={step.speed} min={1} onChange={(v) => onChange({ ...step, speed: v ?? step.speed })} />
          </div>
          {outside.map((a) => (
            <Hint key={a}>{travel(a.toUpperCase() as Axis)}</Hint>
          ))}
        </>
      )
    case 'sweep':
      return (
        <>
          <div className={row}>
            <Labeled label={t('control.macro_steps.axis')}>
              <Choices
                value={step.axis}
                onChange={(axis) => onChange({ ...step, axis, from: Math.ceil(limits[axis].min + 10), to: Math.floor(limits[axis].max - 10), speed: axis === 'Z' ? 10 : step.axis === 'Z' ? 100 : step.speed })}
                options={(['X', 'Y', 'Z'] as const).map((a) => ({ value: a, label: a }))}
              />
            </Labeled>
            <Num label={t('control.macro_steps.from')} unit="mm" value={step.from} warn={outside.includes('from')} onChange={(v) => onChange({ ...step, from: v ?? step.from })} />
            <Num label={t('control.macro_steps.to')} unit="mm" value={step.to} warn={outside.includes('to')} onChange={(v) => onChange({ ...step, to: v ?? step.to })} />
            <Num label={t('control.macro_steps.times')} value={step.times} min={1} whole onChange={(v) => onChange({ ...step, times: v ?? step.times })} />
            <Num label={t('control.macro_steps.speed')} unit="mm/s" value={step.speed} min={1} onChange={(v) => onChange({ ...step, speed: v ?? step.speed })} />
          </div>
          {outside.length > 0 && <Hint>{travel(step.axis)}</Hint>}
        </>
      )
    case 'repeat':
      return (
        <>
          <div className={row}>
            <Num label={t('control.macro_steps.times')} value={step.times} min={1} whole onChange={(v) => onChange({ ...step, times: v ?? step.times })} />
          </div>
          <div className="mt-2.5 grid gap-2 border-l-2 border-line pl-3">
            {step.steps.length > 0 && <StepList steps={step.steps} limits={limits} nested onChange={(steps) => onChange({ ...step, steps })} />}
            <div>
              <AddStep limits={limits} nested onAdd={(s) => onChange({ ...step, steps: [...step.steps, s] })} />
            </div>
          </div>
        </>
      )
    case 'wait':
      return (
        <div className={row}>
          <Num label={t('control.macro_steps.seconds')} unit="s" value={step.seconds} min={0} onChange={(v) => onChange({ ...step, seconds: v ?? step.seconds })} />
        </div>
      )
    case 'heat':
      return (
        <div className={row}>
          <Choices
            value={step.heater}
            onChange={(heater) => onChange({ ...step, heater })}
            options={[
              { value: 'extruder' as const, label: t('control.macro_steps.nozzle') },
              { value: 'heater_bed' as const, label: t('control.macro_steps.bed') },
              ...(chamber || step.heater === 'chamber' ? [{ value: 'chamber' as const, label: t('common.chamber') }] : []),
            ]}
          />
          <Num label={t('control.macro_steps.target')} unit="°C" value={step.target} min={0} onChange={(v) => onChange({ ...step, target: v ?? step.target })} />
          <label className="flex items-center gap-2 pb-1.5 text-[13px] text-ink-2">
            <Toggle checked={step.wait} label={t('control.macro_steps.wait_heat')} onChange={(wait) => onChange({ ...step, wait })} />
            {t('control.macro_steps.wait_heat')}
          </label>
        </div>
      )
    case 'fan':
      return (
        <div className={row}>
          <Num label={t('control.macro_steps.speed')} unit="%" value={step.percent} min={0} max={100} whole onChange={(v) => onChange({ ...step, percent: v ?? step.percent })} />
        </div>
      )
    case 'message':
      return (
        <div className={row}>
          <input className="field min-w-0 flex-1" aria-label={t('control.macro_steps.kind.message')} placeholder={t('control.macro_steps.message_placeholder')} value={step.text} onChange={(e) => onChange({ ...step, text: e.target.value })} />
        </div>
      )
    case 'macro':
      return <MacroStepFields step={step} onChange={onChange} />
    case 'gcode':
      return (
        <div className={row}>
          <textarea className="field code min-h-[76px] min-w-0 flex-1 resize-y" aria-label={t('control.macro_steps.kind.gcode')} spellCheck={false} placeholder={'M400\nM117 Done' /* i18n-ignore */} value={step.text} onChange={(e) => onChange({ ...step, text: e.target.value })} />
        </div>
      )
    case 'motors_off':
      return null
  }
}

function MacroStepFields({ step, onChange }: { step: Extract<Step, { kind: 'macro' }>; onChange: (s: Step) => void }) {
  const { names } = useGcodeHelp()
  const [list] = useState(() => `vo-macro-step-${Math.random().toString(36).slice(2)}`)
  return (
    <div className={row}>
      <Labeled label={t('control.macro_steps.command')}>
        <input className="field code w-[220px]!" list={list} spellCheck={false} value={step.name} onChange={(e) => onChange({ ...step, name: e.target.value.toUpperCase() })} />
        <datalist id={list}>
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </Labeled>
      <Labeled label={t('control.macro_steps.params')} grow>
        <input className="field code" spellCheck={false} placeholder={'SPEED=100' /* i18n-ignore */} value={step.params} onChange={(e) => onChange({ ...step, params: e.target.value })} />
      </Labeled>
    </div>
  )
}

function Labeled({ label, children, grow }: { label: string; children: ReactNode; grow?: boolean }) {
  return (
    <label className={`grid gap-1 ${grow ? 'min-w-[160px] flex-1' : ''}`}>
      <span className="lbl">{label}</span>
      {children}
    </label>
  )
}

function Hint({ children }: { children: ReactNode }) {
  return <div className="mt-1.5 text-[12.5px] text-warn">{children}</div>
}

/**
 * A number field that takes each valid number as it's typed, so the G-code beside it follows. `optional` leaves it
 * blank for "stays where it is".
 */
function Num({ label, unit, value, onChange, optional, min, max, whole, warn }: { label: string; unit?: string; value: number | null; onChange: (v: number | null) => void; optional?: boolean; min?: number; max?: number; whole?: boolean; warn?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value == null ? '' : String(value))
  const valid = (text: string) => {
    if (!text.trim()) return !!optional
    const v = Number(text)
    return Number.isFinite(v) && !(min != null && v < min) && !(max != null && v > max) && !(whole && !Number.isInteger(v))
  }
  const bad = draft != null && !valid(draft)
  const take = (text: string) => {
    setDraft(text)
    if (valid(text)) onChange(text.trim() ? Number(text) : null)
  }
  // A number the step can't take is marked while it's typed, and the field goes back to the last good one after.
  const range = t('control.macro_steps.invalid', { min: min ?? '−∞', max: max ?? '∞' }) // i18n-ignore
  return (
    <label className="grid gap-1">
      <span className="lbl">{label}</span>
      <span className="relative">
        <input
          className={`field num ${unit && unit.length > 2 ? 'w-[118px]! pr-12!' : 'w-[104px]! pr-10!'} text-right ${warn || bad ? 'text-warn shadow-[inset_0_0_0_1.5px_var(--warn)]!' : ''}`}
          inputMode="decimal"
          aria-invalid={bad || warn}
          title={bad ? range : undefined}
          placeholder={optional ? t('control.macro_steps.stays') : undefined}
          value={shown}
          onChange={(e) => take(e.target.value)}
          onBlur={() => setDraft(null)}
        />
        {unit && <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11.5px] text-ink-3">{unit}</span>}
      </span>
    </label>
  )
}

