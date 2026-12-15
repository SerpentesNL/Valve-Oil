// Chooses which filaments of a file in QIDI's format to add to the library or replace in it, as one exported from
// another printer. New filaments start selected; changed ones don't, as the change may undo one made here. Ones
// whose brand, type, or nozzle temperatures can't be read can't be chosen.
import { useState } from 'react'
import { CancelButton, Dialog } from '../../ui'
import type { FilamentImportItem } from '../../../state/filament-library-model'
import { t } from '../../../i18n'

const statusText = (item: FilamentImportItem) =>
  item.status === 'new' ? t('box.filaments.import.new') : item.status === 'changed' ? t('box.filaments.import.changed') : t('box.filaments.import.invalid')

export function FilamentImportDialog({ items, busy, onImport, onClose }: { items: FilamentImportItem[]; busy: boolean; onImport: (names: string[]) => void; onClose: () => void }) {
  const [selected, setSelected] = useState(() => items.filter((i) => i.status === 'new').map((i) => i.name))
  const toggle = (name: string, on: boolean) => setSelected((s) => (on ? [...s, name] : s.filter((k) => k !== name)))
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('box.filaments.import.title')}
      footer={
        <>
          <CancelButton onClick={onClose} />
          {items.length > 0 && (
            <button className="btn btn-primary" disabled={selected.length === 0 || busy} onClick={() => onImport(selected)}>
              {t('box.filaments.import_button')}
            </button>
          )}
        </>
      }
    >
      {items.length ? (
        <>
          <p className="mt-0 mb-3 text-ink-2">{t('box.filaments.import.intro')}</p>
          <div className="grid gap-1">
            {items.map((item) => {
              const refused = item.status === 'invalid'
              return (
                <label key={item.name} className={`flex items-start gap-2.5 rounded-lg px-2 py-1.5 ${refused ? 'text-ink-2' : 'hover:bg-hover'}`}>
                  <input type="checkbox" className="mt-1 accent-[var(--accent)]" disabled={refused} checked={selected.includes(item.name)} onChange={(e) => toggle(item.name, e.target.checked)} />
                  <span className="min-w-0">
                    <span className="font-semibold">{item.name}</span> {item.id && <span className="code text-ink-3">{item.id}</span>}
                    <span className={`block text-[12px] ${refused ? 'text-bad' : 'text-ink-3'}`}>{statusText(item)}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </>
      ) : (
        <p className="m-0 text-ink-2">{t('box.filaments.import.none')}</p>
      )}
    </Dialog>
  )
}
