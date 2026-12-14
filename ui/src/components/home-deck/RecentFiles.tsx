import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Folder } from 'lucide-react'
import { FileRow } from '../FileCard'
import { PrintDialog } from '../PrintDialog'
import { PhoneFoldTitle, usePhoneFold } from './fold'
import { readLocal, saveLocal } from '../../lib/browser'
import { href } from '../../lib/router'
import { fileHistory, useFiles, type HistoryJob } from '../../state/files'
import { t } from '../../i18n'

const RECENT_ROWS_KEY = 'vo-home-recent-rows'
// A FileRow's height; the list is capped at 340 px in the narrower layouts.
const RECENT_ROW_PX = 52

export function RecentFiles({ jobs, className = '', limit = 20, hideTitle = false }: { jobs: HistoryJob[] | null; className?: string; limit?: 5 | 10 | 20; hideTitle?: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const fold = usePhoneFold('recent')
  const expanded = hideTitle || fold.open
  const Heading = hideTitle ? 'div' : 'h3'
  return (
    <section className={expanded ? `card grow ${className}` : 'card folded'}>
      <Heading className="card-title">
        {!hideTitle && (
          <PhoneFoldTitle fold={fold}>
            <Folder size={14} /> {t('home.recent.title')}
          </PhoneFoldTitle>
        )}
        {expanded && (
          <a href={href('files')} className="aside inline-flex items-center gap-1">
            {t('home.recent.all')} <ChevronRight size={13} />
          </a>
        )}
      </Heading>
      {/* The file list is read only while the card is open, so folded on a phone nothing reads the gcodes folder. */}
      {expanded && <RecentRows jobs={jobs} onOpen={setOpen} limit={limit} />}
      {open && <PrintDialog filename={open} onClose={() => setOpen(null)} />}
    </section>
  )
}

function RecentRows({ jobs, onOpen, limit }: { jobs: HistoryJob[] | null; onOpen: (path: string) => void; limit: 5 | 10 | 20 }) {
  const files = useFiles()
  const recent = useMemo(() => {
    if (!files) return []
    const historyOf = fileHistory(jobs)
    const rows = files.map((f) => ({ ...f, history: historyOf(f.path, f.modified) }))
    const lastUsed = (f: (typeof rows)[number]) => Math.max(f.history?.last.start_time ?? 0, f.modified)
    return rows.sort((a, b) => lastUsed(b) - lastUsed(a)).slice(0, limit)
  }, [files, jobs, limit])
  // Until the list arrives, the card keeps the room its rows took last time, so the cards under it don't move.
  useEffect(() => {
    if (files) saveLocal(RECENT_ROWS_KEY, String(recent.length))
  }, [files, recent.length])
  const reserved = files ? undefined : Math.min(Number(readLocal(RECENT_ROWS_KEY)) || 0, limit) * RECENT_ROW_PX
  return (
    <div className="grow-body -mx-1.5 max-wide:max-h-[340px] max-wide:overflow-auto" style={reserved ? { minHeight: Math.min(reserved, 340) } : undefined}>
      {recent.map((f) => (
        <FileRow key={f.path} path={f.path} last={f.history?.last} count={f.history?.count ?? 0} onOpen={() => onOpen(f.path)} />
      ))}
      {files && files.length === 0 && <div className="px-1.5 text-ink-3">{t('home.recent.none')}</div>}
    </div>
  )
}
