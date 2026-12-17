// Fluidd's SpoolSelectionDialog: search, sort, and filter the unarchived spools, then make one the active spool. With
// Valve Oil's Moonraker patch the active spool also becomes the loaded Box slot's spool. Opened for a slot, it gives that
// slot its spool through vo_spoolman instead, loaded or not. Either way the slot also takes the spool's filament and
// color when it could be edited now. The spool it opened on has a pencil for the filament left on it, when Spoolman
// knows its initial weight.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ExternalLink, Pencil, RefreshCw, Search, X } from 'lucide-react'
import { CancelButton, Choices, Dialog, Empty, Toggle, confirm } from '../ui'
import { attempt } from '../toast'
import { fmtAgo } from '../../lib/format'
import { printer, runGcode, usePrinter } from '../../state/printer'
import { fetchMeta } from '../../state/files'
import { ensureFilamentLists, filamentLists, qidiBoxSlotLabel, sharedBox } from '../../state/box'
import { nozzleLimit } from '../../state/filament-library'
import { withinNozzle } from '../../state/filament-library-model'
import { spoolSlotLines } from '../box/filament-choices'
import { FLUIDD, useDbItem } from '../../state/database'
import { getSpoolman, retrySpoolman, setActiveSpool, setSlotSpool, setSpoolWeight, useSpoolman, watchCatalog } from './store'
import { SpoolIcon } from './SpoolIcon'
import { CHECK_TEXT, DEFAULT_SORT, SORT_KEYS, fileFilamentTypes, fmtLength, fmtWeight, materials, registration, registrationCommand, selectableSpools, slotSpools, spoolChecks, toSpool, wholeGrams, type SortOrder, type Spool } from './spoolman'
import { t } from '../../i18n'
import { send } from '../control/common'

function Registration() {
  const status = usePrinter((s) => s.conn === 'open' && s.klippy === 'ready' && s.server?.components.includes('spoolman') ? s.status.vo_spoolman : undefined)
  const current = registration(status)
  if (!current) return null
  return <RegistrationRow key={`${current.on}-${current.grams}`} {...current} />
}

function RegistrationRow({ on, grams }: { on: boolean; grams: number }) {
  const [entry, setEntry] = useState(grams ? String(grams) : '')
  const [busy, setBusy] = useState(false)
  const command = registrationCommand(true, entry)
  const save = async (script: string | null) => {
    if (!script || busy) return
    setBusy(true)
    await send(script)
    setBusy(false)
  }
  const label = t('spoolman.select.auto_create')
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
      <label className="flex items-center gap-3 font-semibold">
        {label}
        <Toggle label={label} checked={on} disabled={busy} onChange={(v) => save(registrationCommand(v))} />
      </label>
      {on && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void save(command) }}>
          <label className="flex flex-wrap items-center gap-2">
            {t('spoolman.select.starting_weight')}
            <input className="field w-32!" inputMode="numeric" maxLength={6} placeholder={t('spoolman.select.catalog')} value={entry}
              aria-invalid={command == null} disabled={busy} onChange={(e) => setEntry(e.target.value)} onFocus={(e) => e.target.select()} />
          </label>
          <button className="btn btn-ghost" type="submit" disabled={busy || !command || command === registrationCommand(true, String(grams))}>{t('common.apply')}</button>
          {!command && <span role="alert" className="basis-full text-ink-2">{t('spoolman.select.grams_range')}</span>}
        </form>
      )}
    </div>
  )
}

export type SlotChoice = { slot: number; spool: number | null; loaded: boolean }

/**
 * The lines that give a slot the spool's filament and color, from the printer as it is when the choice is sent: for the
 * slot chosen, or for Change spool the loaded slot, which Valve Oil's Moonraker patch gives the spool.
 */
function filamentLines(slot: number | null, spool: Spool | null) {
  const state = printer.get()
  const lists = filamentLists.get()
  const target = slot ?? slotSpools(state.status.vo_spoolman)?.loadedSlot ?? null
  return spoolSlotLines(sharedBox(state, lists), withinNozzle(lists.database ?? [], nozzleLimit(state)), target, spool)
}

/**
 * Shown when there are no rows to choose from. Each case has its own next step, as on the VO screen's spool page.
 */
function NoRows({ icon, title, detail, action }: { icon?: ReactNode; title: string; detail?: string | null; action?: { label: string; icon: ReactNode; run: () => void } | null }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-lg border border-dashed border-line-strong px-5 py-6 text-center">
      {icon}
      <span className="font-semibold text-ink">{title}</span>
      {detail && <span className="text-[12.5px] text-ink-2">{detail}</span>}
      {action && (
        <button type="button" className="btn mt-1" onClick={action.run}>
          {action.icon}
          {action.label}
        </button>
      )}
    </div>
  )
}

export function SpoolSelectionDialog({ open, onClose, target, slot = null }: { open: boolean; onClose: () => void; target: string | null; slot?: SlotChoice | null }) {
  const raw = useSpoolman((s) => s.spools)
  const active = useSpoolman((s) => s.activeSpool)
  const url = useSpoolman((s) => s.url)
  const version = useSpoolman((s) => s.version)
  const ready = useSpoolman((s) => s.catalogReady)
  const connected = useSpoolman((s) => s.connected)
  const failed = useSpoolman((s) => s.failed)
  const error = useSpoolman((s) => s.error)
  const online = usePrinter((s) => s.conn === 'open')
  const slotStatus = usePrinter((s) => s.status.vo_spoolman)
  const perSlot = useMemo(() => slotSpools(slotStatus), [slotStatus])
  const slotOf = useMemo(() => new Map([...(perSlot?.spools ?? [])].map(([slot, id]) => [id, slot])), [perSlot])
  const picker = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (!open) return
    ensureFilamentLists()
    const stop = watchCatalog()
    picker.current = stop
    return () => {
      picker.current = null
      stop()
    }
  }, [open])
  const spools = useMemo(() => raw.map(toSpool), [raw])
  const available = useMemo(() => spools.filter((s) => !s.archived), [spools])
  const [order, setOrder] = useDbItem<SortOrder>(FLUIDD, 'uiSettings.spoolman.selectionDialogSortOrder', DEFAULT_SORT)
  const [unit] = useDbItem<'weight' | 'length'>(FLUIDD, 'uiSettings.spoolman.remainingFilamentUnit', 'weight')
  const [warnNotEnough] = useDbItem(FLUIDD, 'uiSettings.spoolman.warnOnNotEnoughFilament', true)
  const [warnMismatch] = useDbItem(FLUIDD, 'uiSettings.spoolman.warnOnFilamentTypeMismatch', true)
  const [search, setSearch] = useState('')
  const [material, setMaterial] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    setSearch('')
    setMaterial(null)
    setBusy(false)
    setEditing(null)
  }, [open])

  // The slot's spool now, or the active spool. A slot chosen without vo_spoolman's status keeps what the card saw.
  const current = slot ? (perSlot ? (perSlot.spools.get(slot.slot) ?? null) : slot.spool) : active
  const loaded = slot ? (perSlot ? perSlot.loadedSlot === slot.slot : slot.loaded) : true
  // The VO screen's no_spool_action: a slot with neither a spool nor a new tag waiting for one has nothing to clear.
  const clearLabel = !ready || failed ? null : current != null ? t('spoolman.select.unassign') : slot && perSlot?.needsSpool.has(slot.slot) ? t('spoolman.select.without_tracking') : null
  const list = useMemo(() => selectableSpools(spools, search, material, order), [spools, search, material, order])
  const mats = useMemo(() => materials(spools), [spools])
  const filtering = search !== '' || material != null
  const sorting = available.length > 1 || (available.length === 1 && filtering)
  const editSpool = editing == null ? undefined : spools.find((s) => s.id === editing)
  const sortKey = order.key ?? DEFAULT_SORT.key!
  const sortOptions = [...SORT_KEYS.map((k) => ({ key: k.key, label: t(k.msg) })), ...(SORT_KEYS.some((k) => k.key === sortKey) ? [] : [{ key: sortKey, label: sortKey }])]

  // One click gives the slot that spool, or none, after Fluidd's questions, as one tap does on the VO screen.
  const choose = async (spool: Spool | null) => {
    const opened = picker.current
    if (busy || !ready || !opened) return
    if (!spool) {
      if (!(await confirm({ title: t('spoolman.select.confirm'), body: t(CHECK_TEXT.no_spool), confirm: t('spoolman.select.continue') }))) return
    } else if (loaded && !(await checksPass(spool, { mismatch: warnMismatch, notEnough: warnNotEnough }))) return
    // A confirmation can outlive the catalog or the chosen spool.
    const now = getSpoolman()
    if (opened !== picker.current || !now.catalogReady || (spool && !now.spools.some((s) => s.id === spool.id && !s.archived))) return
    setBusy(true)
    const filament = filamentLines(slot?.slot ?? null, spool)
    const give = async () => {
      if (slot) return setSlotSpool(slot.slot, spool?.id ?? null, filament)
      await setActiveSpool(spool?.id ?? null)
      if (filament.length) await runGcode(filament.join('\n'))
    }
    const ok = await attempt(() => give().then(() => true))
    if (opened !== picker.current) return
    setBusy(false)
    if (ok) onClose()
  }

  const retry = online ? retrySpoolman : null
  const body = failed ? (
    <NoRows title={t('spoolman.unavailable')} detail={error} action={retry && { label: t('spoolman.select.try_again'), icon: <RefreshCw size={16} />, run: retry }} />
  ) : !ready ? (
    <Empty>{t('common.loading')}</Empty>
  ) : available.length === 0 ? (
    <NoRows icon={<SpoolIcon spool={null} size={48} />} title={t('spoolman.select.empty')} action={retry && { label: t('spoolman.select.refresh'), icon: <RefreshCw size={16} />, run: retry }} />
  ) : list.length === 0 ? (
    <NoRows
      title={t('spoolman.select.none')}
      action={{
        label: t('spoolman.select.clear_filters'),
        icon: <X size={16} />,
        run: () => {
          setSearch('')
          setMaterial(null)
        },
      }}
    />
  ) : (
    list.map((s) => {
      const row = <SpoolRow key={s.id} spool={s} unit={unit} current={s.id === current} slot={slotOf.get(s.id) ?? null} disabled={busy} onClick={() => void choose(s)} />
      if (s.id !== current || !connected || !s.initial_weight) return row
      return (
        <div key={s.id} className="flex min-w-0 items-center gap-1">
          {row}
          <button type="button" className="iconbtn mr-1 flex-none" title={t('spoolman.weight.edit')} aria-label={t('spoolman.weight.edit')} onClick={() => setEditing(s.id)}>
            <Pencil size={16} />
          </button>
        </div>
      )
    })
  )

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="wide"
      title={t('spoolman.select.title')}
      footer={
        url || clearLabel ? (
          <>
            {url && (
              <a className="btn btn-ghost mr-auto" href={url} target="_blank" rel="noopener noreferrer" title={version ? `Spoolman ${version}` : undefined}>
                {t('spoolman.select.manage')} <ExternalLink size={14} />
              </a>
            )}
            {clearLabel && (
              <button className="btn" disabled={busy} onClick={() => void choose(null)}>
                {clearLabel}
              </button>
            )}
          </>
        ) : undefined
      }
    >
      {open && <Registration />}
      {target && <p className="mt-0 mb-3 text-ink-2">{target}</p>}
      {available.length > 0 && !failed && ready && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[180px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3" />
            <input className="field pl-8!" type="search" placeholder={t('spoolman.select.search')} aria-label={t('spoolman.select.search_label')} spellCheck={false} value={search} onChange={(e) => setSearch(e.target.value)} onFocus={(e) => e.target.select()} />
          </label>
          {sorting && (
            <div className="flex items-center gap-1">
              <select className="field w-auto!" aria-label={t('spoolman.select.sort_by')} value={sortKey} onChange={(e) => attempt(() => setOrder({ key: e.target.value, desc: order.desc ?? false }))}>
                {sortOptions.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button className="iconbtn" title={order.desc ? t('spoolman.select.descending') : t('spoolman.select.ascending')} aria-label={order.desc ? t('spoolman.select.sort_ascending') : t('spoolman.select.sort_descending')} onClick={() => attempt(() => setOrder({ key: sortKey, desc: !order.desc }))}>
                {order.desc ? <ArrowDownWideNarrow size={17} /> : <ArrowUpNarrowWide size={17} />}
              </button>
            </div>
          )}
        </div>
      )}
      {sorting && mats.length > 1 && !failed && ready && (
        <div className="mt-2.5">
          <Choices<string> value={material ?? ''} onChange={(v) => setMaterial(v || null)} options={[{ value: '', label: t('spoolman.select.all_materials') }, ...mats.map((m) => ({ value: m, label: m }))]} />
        </div>
      )}
      <div className={`grid max-h-[min(56dvh,520px)] gap-1 overflow-auto ${available.length > 0 && !failed && ready ? 'mt-3' : ''}`}>{body}</div>
      {editSpool && <SpoolWeightDialog spool={editSpool} onClose={() => setEditing(null)} />}
    </Dialog>
  )
}

/** Sets the filament left on a spool in Spoolman, in whole grams up to its initial weight, as after weighing it. */
export function SpoolWeightDialog({ spool, onClose }: { spool: Spool; onClose: () => void }) {
  const max = Math.round(spool.initial_weight ?? 0)
  const [text, setText] = useState(() => (spool.remaining_weight != null ? String(Math.min(max, Math.max(0, Math.round(spool.remaining_weight)))) : ''))
  const [busy, setBusy] = useState(false)
  const grams = wholeGrams(text, max)
  const title = t('spoolman.weight.title', { id: spool.id })
  const save = async () => {
    if (grams == null || busy) return
    setBusy(true)
    const ok = await attempt(() => setSpoolWeight(spool.id, grams).then(() => true))
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <CancelButton onClick={onClose} />
          <button className="btn btn-primary" disabled={grams == null || busy} onClick={save}>
            {t('spoolman.weight.set')}
          </button>
        </>
      }
    >
      <div className="grid gap-1.5">
        <input className="field num" type="number" inputMode="numeric" min={0} max={max} step={1} autoFocus aria-label={title} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        <span className={`text-[12px] ${grams == null ? 'text-bad' : 'text-ink-3'}`}>{t('spoolman.weight.range', { max })}</span>
      </div>
    </Dialog>
  )
}

/** A spool, with the slot that has it, as on the VO screen. */
function SpoolRow({ spool, unit, current, slot, disabled, onClick }: { spool: Spool; unit: 'weight' | 'length'; current: boolean; slot: number | null; disabled: boolean; onClick: () => void }) {
  const [left, total, fmt] = unit === 'length' ? [spool.remaining_length, spool.initial_length, fmtLength] : [spool.remaining_weight, spool.initial_weight, fmtWeight]
  const details = [`#${spool.id}`, spool.filament.material, spool.location, spool.last_used ? t('spoolman.select.last_used', { ago: fmtAgo(spool.last_used / 1000) }) : t('spoolman.select.never_used')].filter(Boolean)
  return (
    <button
      type="button"
      aria-current={current || undefined}
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full min-w-0 items-center gap-3 rounded-xl border-0 px-2.5 py-2 text-left text-ink ${current ? 'bg-accent-tint shadow-[inset_0_0_0_1px_var(--accent)]' : 'bg-transparent enabled:hover:bg-hover'}`}
    >
      <SpoolIcon spool={spool} size={40} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold">{spool.filament_name}</span>
          {slot != null && <span className={`pill px-2! py-0.5! text-[11px]! ${current ? 'tone-accent' : 'border border-line'}`}>{qidiBoxSlotLabel(slot)}</span>}
        </span>
        <span className="block truncate text-[12px] text-ink-3">
          {details.join(' · ')}
          {spool.comment && ` · ${spool.comment}`}
        </span>
      </span>
      <span className="num flex-none text-right text-[12.5px] text-ink-3">
        <b className="font-semibold text-ink">{fmt(left)}</b>
        <span className="block">/ {fmt(total)}</span>
      </span>
    </button>
  )
}

/** Fluidd's checks while a print is under way, each confirmed before the spool changes. */
async function checksPass(spool: Spool, warn: { mismatch: boolean; notEnough: boolean }) {
  const ps = printer.get().status.print_stats ?? {}
  const filename = typeof ps.filename === 'string' ? ps.filename : ''
  if (!filename || (!warn.mismatch && !warn.notEnough)) return true
  const meta = await fetchMeta(filename)
  if (!meta) return true
  const checks = spoolChecks(
    spool,
    { state: String(ps.state ?? ''), filamentUsed: Number(ps.filament_used ?? 0), filamentTotal: meta.filament_total, filamentTypes: fileFilamentTypes(meta.filament_type) },
    warn,
  )
  for (const check of checks) {
    if (!(await confirm({ title: t('spoolman.select.confirm'), body: t(CHECK_TEXT[check]), confirm: t('spoolman.select.continue') }))) return false
  }
  return true
}
