// Valve Oil's filament library, on every printer with or without a Box. Each filament shows where it comes from: Valve
// Oil's (no tag), edited, the operator's own, or retired. Filaments beyond this printer's nozzle are kept and marked,
// and the pickers leave them out. The operator adds, duplicates, and edits filaments, resets edited ones, and deletes
// their own and retired ones unless a slot uses them. A file in QIDI's format, such as one exported from another
// printer, can be imported.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, Pencil, Plus, RefreshCw, Search, Trash2, Upload } from 'lucide-react'
import { Card, confirm, Empty, Loading, Notice } from '../../ui'
import { toast } from '../../toast'
import { errorText, saveBlob, useMedia } from '../../../lib/browser'
import { qidiBoxSlotLabel } from '../../../qidi/qidi-box'
import {
  baseFilament,
  beyondNozzle,
  draftOf,
  entryOf,
  followingOwnId,
  fullName,
  importItems,
  libraryQidiShape,
  parseQidiShape,
  sameValues,
  VoFilamentsError,
  type FilamentDraft,
  type FilamentImportItem,
  type VoFilament,
  type VoFilamentEntry,
} from '../../../state/filament-library-model'
import { deleteFilament, dismissReport, loadLibrary, resetFilament, saveFilament, saveFilaments, useFilamentLibrary, useNozzleLimit } from '../../../state/filament-library'
import { useUiSetting } from '../../settings/fluidd'
import { FilamentEditDialog } from './FilamentEditDialog'
import { FilamentImportDialog } from './FilamentImportDialog'
import { FilamentReport } from './FilamentReport'
import { t, type MessageKey } from '../../../i18n'

/** The editor: the filament edited, or for a new one the entry it takes the values the form doesn't show from. */
type Editor = { filament: VoFilament | null; draft: FilamentDraft; base?: VoFilamentEntry }

const slotList = (slots: number[]) => slots.map(qidiBoxSlotLabel).join(', ')
const sortedSet = (values: string[]) => [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b))

export function useFilamentsRegions() {
  const maxTemp = useNozzleLimit()
  const { library, loading, unavailable, busy } = useFilamentLibrary()
  const [instanceName] = useUiSetting('general.instanceName')
  // One layout at a time, the table on a wide page and the list on a narrow one.
  const wide = useMedia('(min-width: 48rem)')
  const [search, setSearch] = useState('')
  const [vendor, setVendor] = useState<string | null>(null)
  const [mine, setMine] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [imported, setImported] = useState<FilamentImportItem[] | null>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void loadLibrary()
  }, [])

  const filaments = useMemo(() => library?.filaments ?? [], [library])
  const rows = useMemo(() => filaments.map((f) => ({ f, d: draftOf(f.name, f.entry) })), [filaments])
  const vendors = useMemo(() => sortedSet(rows.map((r) => r.d.vendor)), [rows])
  const types = useMemo(() => sortedSet(rows.map((r) => r.d.type)), [rows])
  const anyMine = filaments.some((f) => f.origin !== 'valve_oil')
  const q = search.trim().toLowerCase()
  const shown = rows.filter(({ f, d }) => (!mine || f.origin !== 'valve_oil') && (!vendor || d.vendor === vendor) && (!q || [d.vendor, d.name, d.type, f.id].some((v) => v.toLowerCase().includes(q))))

  // ---- actions ----
  const failed = (key: MessageKey, name: string, e: unknown) => toast(t(key, { name, error: errorText(e) }), 'error')

  const add = () => {
    const base = baseFilament(filaments, 'PLA')
    const draft = base ? draftOf(base.name, base.entry) : draftOf('', {})
    setEditor({ filament: null, draft: { ...draft, vendor: '', name: '' } })
  }
  const edit = (f: VoFilament) => setEditor({ filament: f, draft: draftOf(f.name, f.entry) })
  // The copy's name goes into the library, which QIDI's touchscreen shows too: keep it English. i18n-ignore
  const duplicate = (f: VoFilament) => setEditor({ filament: null, draft: { ...draftOf(f.name, f.entry), name: `${draftOf(f.name, f.entry).name} (copy)` }, base: f.entry })

  const save = async (draft: FilamentDraft) => {
    if (!editor) return
    const name = fullName(draft)
    const f = editor.filament
    try {
      if (f) {
        const entry = entryOf(f.entry, draft, f.id)
        // Saving Valve Oil's own values back drops the edit, so later updates reach the filament again.
        if (f.name !== name || !sameValues(f.entry, entry)) await saveFilament(f.id, name, entry)
      } else {
        const base = editor.base ?? baseFilament(filaments, draft.type)?.entry ?? {}
        await saveFilament(null, name, entryOf(structuredClone(base), draft, library?.nextId ?? ''))
      }
      setEditor(null)
    } catch (e) {
      failed('box.filaments.save_failed', name, e)
    }
  }

  const reset = async (f: VoFilament) => {
    const ok = await confirm({ title: t('box.filaments.reset_title'), body: t('box.filaments.reset_body', { name: f.name }), confirm: t('box.filaments.reset'), danger: true })
    if (!ok) return
    try {
      await resetFilament(f)
      setEditor(null)
    } catch (e) {
      failed('box.filaments.reset_failed', f.name, e)
    }
  }

  const remove = async (f: VoFilament) => {
    const inUse = (slots: number[]) => toast(t('box.filaments.in_use', { name: f.name, slots: slotList(slots) }), 'error')
    if (f.inUse.length) return inUse(f.inUse)
    const ok = await confirm({ title: t('box.filaments.delete_title'), body: t('box.filaments.delete_body', { name: f.name }), confirm: t('common.delete'), danger: true })
    if (!ok) return
    try {
      await deleteFilament(f)
    } catch (e) {
      if (e instanceof VoFilamentsError && e.code === 'in_use') inUse(e.slots)
      else failed('box.filaments.delete_failed', f.name, e)
    }
  }

  const exportList = () => {
    if (!library) return toast(t('box.filaments.export_failed'), 'error')
    const text = `${JSON.stringify(libraryQidiShape(library), null, 2)}\n`
    saveBlob(new Blob([text], { type: 'application/json' }), `valve-oil-filaments-${instanceName || location.hostname}.json`)
  }
  const importFile = async (picked: File | undefined) => {
    if (!picked || !library) return
    let shape = null
    try {
      shape = parseQidiShape(JSON.parse(await picked.text()))
    } catch {
      shape = null
    }
    if (!shape) return toast(t('box.filaments.not_a_list'), 'error')
    setImported(importItems(library, shape))
  }
  const doImport = async (names: string[]) => {
    if (!imported || !library) return
    // New filaments get the operator's next IDs, in order.
    const used = new Set(filaments.map((f) => f.id))
    let next = library.nextId
    const saves = imported
      .filter((item) => names.includes(item.name) && item.status !== 'invalid')
      .map((item) => {
        if (item.id) return { id: item.id, name: item.name, entry: { ...item.entry, filament_id: item.id } }
        const id = next ?? ''
        if (next) used.add(next)
        next = next ? followingOwnId(used, next) : null
        return { id: null, name: item.name, entry: { ...item.entry, filament_id: id } }
      })
    const stopped = await saveFilaments(saves)
    if (stopped) failed('box.filaments.save_failed', stopped.name, stopped.error)
    else setImported(null)
  }

  // ---- rendering ----
  const nameOf = (d: FilamentDraft) => [d.vendor, d.name].filter(Boolean).join(' ')
  const actions = (f: VoFilament, d: FilamentDraft) => {
    const name = nameOf(d)
    const buttons = [
      { key: 'edit', run: edit, icon: <Pencil size={14} />, title: t('common.edit'), label: t('box.filaments.edit_named', { name }) },
      { key: 'copy', run: duplicate, icon: <Copy size={14} />, title: t('box.filaments.duplicate'), label: t('box.filaments.duplicate_named', { name }) },
      // Only the operator's own and retired filaments can go; Valve Oil's come back with every update.
      ...(f.origin === 'own' || f.origin === 'retired' ? [{ key: 'delete', run: remove, icon: <Trash2 size={14} />, title: t('common.delete'), label: t('box.filaments.delete_named', { name }) }] : []),
    ]
    return (
      <span className="inline-flex">
        {buttons.map((b) => (
          <button key={b.key} className="iconbtn" disabled={busy} onClick={() => b.run(f)} title={b.title} aria-label={b.label}>
            {b.icon}
          </button>
        ))}
      </span>
    )
  }
  const tags = (f: VoFilament) => (
    <>
      {f.origin !== 'valve_oil' && <span className="chip">{t(`box.filaments.origin.${f.origin}` as MessageKey)}</span>}
      {f.origin === 'edited' && f.shippedChanged && <span className="chip tone-info">{t('box.filaments.shipped_changed')}</span>}
      {beyondNozzle(f.entry, maxTemp) && (
        <span className="chip tone-warn" title={t('box.filaments.beyond_nozzle_title', { max: maxTemp })}>
          {t('box.filaments.beyond_nozzle')}
        </span>
      )}
    </>
  )
  const nozzle = (d: FilamentDraft) => `${d.nozzleMin ?? '–'}–${d.nozzleMax ?? '–'} °C`
  const drying = (temp: number | null, hours: number | null) => (temp != null && hours != null ? t('box.filaments.drying_value', { temp, hours }) : '–')

  const notices = (
    <>
      {library?.report && <FilamentReport report={library.report} onDismiss={() => void dismissReport()} />}
      {unavailable && <Notice tone="bad">{t('box.filaments.unavailable')}</Notice>}
    </>
  )
  const library_ = (
    <Card
      title={t('box.filaments.title')}
      aside={
        <span className="flex flex-wrap justify-end gap-1.5">
          {library && (
            <>
              <button className="btn btn-sm btn-primary" disabled={busy} onClick={add}>
                <Plus size={14} /> {t('common.add')}
              </button>
              <button className="btn btn-sm" disabled={busy} onClick={() => file.current?.click()}>
                <Upload size={13} /> {t('box.filaments.import_button')}
              </button>
              <button className="btn btn-sm" disabled={busy} onClick={exportList}>
                <Download size={13} /> {t('box.filaments.export')}
              </button>
            </>
          )}
          <button className="btn btn-sm btn-ghost" disabled={busy || loading} onClick={() => void loadLibrary()} aria-label={t('box.filaments.refresh')} title={t('box.filaments.refresh')}>
            <RefreshCw size={13} />
          </button>
        </span>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-[240px]">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3" />
          <input className="field pl-8" placeholder={t('box.filaments.search')} spellCheck={false} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('box.filaments.search_label')} />
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          <button className={`choice ${vendor == null && !mine ? 'on' : ''}`} onClick={() => (setVendor(null), setMine(false))}>
            {t('box.filaments.all')}
          </button>
          {anyMine && (
            <button className={`choice ${mine ? 'on' : ''}`} aria-pressed={mine} onClick={() => setMine(!mine)}>
              {t('box.filaments.yours')}
            </button>
          )}
          {vendors.map((v) => (
            <button key={v} className={`choice ${vendor === v ? 'on' : ''}`} onClick={() => setVendor(vendor === v ? null : v)}>
              {v}
            </button>
          ))}
        </div>
      </div>
      {!library ? (
        loading || !unavailable ? <Loading size={22} /> : <Empty>{t('box.filaments.none')}</Empty>
      ) : shown.length === 0 ? (
        <Empty>{t('box.filaments.no_match')}</Empty>
      ) : wide ? (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{t('box.filaments.edit.vendor')}</th>
                <th>{t('box.filaments.edit.filament')}</th>
                <th>{t('box.filaments.edit.type')}</th>
                <th>ID</th>
                <th>{t('box.filaments.nozzle')}</th>
                <th>{t('box.filaments.edit.box_max')}</th>
                <th>{t('box.filaments.edit.box_dry_temp')}</th>
                <th>{t('box.filaments.edit.bed_dry_temp')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map(({ f, d }) => (
                <tr key={f.id}>
                  <td className="text-ink-2">{d.vendor}</td>
                  <td>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{d.name}</span>
                      {tags(f)}
                    </span>
                  </td>
                  <td>
                    <span className="chip">{d.type}</span>
                  </td>
                  <td className="code text-ink-2">{f.id}</td>
                  <td className="num whitespace-nowrap">{nozzle(d)}</td>
                  <td className="num whitespace-nowrap">{d.boxMax ? `${d.boxMax} °C` : <span className="text-ink-3">{t('box.filaments.no_heating')}</span>}</td>
                  <td className="num whitespace-nowrap">{drying(d.boxDryTemp, d.boxDryHours)}</td>
                  <td className="num whitespace-nowrap">{drying(d.bedDryTemp, d.bedDryHours)}</td>
                  <td className="whitespace-nowrap text-right">{actions(f, d)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {shown.map(({ f, d }) => (
            <div key={f.id} className="flex items-center gap-2 rounded-xl bg-inset px-3 py-2 shadow-[inset_0_0_0_1px_var(--line)]">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate font-semibold">{nameOf(d)}</span>
                  {tags(f)}
                </div>
                <div className="truncate text-[12px] text-ink-3">
                  {[d.type, f.id, nozzle(d), d.boxMax ? t('box.filaments.box_temp', { temp: d.boxMax }) : t('box.filaments.no_heating')].join(' · ')}
                </div>
              </div>
              {actions(f, d)}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
  const names = (except: VoFilament | null) => new Set(filaments.filter((f) => f !== except).map((f) => f.name))
  const dialogs = (
    <>
      <input ref={file} type="file" accept={/iPad|iPhone|iPod/.test(navigator.userAgent) ? undefined : '.json'} hidden onChange={(e) => (importFile(e.target.files?.[0]), (e.target.value = ''))} />
      {editor && (
        <FilamentEditDialog
          filament={editor.filament}
          initial={editor.draft}
          names={names(editor.filament)}
          vendors={vendors}
          types={types}
          maxTemp={maxTemp}
          busy={busy}
          onSave={save}
          onReset={() => editor.filament && void reset(editor.filament)}
          onClose={() => setEditor(null)}
        />
      )}
      {imported && <FilamentImportDialog items={imported} busy={busy} onImport={doImport} onClose={() => setImported(null)} />}
    </>
  )
  return { notices, library: library_, dialogs }
}

