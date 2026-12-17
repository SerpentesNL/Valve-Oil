import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Eye, EyeOff, Pencil, Plus, Settings2, Trash2, X } from 'lucide-react'
import { CancelButton, Card, Dialog, Empty, Notice, Toggle, confirm, prompt } from '../ui'
import { attempt } from '../toast'
import { ResetButton, ColorInput, send } from './common'
import { useJobActive, usePrinting } from '../../state/job'
import { useUserMacroFile, useUserMacrosAvailable, useUserMacrosStatus } from '../../state/user-macros'
import { href } from '../../lib/router'
import { gcodeCommandBuilder } from './gcode'
import { addCategory, categoriesOf, listMacros, macroGroups, macroParams, MACROS_KEY, removeCategory, renameCategory, saveMacros, UNCATEGORIZED, type Macro, type MacrosDb } from './macro-settings'
import { runGcode, useKlippyReady, usePrinter } from '../../state/printer'
import { FLUIDD, useDbItem } from '../../state/database'
import { t } from '../../i18n'

export function useMacrosDb() {
  const [db, setDb, loaded] = useDbItem<MacrosDb>(FLUIDD, MACROS_KEY, {})
  const save = (next: MacrosDb) => attempt(() => setDb(next))
  return { db, save, loaded }
}

/** The macros to show. The operator's own are left out while a print runs or is paused, as the printer refuses them. */
export function useMacros(db: MacrosDb) {
  const objects = usePrinter((s) => s.objects)
  const settings = usePrinter((s) => s.settings)
  const status = useUserMacrosStatus()
  const file = useUserMacroFile()
  const active = useJobActive()
  return useMemo(() => {
    const user = status && status.macros.map((m) => ({ ...m, gcode: file.macros.find((f) => f.name.toLowerCase() === m.name.toLowerCase())?.gcode }))
    const macros = listMacros(objects, settings, db, user)
    return active ? macros.filter((m) => !m.user) : macros
  }, [objects, settings, db, status, file, active])
}

/** The operator's macros Klipper couldn't load, each with what stopped it and a way to fix it. */
function UserMacroErrors() {
  const status = useUserMacrosStatus()
  if (!status?.errors.length) return null
  return (
    <div className="grid gap-2">
      {status.errors.map((e) => (
        <Notice key={e.name} tone="bad">
          <span className="code font-semibold">{e.name}</span> {t('control.macros.not_loaded', { message: e.message })}{' '}
          <a className="font-semibold text-accent-ink" href={href('control', 'macros', 'edit', e.name)}>
            {t('control.macros.edit')}
          </a>
        </Notice>
      ))}
    </div>
  )
}

/** The Macros tab: Fluidd's macros card, by category, with the same settings as Fluidd. */
export function MacrosTab() {
  const { db, save, loaded } = useMacrosDb()
  const macros = useMacros(db)
  const groups = macroGroups(macros, db)
  const expanded = db.expanded ?? [0]
  const toggle = (i: number) => save({ ...db, expanded: expanded.includes(i) ? expanded.filter((x) => x !== i) : [...expanded, i].sort((a, b) => a - b) })
  if (!loaded) return null
  return (
    <div className="grid grid-cols-1 gap-3.5">
      <UserMacroErrors />
      {groups.length === 0 && <Empty>{macros.length ? t('control.macros.all_hidden') : t('control.macros.none')}</Empty>}
      {groups.map((g, i) => {
        const open = expanded.includes(i)
        return (
          <Card key={g.id}>
            <button type="button" className="flex w-full items-center gap-2 border-0 bg-transparent p-0 text-left text-ink" onClick={() => toggle(i)} aria-expanded={open}>
              {open ? <ChevronDown size={16} className="text-ink-3" /> : <ChevronRight size={16} className="text-ink-3" />}
              <span className="text-[14px] font-bold">{g.name ?? t('control.macros.uncategorized')}</span>
              <span className="chip">{g.macros.length}</span>
            </button>
            {open && (
              <div className="mt-3 flex flex-wrap gap-2">
                {g.macros.map((m) => (
                  <MacroButton key={m.name} macro={m} editable />
                ))}
              </div>
            )}
          </Card>
        )
      })}
    </div>
  )
}

/** New macro and Organize, beside the tabs and on Home's macros card. */
export function MacrosActions() {
  const [open, setOpen] = useState(false)
  // The printer refuses a save during a print, and the operator's macros aren't shown then.
  const available = useUserMacrosAvailable()
  const jobActive = useJobActive()
  const canAdd = available && !jobActive
  return (
    <span className="inline-flex flex-wrap items-center gap-2.5">
      {canAdd && (
        <a className="btn btn-sm" href={href('control', 'macros', 'new')}>
          <Plus size={13} /> {t('control.macros.new')}
        </a>
      )}
      <button className="btn btn-sm" onClick={() => setOpen(true)}>
        <Settings2 size={13} /> {t('control.macros.organize')}
      </button>
      {open && <OrganizeDialog onClose={() => setOpen(false)} />}
    </span>
  )
}

/** A macro's button, with its parameters beside it when it has any, and with `editable`, Edit for the operator's own. */
export function MacroButton({ macro, editable }: { macro: Macro; editable?: boolean }) {
  const printing = usePrinting()
  const ready = useKlippyReady()
  const [params, setParams] = useState(false)
  const fields = macroParams(macro)
  const disabled = (macro.disabledWhilePrinting && printing) || !ready
  const style = macro.color ? { boxShadow: `inset 4px 0 0 ${macro.color}, var(--shadow-btn)` } : undefined
  const edit = editable && macro.user
  return (
    <div className="inline-flex max-w-full min-w-0" title={macro.description}>
      <button className={`btn min-w-0 break-all whitespace-normal ${fields.length || edit ? 'rounded-r-none' : ''}`} style={style} disabled={disabled} onClick={() => send(macro.name.toUpperCase())}>
        {macro.alias || macro.name}
      </button>
      {fields.length > 0 && (
        <button className={`btn rounded-l-none border-l border-line px-2! ${edit ? 'rounded-r-none' : ''}`} disabled={disabled} onClick={() => setParams(true)} aria-label={t('control.macros.with_parameters', { name: macro.name })} title={t('control.macros.parameters')}>
          <ChevronDown size={14} />
        </button>
      )}
      {edit && (
        <a className="btn rounded-l-none border-l border-line px-2!" href={href('control', 'macros', 'edit', macro.name)} aria-label={t('control.macros.edit_named', { name: macro.name })} title={t('control.macros.edit')}>
          <Pencil size={13} />
        </a>
      )}
      {params && <ParamsDialog macro={macro} onClose={() => setParams(false)} />}
    </div>
  )
}

function ParamsDialog({ macro, onClose }: { macro: Macro; onClose: () => void }) {
  const ready = useKlippyReady()
  const fields = macroParams(macro)
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.name, f.value])))
  const command = gcodeCommandBuilder(macro.name, values)
  const run = () => {
    // The parameters are the operator's text, or the macro's own defaults: sent as shown, as the console sends.
    attempt(() => runGcode(command, { typed: true }))
    onClose()
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={macro.alias || macro.name}
      footer={
        <>
          <CancelButton onClick={onClose} />
          <button className="btn btn-primary" disabled={!ready} onClick={run}>
            {t('control.macros.send')}
          </button>
        </>
      }
    >
      {macro.description && <div className="mb-3 text-ink-2">{macro.description}</div>}
      <form
        className="grid gap-2.5 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
      >
        {fields.map((f) => (
          <label key={f.name} className="grid gap-1">
            <span className="lbl flex justify-between">
              <span className="code">{f.name}</span>
              {values[f.name] !== f.value && (
                <ResetButton onClick={() => setValues((v) => ({ ...v, [f.name]: f.value }))}>
                  {t('common.reset')}
                </ResetButton>
              )}
            </span>
            <input className="field code" spellCheck={false} value={values[f.name]} placeholder={f.value} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} onFocus={(e) => e.target.select()} />
          </label>
        ))}
        <button type="submit" hidden />
      </form>
      <div className="code mt-3 rounded-lg bg-inset px-3 py-2 text-[12px] break-all text-ink-2">{command}</div>
    </Dialog>
  )
}

/** Fluidd's macro settings: categories, and each macro's visibility, alias, color, category, and print lock. */
function OrganizeDialog({ onClose }: { onClose: () => void }) {
  const { db, save } = useMacrosDb()
  const macros = useMacros(db)
  const categories = categoriesOf(db)
  const [filter, setFilter] = useState('')
  const [category, setCategory] = useState<string>('all')
  const shown = macros.filter((m) => (category === 'all' || m.categoryId === category) && (!filter || `${m.name} ${m.alias} ${m.description ?? ''}`.toLowerCase().includes(filter.toLowerCase())))
  const update = (m: Macro, change: Partial<Macro>) => save(saveMacros(db, [{ ...m, ...change }]))
  const setAll = (visible: boolean) => save(saveMacros(db, shown.map((m) => ({ ...m, visible }))))
  const count = (id: string) => macros.filter((m) => m.categoryId === id).length
  return (
    <Dialog open onClose={onClose} title={t('control.macros.organize_title')} size="full">
      <div className="grid gap-4">
        <section className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="section-label mr-auto">{t('control.macros.categories')}</span>
            <button
              className="btn btn-sm"
              onClick={async () => {
                const name = await prompt({ title: t('control.macros.add_category'), input: { label: t('control.macros.name'), value: '' }, confirm: t('common.add') })
                if (name) save(addCategory(db, name))
              }}
            >
              <Plus size={13} /> {t('control.macros.add_category')}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button className={`choice ${category === 'all' ? 'on' : ''}`} aria-pressed={category === 'all'} onClick={() => setCategory('all')}>
              {t('control.macros.all')} <span className="text-ink-3">{macros.length}</span>
            </button>
            {categories.map((c) => (
              <span key={c.id} className={`choice gap-1! pr-1.5! ${category === c.id ? 'on' : ''}`}>
                <button type="button" className="border-0 bg-transparent p-0 font-[inherit] text-inherit" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
                  {c.name} <span className="text-ink-3">{count(c.id)}</span>
                </button>
                <button
                  type="button"
                  className="iconbtn h-6 w-6"
                  aria-label={t('control.macros.rename_named', { name: c.name })}
                  onClick={async () => {
                    const name = await prompt({ title: t('control.macros.rename_category'), input: { label: t('control.macros.name'), value: c.name }, confirm: t('common.rename') })
                    if (name) save(renameCategory(db, c.id, name))
                  }}
                >
                  <Pencil size={12} />
                </button>
                <button
                  type="button"
                  className="iconbtn h-6 w-6"
                  aria-label={t('control.macros.remove_named', { name: c.name })}
                  onClick={async () => {
                    if (await confirm({ title: t('control.macros.remove_title', { name: c.name }), body: t('control.macros.remove_body'), confirm: t('common.remove'), danger: true })) {
                      if (category === c.id) setCategory('all')
                      save(removeCategory(db, c.id))
                    }
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </span>
            ))}
            <button className={`choice ${category === UNCATEGORIZED ? 'on' : ''}`} aria-pressed={category === UNCATEGORIZED} onClick={() => setCategory(UNCATEGORIZED)}>
              {t('control.macros.uncategorized')} <span className="text-ink-3">{count(UNCATEGORIZED)}</span>
            </button>
          </div>
        </section>
        <section className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <input className="field max-w-[280px] flex-1" placeholder={t('control.macros.find')} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t('control.macros.find')} />
            <div className="flex-1" />
            <button className="btn btn-sm" disabled={!shown.length} onClick={() => setAll(true)}>
              <Eye size={13} /> {t('control.macros.show_all')}
            </button>
            <button className="btn btn-sm" disabled={!shown.length} onClick={() => setAll(false)}>
              <EyeOff size={13} /> {t('control.macros.hide_all')}
            </button>
          </div>
          {shown.length === 0 && <Empty>{t('control.macros.no_match')}</Empty>}
          <div className="grid">
            {shown.map((m) => (
              <MacroSettingsRow key={m.name} macro={m} categories={categories} onChange={(c) => update(m, c)} />
            ))}
          </div>
        </section>
      </div>
    </Dialog>
  )
}

function MacroSettingsRow({ macro, categories, onChange }: { macro: Macro; categories: { id: string; name: string }[]; onChange: (c: Partial<Macro>) => void }) {
  const [alias, setAlias] = useState<string | null>(null)
  const commitAlias = () => {
    if (alias != null && alias !== macro.alias) onChange({ alias: alias.trim() })
    setAlias(null)
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2.5 last:border-b-0">
      <Toggle label={t('control.macros.show_named', { name: macro.name })} checked={macro.visible} onChange={(visible) => onChange({ visible })} />
      <div className="min-w-[180px] flex-1">
        <div className={`code font-semibold break-all ${macro.visible ? '' : 'text-ink-3'}`}>
          {macro.name}
        </div>
        {macro.description && <div className="text-[12px] text-ink-3">{macro.description}</div>}
      </div>
      <input
        className="field w-[150px]! py-1!"
        placeholder={t('control.macros.alias')}
        aria-label={t('control.macros.alias_for', { name: macro.name })}
        value={alias ?? macro.alias}
        onChange={(e) => setAlias(e.target.value)}
        onBlur={commitAlias}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <select className="field w-[150px]! py-1!" aria-label={t('control.macros.category_for', { name: macro.name })} value={macro.categoryId} onChange={(e) => onChange({ categoryId: e.target.value })}>
        <option value={UNCATEGORIZED}>{t('control.macros.uncategorized')}</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <span className="inline-flex items-center gap-1">
        <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-md shadow-[inset_0_0_0_1px_var(--line-strong)]" style={{ background: macro.color || 'transparent' }} title={t('common.color')}>
          <ColorInput value={macro.color || '#f2b05a'} onPick={(color) => onChange({ color })} label={t('control.macros.color_for', { name: macro.name })} />
        </label>
        {macro.color && (
          <button className="iconbtn h-6 w-6" aria-label={t('control.macros.clear_color')} onClick={() => onChange({ color: '' })}>
            <X size={12} />
          </button>
        )}
      </span>
      {/* The operator's own macros are hidden while a print runs or is paused anyway. */}
      {!macro.user && <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
        <Toggle label={t('control.macros.disable_while_printing', { name: macro.name })} checked={macro.disabledWhilePrinting} onChange={(disabledWhilePrinting) => onChange({ disabledWhilePrinting })} />
        {t('control.macros.disabled_while_printing')}
      </label>}
    </div>
  )
}
