import { confirm } from '../ui'
import { t } from '../../i18n'
import { href } from '../../lib/router'
import { useStore } from '../../lib/store'
import { printer, runGcode, usePrinter } from '../../state/printer'
import { useJobActive } from '../../state/job'
import { SaveConfigNotice } from './SaveConfigNotice'
import { calibrationBlock, calibrationSession, currentStep, type Operation } from './full-calibration'

const session = calibrationSession(printer, runGcode)
const steps = ['shaper', 'bed', 'offset'] as const
const action = 'btn min-h-11 max-w-full whitespace-normal! text-center'

function start(op: Operation) {
  const page = location.hash
  return session.run(op, async () => {
    const confirmed = await confirm({
      title: t(`tune.full.${op}_confirm_title`),
      body: t(`tune.full.${op}_confirm`),
      confirm: t(`tune.full.${op}_start`),
    })
    return confirmed && location.hash === page
  })
}

function FirstLayer() {
  const printing = useJobActive()
  return <>
    <p>{printing ? t('tune.full.offset_live') : t('tune.full.offset_detail')}</p>
    <div className="flex flex-wrap gap-2">
      <a className={`${action} btn-primary`} href={href(printing ? 'home' : 'files')}>
        {printing ? t('tune.full.offset_open') : t('tune.full.choose_file')}
      </a>
      {!printing && <button className={action} onClick={session.measureAgain}>{t('tune.full.restart')}</button>}
    </div>
  </>
}

function Measurement({ op }: { op: Operation }) {
  const progress = useStore(session.progress, (s) => s)
  const block = usePrinter((p) => calibrationBlock(p, op))
  if (progress.phase === 'running') return <p>{t(`tune.full.${op}_running`)}</p>
  if (progress.phase === 'confirming') return <p>{t(`tune.full.${op}_detail`)}</p>
  if (block === 'pending') return <SaveConfigNotice />
  if (block) return <>
    <p>{t(`tune.full.block_${block}`)}</p>
    {block === 'shaper' && <button className={action} onClick={session.measureAgain}>{t('tune.full.shaper_again')}</button>}
  </>
  if (progress.phase === 'interrupted' && op === 'bed') return <>
    <p>{t('tune.full.bed_unconfirmed')} <a className="text-accent-ink underline" href={href('tune', 'bed')}>{t('tune.full.review_mesh')}</a></p>
    <div className="flex flex-wrap gap-2">
      <button className={`${action} btn-primary`} onClick={session.checkedMesh}>{t('tune.full.checked_mesh')}</button>
      <button className={action} onClick={() => start(op)}>{t('tune.full.bed_again')}</button>
    </div>
  </>
  return <>
    {progress.phase === 'failed' && <div role="alert" className="tone-warn rounded-xl p-3 [overflow-wrap:anywhere]">{t('tune.full.failed')} {progress.error}</div>}
    <p>{progress.phase === 'interrupted' ? t('tune.full.not_confirmed') : t(`tune.full.${op}_detail`)}</p>
    <div className="flex flex-wrap gap-2">
      <button className={`${action} btn-primary`} onClick={() => start(op)}>{t(`tune.full.${op}_start`)}</button>
      {op === 'bed' && <button className={action} onClick={session.measureAgain}>{t('tune.full.shaper_again')}</button>}
    </div>
  </>
}

export function FullCalibration() {
  const progress = useStore(session.progress, (s) => s)
  const current = usePrinter((p) => currentStep(p, progress))
  return (
    <ol className="card m-0 list-none divide-y divide-line p-0" aria-live="polite">
      {steps.map((step, index) => (
        <li key={step} className="grid min-w-0 gap-3 p-4" aria-current={step === current ? 'step' : undefined}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={`m-0 text-base font-semibold ${step === current ? 'text-accent-ink' : 'text-ink-2'}`}>{t(`tune.full.${step}`)}</h2>
            {index < steps.indexOf(current) && <span className="text-ink-2">{t('tune.full.saved')}</span>}
          </div>
          {step === current && <div className="grid min-w-0 justify-items-start gap-3 text-ink-2 [&_p]:m-0">
            {step === 'offset' ? <FirstLayer /> : <Measurement op={step} />}
          </div>}
        </li>
      ))}
    </ol>
  )
}
