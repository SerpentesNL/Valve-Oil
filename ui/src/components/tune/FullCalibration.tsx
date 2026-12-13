import { Check, Layers, LoaderCircle, Move } from 'lucide-react'
import { confirm } from '../ui'
import { t } from '../../i18n'
import { href } from '../../lib/router'
import { useStore } from '../../lib/store'
import { printer, runGcode, usePrinter, keepFullSubscription } from '../../state/printer'
import { SaveConfigNotice } from './SaveConfigNotice'
import { TuneCamera, useTuneCamera } from './TuneCamera'
import { calibrationBlock, calibrationSession, type Progress } from './full-calibration'

const session = calibrationSession(printer, runGcode)
session.progress.subscribe(() => {
  const { phase } = session.progress.get()
  keepFullSubscription(phase === 'running' || phase === 'saving' || phase === 'confirming')
})

function start() {
  const page = location.hash
  return session.start(async () => {
    const confirmed = await confirm({
      title: t('tune.full.confirm_title'),
      body: t('tune.full.confirm'),
      confirm: t('tune.full.run'),
    })
    return confirmed && location.hash === page
  })
}

function message(state: Progress) {
  switch (state.phase) {
    case 'running': return [t(`tune.full.${state.op}_running`), t(`tune.full.${state.op}_detail`)]
    case 'saving': return [t('tune.full.saving'), t('tune.full.saving_detail')]
    case 'complete': return [t('tune.full.complete'), t('tune.full.result')]
    case 'failed': return [t('tune.full.failed'), t('tune.full.check')]
    case 'interrupted': return [t('tune.full.interrupted'), state.op === 'bed'
      ? <a className="text-accent-ink underline" href={href('tune', 'bed')}>{t('tune.full.bed_unconfirmed')}</a>
      : t('tune.full.shaper_unconfirmed')]
    default: return [t('tune.full.title'), t('tune.full.prepare')]
  }
}

function Controls({ state }: { state: Progress }) {
  const block = usePrinter(calibrationBlock)
  const action = 'btn btn-primary min-h-12 max-w-full whitespace-normal! px-6! sm:justify-self-end'
  if (state.phase === 'complete') return <button className={action} onClick={session.done}>{t('tune.full.done')}</button>
  if (state.phase === 'running' || state.phase === 'saving') return null
  if (block === 'pending') return <SaveConfigNotice />
  if (block) return <p className="m-0 text-ink-2">{t(`tune.full.block_${block}`)}</p>
  return <button className={action} disabled={state.phase === 'confirming'} onClick={start}>{t('tune.full.start')}</button>
}

export function FullCalibration() {
  const state = useStore(session.progress, (s) => s)
  const camera = useTuneCamera()
  const [title, detail] = message(state)
  const warn = state.phase === 'failed' || state.phase === 'interrupted'
  const complete = state.phase === 'complete'
  return (
    <div className={`grid min-w-0 items-start gap-3.5 ${camera ? 'xl:grid-cols-2' : ''}`}>
      <section className="card grid min-w-0 gap-6 p-4! sm:p-7!">
        <div role={warn ? 'alert' : 'status'}>
          <h2 className={`m-0 text-xl font-bold sm:text-2xl ${complete ? 'text-good' : warn ? 'text-warn' : ''}`}>{title}</h2>
          <p className="mb-0 mt-2 text-ink-2">{detail}</p>
          {state.phase === 'failed' && <p className="mb-0 text-sm [overflow-wrap:anywhere]">{state.error}</p>}
        </div>
        <ol className="m-0 grid list-none gap-4 p-0">
          {(['shaper', 'bed'] as const).map((op) => {
            const saved = complete || (op === 'shaper' && 'op' in state && state.op === 'bed')
            const active = state.phase === 'saving' ? op === 'shaper' : state.phase === 'running' && state.op === op
            const Icon = saved ? Check : active ? LoaderCircle : op === 'shaper' ? Move : Layers
            return (
              <li key={op} aria-current={active ? 'step' : undefined} className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 sm:grid-cols-[auto_1fr_auto]">
                <span className={`row-span-2 grid size-11 place-items-center rounded-full sm:row-span-1 ${saved ? 'bg-good-tint text-good' : 'bg-accent/10 text-accent-ink'}`}>
                  <Icon aria-hidden size={22} className={active ? 'motion-safe:animate-spin' : ''} />
                </span>
                <span className={`font-semibold sm:text-lg ${active ? 'text-accent-ink' : ''}`}>{t(`tune.full.${op}`)}</span>
                {saved && <span className="text-sm text-good">{t('tune.full.saved')}</span>}
              </li>
            )
          })}
        </ol>
        <Controls state={state} />
      </section>
      {camera && <TuneCamera card tall />}
    </div>
  )
}
