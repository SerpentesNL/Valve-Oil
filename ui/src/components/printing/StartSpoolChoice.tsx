import { X } from 'lucide-react'
import { t } from '../../i18n'
import { useKlippyReady } from '../../state/printer'
import { PlayIcon, PrintAlert } from './PrintAlert'

/**
 * On a print start paused because the toolhead holds the external spool's filament with the Box hub empty and the file
 * uses several filaments: print every filament from the external spool (RESUME, as from any client), or cancel the
 * print with the print card's confirmed cancel.
 */
export function StartSpoolChoice({ resuming, onResume, onCancel }: { resuming: boolean; onResume: () => void; onCancel: () => void }) {
  const ready = useKlippyReady()
  return (
    <PrintAlert title={t('home.spool_choice.title')} body={t('home.spool_choice.body')}>
      <div className="grid gap-1.5 @min-[400px]:grid-cols-2">
        <button className="btn btn-primary h-auto min-h-9 py-1.5" disabled={resuming || !ready} onClick={onResume}>
          <PlayIcon busy={resuming} /> {t('home.spool_choice.external')}
        </button>
        <button className="btn h-auto min-h-9 py-1.5" disabled={resuming || !ready} onClick={onCancel}>
          <X size={14} className="flex-none" /> {t('home.spool_choice.cancel')}
        </button>
      </div>
    </PrintAlert>
  )
}
