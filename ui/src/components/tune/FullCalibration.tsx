import { ArrowDownToLine, Grid3x3, Waves } from 'lucide-react'
import { Card, confirm } from '../ui'
import { t } from '../../i18n'
import { href } from '../../lib/router'
import { errorText } from '../../lib/browser'
import { createStore, useStore } from '../../lib/store'
import { printer, runGcode, usePrinter } from '../../state/printer'
import { useWarnings } from '../../state/warnings'
import { toast } from '../toast'
import { BED_SCRIPT, calibrationBlock, savedShaper, SHAPER_SCRIPT, shaperWarning, shaperWarningActive } from './full-calibration'

type Operation = 'shaper' | 'bed'
type BedResult = 'not-run' | 'confirmed' | 'unconfirmed'
type Progress = { shaperDone: boolean; bedResult: BedResult; active: Operation | 'confirming' | null; error: string | null }

// The command survives navigating between Tune tabs. Only a browser reload loses this transient state.
const progress = createStore<Progress>({ shaperDone: false, bedResult: 'not-run', active: null, error: null })
let interrupted = false
printer.subscribe(() => {
  const state = printer.get()
  if ((progress.get().active === 'shaper' || progress.get().active === 'bed') && (state.conn !== 'open' || state.klippy !== 'ready')) interrupted = true
})

async function run(step: Operation, canRunBed: boolean) {
  if (progress.get().active || (step === 'bed' && (!canRunBed || shaperWarningActive(printer.get())))) return
  if (calibrationBlock(printer.get(), step === 'shaper')) return
  progress.set((s) => ({ ...s, active: 'confirming' }))
  const ok = await confirm({
    title: step === 'bed' ? t('tune.full.bed_confirm_title') : t('tune.full.shaper_confirm_title'),
    body: step === 'bed' ? t('tune.full.bed_confirm') : t('tune.full.shaper_confirm'),
    confirm: t('tune.full.start'),
  })
  if (!ok || calibrationBlock(printer.get(), step === 'shaper') || (step === 'bed' && shaperWarningActive(printer.get()))) {
    progress.set((s) => ({ ...s, active: null }))
    return
  }
  interrupted = false
  progress.set((s) => ({ ...s, active: step, error: null, bedResult: step === 'bed' ? 'not-run' : s.bedResult }))
  try {
    await runGcode(step === 'shaper' ? SHAPER_SCRIPT : BED_SCRIPT)
    if (interrupted || calibrationBlock(printer.get(), false) === 'offline') {
      progress.set((s) => step === 'bed' ? { ...s, bedResult: 'unconfirmed' } : { ...s, error: t('tune.full.not_confirmed') })
    } else {
      progress.set((s) => step === 'bed' ? { ...s, bedResult: 'confirmed' } : { ...s, shaperDone: true })
    }
  } catch (cause) {
    toast(errorText(cause), 'error')
    progress.set((s) => step === 'bed'
      ? { ...s, bedResult: 'unconfirmed', error: errorText(cause) }
      : { ...s, error: errorText(cause) })
  } finally {
    progress.set((s) => ({ ...s, active: null }))
  }
}

/** QIDI's complete bed procedure comes after input shaper, not before as in M4032. */
export function FullCalibration() {
  const warningIds = useWarnings().map((warning) => warning.id)
  const saved = usePrinter((state) => savedShaper(state.settings, warningIds))
  const shaperBlock = usePrinter((state) => calibrationBlock(state, true))
  const bedBlock = usePrinter((state) => calibrationBlock(state, false))
  const connected = usePrinter((state) => state.conn === 'open' && state.klippy === 'ready')
  const { shaperDone, bedResult, active, error } = useStore(progress, (state) => state)
  const shaperReady = (shaperDone && !warningIds.some(shaperWarning)) || saved
  const bedReady = bedResult === 'confirmed'
  const busy = active !== null
  const blockText = (reason: ReturnType<typeof calibrationBlock>) => reason ? t(`tune.full.block_${reason}`) : null

  return (
    <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-3">
      <Card title={t('tune.full.shaper')} icon={<Waves size={14} />}>
        <div className="grid gap-3">
          <p className="m-0 text-ink-2">{t('tune.full.shaper_detail')}</p>
          <div role="status" aria-live="polite" className="text-[12.5px] text-ink-2">
            {active === 'shaper' ? t('tune.full.shaper_running') : shaperReady ? t('tune.full.shaper_saved') : t('tune.full.shaper_needed')}
          </div>
          {!busy && !shaperBlock && (
            <button type="button" className="btn btn-primary" onClick={() => run('shaper', saved)}>
              {shaperReady ? t('tune.full.shaper_again') : t('tune.full.shaper_start')}
            </button>
          )}
          {!busy && blockText(shaperBlock) && <p className="m-0 text-[12.5px] text-ink-3">{blockText(shaperBlock)}</p>}
        </div>
      </Card>
      <Card title={t('tune.full.bed')} icon={<Grid3x3 size={14} />}>
        <div className="grid gap-3">
          <p className="m-0 text-ink-2">{t('tune.full.bed_detail')}</p>
          <div role="status" aria-live="polite" className="text-[12.5px] text-ink-2">
            {active === 'bed' ? t('tune.full.bed_running') : bedReady ? t('tune.full.bed_saved') : bedResult === 'unconfirmed' ? t('tune.full.bed_unconfirmed') : t('tune.full.bed_needed')}
          </div>
          {bedResult === 'unconfirmed' && (
            <div className="grid justify-items-start gap-2">
              <a className="font-semibold text-accent-ink underline" href={href('tune', 'bed')}>{t('tune.full.review_mesh')}</a>
              {connected && <button type="button" className="btn btn-sm" onClick={() => progress.set((s) => ({ ...s, bedResult: 'confirmed' }))}>{t('tune.full.checked_mesh')}</button>}
            </div>
          )}
          {!busy && bedResult !== 'unconfirmed' && shaperReady && !bedBlock && (
            <button type="button" className="btn btn-primary" onClick={() => run('bed', shaperReady)}>
              {bedReady ? t('tune.full.bed_again') : t('tune.full.bed_start')}
            </button>
          )}
          {!shaperReady ? <p className="m-0 text-[12.5px] text-ink-3">{t('tune.full.shaper_first')}</p> : !busy && blockText(bedBlock) && <p className="m-0 text-[12.5px] text-ink-3">{blockText(bedBlock)}</p>}
        </div>
      </Card>
      <Card title={t('tune.full.offset')} icon={<ArrowDownToLine size={14} />}>
        <div className="grid gap-3">
          <p className="m-0 text-ink-2">{t('tune.full.offset_detail')}</p>
          {bedReady ? <a className="btn btn-primary" href={href('home')}>{t('tune.full.offset_open')}</a> : <p className="m-0 text-[12.5px] text-ink-3">{t('tune.full.bed_first')}</p>}
        </div>
      </Card>
      {error && <div role="alert" className="tone-warn rounded-xl px-3 py-2 lg:col-span-3">{error}</div>}
    </div>
  )
}

export default FullCalibration
