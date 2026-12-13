import { useState } from 'react'
import { House } from 'lucide-react'
import { useObject, usePrinter } from '../../state/printer'
import { send, useHomedAxes } from '../control/common'
import { reopenHelper } from './HelperDialogs'
import { homingStatus } from './tabs'
import { t } from '../../i18n'

/** Tune's header: what is homed, since most tools need it, with Home all and a way back into a running helper. */
export function HomingStatus() {
  const [homing, setHoming] = useState(false)
  const homedAxes = useHomedAxes()
  const printState = usePrinter((s) => s.status.print_stats?.state as string | undefined)
  const idleState = usePrinter((s) => s.status.idle_timeout?.state as string | undefined)
  const manual = !!useObject('manual_probe').is_active
  const screws = !!useObject('bed_screws').is_active
  const { homed, axes, hint, canHome } = homingStatus(homedAxes, printState, idleState, homing)
  const homeAll = async () => {
    setHoming(true)
    try { await send('G28') } finally { setHoming(false) }
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className={`pill ${homing ? 'tone-info' : homed ? 'tone-good' : 'tone-muted'}`}>
        {homing ? t('tune.calibrate.homing') : homed ? t('tune.calibrate.homed') : axes ? t('tune.calibrate.homed_axes', { axes }) : t('tune.calibrate.not_homed')}
      </span>
      {hint && <span className="text-[12.5px] text-ink-3 max-sm:order-last max-sm:basis-full">{t('tune.calibrate.need_home')}</span>}
      {manual && (
        <button className="btn btn-sm btn-primary" onClick={() => reopenHelper('manual')}>
          {t('tune.shared.manual_probe')}
        </button>
      )}
      {screws && (
        <button className="btn btn-sm btn-primary" onClick={() => reopenHelper('screws')}>
          {t('tune.shared.bed_screws_adjust')}
        </button>
      )}
      <button className={`btn btn-sm ${homed ? '' : 'btn-primary'}`} disabled={!canHome} onClick={homeAll}>
        <House size={14} /> {t('tune.shared.home_all')}
      </button>
    </div>
  )
}
