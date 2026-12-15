// What the install that moved QIDI's filament files into the library found: the operator's filaments and edits it
// imported, clashes, what it couldn't import, QIDI's filaments it put back, and slots set to filaments found nowhere.
// Shown on the Filaments page until dismissed.
import { Notice } from '../../ui'
import type { VoFilamentReport } from '../../../state/filament-library-model'
import { t } from '../../../i18n'

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null
  return (
    <div className="mt-1.5">
      {title}
      <ul className="my-0.5 pl-5">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

export function FilamentReport({ report, onDismiss }: { report: VoFilamentReport; onDismiss: () => void }) {
  const found = report.imported > 0 || report.edited > 0
  const item = (name: string, reason: string) => (reason ? t('box.filaments.report.item', { name, reason }) : name)
  return (
    <Notice tone="info" onClose={onDismiss}>
      <div className="font-semibold">{found ? t('box.filaments.report.title') : t('box.filaments.report.nothing')}</div>
      {report.imported > 0 && <div>{t('box.filaments.report.imported', { count: report.imported })}</div>}
      {report.edited > 0 && <div>{t('box.filaments.report.edited', { count: report.edited })}</div>}
      <List title={t('box.filaments.report.clashes')} items={report.clashes.map((c) => item(c.name || c.id, c.reason))} />
      <List title={t('box.filaments.report.skipped')} items={report.skipped.map((s) => item(s.name, s.reason))} />
      <List title={t('box.filaments.report.returned')} items={report.returned} />
      <List title={t('box.filaments.report.unresolved')} items={report.unresolvedSlots} />
      {report.backup && <div className="mt-1.5 text-ink-2">{t('box.filaments.report.backup', { path: report.backup })}</div>}
    </Notice>
  )
}
