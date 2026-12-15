// Adds, duplicates, or edits a filament in Valve Oil's filament library. For a Valve Oil filament the operator edited,
// each value that differs from Valve Oil's shows Valve Oil's beside it, and Reset puts Valve Oil's back. A nozzle
// maximum above the printer's limit, its [extruder] max_temp, is kept; the pickers leave such a filament out.
import { useId, useMemo, useState, type ReactNode } from 'react'
import { CancelButton, Dialog, Notice, SectionLabel, Toggle } from '../../ui'
import { draftDifferences, draftOf, draftProblems, fullName, type DraftField, type FilamentDraft, type ValueProblem, type VoFilament } from '../../../state/filament-library-model'
import { t } from '../../../i18n'

export function FilamentEditDialog({ filament, initial, names, vendors, types, maxTemp, busy, onSave, onReset, onClose }: {
  /** The filament edited, or null for a new one. */
  filament: VoFilament | null
  initial: FilamentDraft
  /** The library's display names other than the edited filament's. */
  names: ReadonlySet<string>
  vendors: string[]
  types: string[]
  maxTemp: number | null
  busy: boolean
  onSave: (d: FilamentDraft) => void
  onReset: () => void
  onClose: () => void
}) {
  const [d, setD] = useState<FilamentDraft>({ ...initial })
  const set = <K extends keyof FilamentDraft>(k: K, v: FilamentDraft[K]) => setD((x) => ({ ...x, [k]: v }))
  const num = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v))

  const problems = draftProblems(d, names)
  const valid = Object.keys(problems).length === 0
  const shipped = useMemo(() => (filament?.origin === 'edited' && filament.shipped ? draftOf(filament.shipped.name, filament.shipped.entry) : null), [filament])
  const differs = new Set(shipped ? draftDifferences(d, shipped) : [])
  const beyond = maxTemp != null && d.nozzleMax != null && !problems.nozzleMax && d.nozzleMax > maxTemp

  const problemText = (p: ValueProblem | undefined) =>
    !p ? null
    : p.kind === 'required' ? t('box.filaments.edit.required')
    : p.kind === 'whole' ? t('box.filaments.edit.whole')
    : p.kind === 'at_least' ? t('box.filaments.edit.at_least', { n: p.n })
    : p.kind === 'range' ? t('box.filaments.edit.range', { min: p.min, max: p.max })
    : t('box.filaments.edit.already_listed', { name: p.name })
  const shownValue = (k: DraftField, value: FilamentDraft[DraftField]) =>
    typeof value === 'boolean' ? (value ? t('common.yes') : t('common.no'))
    : value == null ? '–'
    : k.endsWith('Hours') ? `${value} ${t('box.filaments.edit.hours')}`
    : typeof value === 'number' ? `${value} °C`
    : value
  // Valve Oil's value under a field that differs from it.
  const was = (k: DraftField) => (shipped && differs.has(k) ? t('box.filaments.edit.shipped_value', { value: shownValue(k, shipped[k]) }) : undefined)

  const save = () => valid && !busy && onSave({ ...d, vendor: d.vendor.trim(), name: d.name.trim(), type: d.type.trim() })
  const field = (k: DraftField, label: string, input: (id: string) => ReactNode, hint?: string, className?: string) => (
    <Field label={label} error={problemText(problems[k])} hint={was(k) ?? hint} accent={was(k) != null} className={className}>
      {input}
    </Field>
  )

  return (
    <Dialog
      open
      onClose={onClose}
      title={filament ? t('box.slot.edit_filament') : t('box.filaments.edit.add_title')}
      footer={
        <>
          {filament?.origin === 'edited' && (
            <button className="btn mr-auto" disabled={busy} onClick={onReset}>
              {t('box.filaments.reset')}
            </button>
          )}
          <CancelButton onClick={onClose} />
          <button className="btn btn-primary" disabled={!valid || busy} onClick={save}>
            {t('common.save')}
          </button>
        </>
      }
    >
      {filament?.origin === 'edited' && filament.shippedChanged && (
        <Notice tone="info" className="mb-3">
          {t('box.filaments.edit.shipped_changed')}
        </Notice>
      )}
      <form className="grid grid-cols-2 gap-x-3 gap-y-3" onSubmit={(e) => (e.preventDefault(), save())}>
        {field('vendor', t('box.filaments.edit.vendor'), (id) => <ListInput id={id} value={d.vendor} options={vendors} onChange={(v) => set('vendor', v)} />, undefined, 'col-span-2 sm:col-span-1')}
        {field('name', t('box.filaments.edit.filament'), (id) => <input id={id} className="field" spellCheck={false} value={d.name} onChange={(e) => set('name', e.target.value)} />, undefined, 'col-span-2 sm:col-span-1')}
        {field('type', t('box.filaments.edit.type'), (id) => <ListInput id={id} value={d.type} options={types} onChange={(v) => set('type', v)} />, undefined, 'col-span-2 sm:col-span-1')}
        {filament && (
          <Field label="ID" error={null} className="col-span-2 sm:col-span-1">
            {(id) => <input id={id} className="field code" disabled value={filament.id} />}
          </Field>
        )}
        {field('nozzleMin', t('box.filaments.edit.nozzle_min'), (id) => <Unit id={id} value={d.nozzleMin} unit="°C" onChange={(v) => set('nozzleMin', num(v))} />)}
        {field('nozzleMax', t('box.filaments.edit.nozzle_max'), (id) => <Unit id={id} value={d.nozzleMax} unit="°C" onChange={(v) => set('nozzleMax', num(v))} />, maxTemp == null ? undefined : beyond ? t('box.filaments.edit.beyond_nozzle', { max: maxTemp }) : t('box.filaments.edit.nozzle_limit_hint', { max: maxTemp }))}
        {field('boxMax', t('box.filaments.edit.box_max'), (id) => <Unit id={id} value={d.boxMax} unit="°C" onChange={(v) => set('boxMax', num(v))} />, t('box.filaments.edit.box_max_hint'))}
        {field('chamber', t('box.filaments.edit.chamber'), (id) => <Unit id={id} value={d.chamber} unit="°C" onChange={(v) => set('chamber', num(v))} />)}
        <div className="col-span-2 grid gap-1">
          <label className="flex items-center gap-3">
            <Toggle checked={d.support} onChange={(v) => set('support', v)} label={t('box.filaments.edit.support')} />
            <span className="font-medium">{t('box.filaments.edit.support')}</span>
          </label>
          {was('support') && <span className="text-[11.5px] text-accent">{was('support')}</span>}
        </div>
        <SectionLabel className="col-span-2 mt-1">{t('box.filaments.edit.drying')}</SectionLabel>
        {field('boxDryTemp', t('box.filaments.edit.box_dry_temp'), (id) => <Unit id={id} value={d.boxDryTemp} unit="°C" onChange={(v) => set('boxDryTemp', num(v))} />)}
        {field('boxDryHours', t('box.filaments.edit.box_dry_hours'), (id) => <Unit id={id} value={d.boxDryHours} unit={t('box.filaments.edit.hours')} onChange={(v) => set('boxDryHours', num(v))} />)}
        {field('bedDryTemp', t('box.filaments.edit.bed_dry_temp'), (id) => <Unit id={id} value={d.bedDryTemp} unit="°C" onChange={(v) => set('bedDryTemp', num(v))} />)}
        {field('bedDryHours', t('box.filaments.edit.bed_dry_hours'), (id) => <Unit id={id} value={d.bedDryHours} unit={t('box.filaments.edit.hours')} onChange={(v) => set('bedDryHours', num(v))} />)}
        <button type="submit" hidden />
      </form>
      <div className="mt-4 text-[12.5px] text-ink-3">{t('box.filaments.edit.listed_as', { name: fullName(d) })}</div>
    </Dialog>
  )
}

function Field({ label, error, hint, accent, className = '', children }: { label: string; error: string | null; hint?: string; accent?: boolean; className?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className={`grid min-w-0 content-start gap-1 ${className}`}>
      <label htmlFor={id} className="lbl">{label}</label>
      {children(id)}
      {(error || hint) && <span className={`text-[11.5px] ${error ? 'text-bad' : accent ? 'text-accent' : 'text-ink-3'}`}>{error ?? hint}</span>}
    </div>
  )
}

/** A text field that suggests the library's existing values, as Fluidd's combobox does. */
function ListInput({ id, value, options, onChange }: { id: string; value: string; options: string[]; onChange: (v: string) => void }) {
  const list = `${id}-list`
  return (
    <>
      <input id={id} className="field" list={list} spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={list}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  )
}

function Unit({ id, value, unit, onChange }: { id: string; value: number | null; unit: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <input id={id} className="field num pr-9" type="number" inputMode="numeric" min={0} step={1} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[12px] font-semibold text-ink-3">{unit}</span>
    </div>
  )
}
