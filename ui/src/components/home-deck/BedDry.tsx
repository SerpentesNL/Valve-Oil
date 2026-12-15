// Drying filament on the bed (Valve Oil's vo_bed_dry): Dry beside Preheat in Home's temperatures card, its dialog, and
// the running dry on Home's print card. The dialog picks a filament from the library, which fills in its drying
// temperature and time, asks for an empty bed, waits while VO_BED_DRY homes and moves the bed down, then says to put the
// spools on the bed. The VO screen's Dry does the same, with the same wording.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Square, Wind } from 'lucide-react'
import { CancelButton, Dialog, SectionLabel, Stepper } from '../ui'
import { FilamentPicker } from '../box/FilamentPicker'
import { libraryFilament } from '../box/filament-choices'
import { attempt, toast } from '../toast'
import { useStore } from '../../lib/store'
import { errorText } from '../../lib/browser'
import { fmtDuration } from '../../lib/format'
import { ensureFilamentLists, filamentLists, useBox } from '../../state/box'
import { useNozzleLimit } from '../../state/filament-library'
import { BED_DRY_HOURS, BED_DRY_TEMP, withinNozzle } from '../../state/filament-library-model'
import { BED_DRY_FALLBACK, BED_DRY_STOP, bedDryCommand, bedDryValues, clampDryHours, clampDryTemp, defaultDryFilament, nextDryStep, toolheadFilamentId, type DryEvent, type DryStep } from '../../state/bed-dry'
import { useBedDry, useBedDryHome, useBedDryLeft } from '../../state/job'
import { runGcode } from '../../state/printer'
import { t } from '../../i18n'

/** Dry, between prints, on a printer with vo_bed_dry. */
export function DryButton() {
  const home = useBedDryHome()
  const [open, setOpen] = useState(false)
  if (!home.dry && !open) return null
  return (
    <>
      {home.dry && (
        <button type="button" className="btn btn-sm px-2! py-0.5! text-[11.5px]" onClick={() => setOpen(true)}>
          <Wind size={12} /> {t('home.dry.dry')}
        </button>
      )}
      {open && <DryDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function DryDialog({ onClose }: { onClose: () => void }) {
  const lists = useStore(filamentLists, (l) => l)
  const maxTemp = useNozzleLimit()
  const database = useMemo(() => withinNozzle(lists.database ?? [], maxTemp), [lists.database, maxTemp])
  const box = useBox()
  const toolhead = toolheadFilamentId(box)
  const running = useBedDry() != null
  const [step, setStep] = useState<DryStep>('form')
  const go = (event: DryEvent) => setStep((s) => nextDryStep(s, event))
  const [filament, setFilament] = useState<string | null>(null)
  const [values, setValues] = useState(BED_DRY_FALLBACK)
  const open = useRef(true)

  useEffect(() => {
    open.current = true
    ensureFilamentLists()
    return () => {
      open.current = false
    }
  }, [])
  // The first pick, once the library has arrived: the filament at the toolhead, else QIDI PLA Basic.
  useEffect(() => {
    if (filament != null || !database.length) return
    const f = defaultDryFilament(database, toolhead)
    if (!f) return
    setFilament(f.id)
    setValues((v) => bedDryValues(f, v))
  }, [database, filament, toolhead])
  // A dry started elsewhere, from the VO screen or another page, ends this one's form.
  useEffect(() => {
    if (running && (step === 'form' || step === 'check')) onClose()
  }, [running, step, onClose])

  const pick = (id: string) => {
    setFilament(id)
    setValues((v) => bedDryValues(libraryFilament(database, id), v))
  }
  const start = async () => {
    go('confirm')
    try {
      await runGcode(bedDryCommand(values.temp, values.hours))
    } catch (e) {
      go('failed')
      toast(errorText(e), 'error')
      return
    }
    go('started')
    // A dialog closed while the printer got ready still says to put the spools on the bed.
    if (!open.current) toast(t('home.dry.spools'))
  }

  const name = libraryFilament(database, filament)?.name ?? '—'
  const footer = {
    form: (
      <>
        <CancelButton onClick={onClose} />
        <button className="btn btn-primary" onClick={() => go('start')}>
          {t('home.dry.start')}
        </button>
      </>
    ),
    check: (
      <>
        <button className="btn" onClick={() => go('back')}>
          {t('common.back')}
        </button>
        <button className="btn btn-primary" onClick={() => void start()}>
          {t('home.dry.start')}
        </button>
      </>
    ),
    preparing: null,
    ready: (
      <button className="btn btn-primary" onClick={onClose}>
        {t('common.done')}
      </button>
    ),
  }[step]

  return (
    <Dialog open onClose={onClose} size={step === 'form' ? 'wide' : undefined} title={t('home.dry.title')} footer={footer}>
      {step === 'form' ? (
        <div className="grid gap-4">
          <div className="grid gap-3.5">
            <div className="grid gap-1">
              <SectionLabel>{t('home.dry.filament')}</SectionLabel>
              <div className="text-[15px] font-semibold">{name}</div>
            </div>
            {database.length > 0 && <FilamentPicker database={database} value={filament} onChange={pick} />}
          </div>
          <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
            <div className="hd-field">
              <span className="k">{t('home.dry.temperature')}</span>
              <Stepper value={values.temp} onChange={(temp) => setValues((v) => ({ ...v, temp: clampDryTemp(temp) }))} step={5} min={BED_DRY_TEMP.min} max={BED_DRY_TEMP.max} unit="°C" label={t('home.dry.temperature')} />
            </div>
            <div className="hd-field">
              <span className="k">{t('home.dry.time')}</span>
              <Stepper
                value={values.hours}
                onChange={(hours) => setValues((v) => ({ ...v, hours: clampDryHours(hours) }))}
                step={1}
                min={BED_DRY_HOURS.min}
                max={BED_DRY_HOURS.max}
                digits={Number.isInteger(values.hours) ? 0 : 1}
                unit={t('home.dry.hours_unit')}
                label={t('home.dry.time')}
              />
            </div>
          </div>
        </div>
      ) : step === 'check' ? (
        <p className="text-[15px]">{t('home.dry.empty_bed')}</p>
      ) : step === 'preparing' ? (
        <p className="flex items-center gap-2 text-[15px]">
          <Loader2 size={16} className="spin" /> {t('home.dry.getting_ready')}
        </p>
      ) : (
        <p className="text-[15px] font-semibold">{t('home.dry.spools')}</p>
      )}
    </Dialog>
  )
}

/** The running dry, on Home's print card: its temperature, the time left, and Stop. */
export function DryRunning() {
  const dry = useBedDry()
  const left = useBedDryLeft()
  if (!dry) return null
  return (
    <div className="mt-1 grid gap-2.5">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="lbl">{t('home.dry.temperature')}</div>
          <div className="num text-[15px] font-semibold">{dry.temperature != null ? `${Math.round(dry.temperature)} °C` : '—'}</div>
        </div>
        <div>
          <div className="lbl">{t('home.dry.time_left')}</div>
          <div className="num text-[15px] font-semibold">{fmtDuration(left)}</div>
        </div>
      </div>
      <button className="btn" onClick={() => void attempt(() => runGcode(BED_DRY_STOP))}>
        <Square size={13} /> {t('home.dry.stop')}
      </button>
    </div>
  )
}
