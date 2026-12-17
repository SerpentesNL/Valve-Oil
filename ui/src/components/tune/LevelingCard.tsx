import { Check, CircleAlert, Hand, Scale } from 'lucide-react'
import { Card } from '../ui'
import { attempt } from '../toast'
import { useObject, usePrinter, runGcode } from '../../state/printer'
import { createStore, useStore } from '../../lib/store'
import { errorText } from '../../lib/browser'
import { send, whileHoming } from '../control/common'
import { configScrews, probingScrew, screwSummary, tiltScrews, type TiltScrew } from './calibrate'
import { usePrinterFlags, useWidth } from './common'
import { t } from '../../i18n'
import { HelpTip } from './HelpTip'
import { useLeveling } from './bed-tools'
import { ScrewMap, type ScrewState } from './ScrewMap'

type Stage = 'homing' | 'z_tilt' | 'probing'

/** The bed screws check this page started: its stages and the one running, or why it stopped. */
type Check = { state: 'idle' } | { state: 'running'; stages: Stage[]; stage: Stage; since: number } | { state: 'failed'; error: string }
const screwCheck = createStore<Check>({ state: 'idle' })

const STAGE_GCODE: Record<Stage, string> = { homing: 'G28', z_tilt: 'Z_TILT_ADJUST', probing: 'SCREWS_TILT_CALCULATE' }

/**
 * Checks the bed screws as the VO screen does: each stage's command in turn, so the page knows which one runs.
 * VO_CORNER_BED_SCREW_CHECK runs the same commands as one macro, which can't say where it is.
 */
async function runCheck(stages: Stage[]) {
  if (screwCheck.get().state === 'running') return
  for (const stage of stages) {
    screwCheck.set({ state: 'running', stages, stage, since: Date.now() })
    try {
      const run = () => runGcode(STAGE_GCODE[stage])
      await (stage === 'homing' ? whileHoming(run) : run())
    } catch (e) {
      screwCheck.set({ state: 'failed', error: errorText(e) })
      return
    }
  }
  screwCheck.set({ state: 'idle' })
}

/** Klipper's BED_SCREWS_ADJUST, homing first when the printer isn't homed. Its dialog opens while it runs. */
export async function levelByHand(homed: boolean) {
  if (!homed && (await attempt(() => whileHoming(() => runGcode('G28')))) === undefined) return
  send('BED_SCREWS_ADJUST')
}

export function LevelingCard() {
  const { zTilt, screws, byHand } = useLeveling()
  const { busy, homed } = usePrinterFlags()
  const zt = useObject('z_tilt')
  return (
    <Card title={t('tune.calibrate.leveling')} icon={<Scale size={14} />} help={<HelpTip topic="leveling" />}>
      {zTilt && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="section-label">{t('tune.calibrate.z_tilt')}</span>
            <span className={`pill ${zt.applied ? 'tone-good' : 'tone-muted'}`}>
              {zt.applied ? t('tune.calibrate.applied') : t('tune.calibrate.not_applied')}
            </span>
            <span className="flex-1" />
            <button className="btn btn-sm" disabled={busy || !homed} title={homed ? undefined : t('tune.shared.home_first')} onClick={() => send('Z_TILT_ADJUST')}>
              {t('tune.calibrate.z_tilt_adjust')}
            </button>
          </div>
          <p className="m-0 text-[12.5px] text-ink-3">{t('tune.calibrate.z_tilt_hint')}</p>
        </div>
      )}
      {zTilt && (screws || byHand) && <div className="sep my-3.5" />}
      {screws ? (
        <BedScrews zTilt={zTilt} byHand={byHand} />
      ) : (
        byHand && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="section-label">{t('tune.calibrate.bed_screws')}</span>
            <span className="flex-1" />
            {!busy && (
              <button className="btn btn-sm" onClick={() => levelByHand(homed)}>
                <Hand size={14} /> {t('tune.calibrate.level_by_hand')}
              </button>
            )}
          </div>
        )
      )}
    </Card>
  )
}

function StageRow({ done, now, children, extra }: { done: boolean; now: boolean; children: string; extra?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={`grid h-6 w-6 flex-none place-items-center rounded-full ${done ? 'bg-good-tint text-good' : now ? 'bg-accent-tint text-accent-ink' : 'bg-inset text-ink-3'}`}>
        {done ? <Check size={15} /> : <span className={`h-2 w-2 rounded-full ${now ? 'bg-accent' : 'bg-ink-3'}`} />}
      </span>
      <span className={`flex-1 text-[14px] ${done ? 'text-ink-2' : now ? 'font-bold text-accent-ink' : 'text-ink-3'}`}>{children}</span>
      {extra && <span className="num text-[14px] font-bold text-accent-ink">{extra}</span>}
    </div>
  )
}

/** The bed screws check: the bed with each screw's turn, and beside it what the check found or where it is. */
function BedScrews({ zTilt, byHand }: { zTilt: boolean; byHand: boolean }) {
  const { busy, homed } = usePrinterFlags()
  const settings = usePrinter((s) => s.settings)
  const sta = useObject('screws_tilt_adjust')
  const check = useStore(screwCheck, (c) => c)
  const consoleLog = usePrinter((s) => s.console)
  const [ref, width] = useWidth<HTMLDivElement>()
  const list = tiltScrews(settings.screws_tilt_adjust, sta)
  const summary = screwSummary(list)
  const running = check.state === 'running' ? check : null
  const probing = running?.stage === 'probing' ? (probingScrew(configScrews(settings.screws_tilt_adjust), consoleLog, running.since) ?? 0) : null
  const full: Stage[] = zTilt ? ['homing', 'z_tilt', 'probing'] : ['homing', 'probing']
  const idle = !busy && !running

  const state = (i: number): ScrewState => {
    if (running) {
      if (probing == null) return { kind: 'idle' }
      return i < probing ? { kind: 'probed' } : i === probing ? { kind: 'probing' } : { kind: 'waiting' }
    }
    if (check.state === 'failed' || !summary.checked) return { kind: 'idle' }
    const s: TiltScrew = list[i]
    if (s.isBase) return { kind: 'base' }
    if (s.minutes == null) return { kind: 'idle' }
    return { kind: 'turn', minutes: s.minutes, sign: s.sign, level: s.level, offset: s.relativeZ }
  }

  let side
  if (running) {
    const at = running.stages.indexOf(running.stage)
    const label: Record<Stage, string> = { homing: t('tune.calibrate.stage_homing'), z_tilt: t('tune.calibrate.stage_z_tilt'), probing: t('tune.calibrate.stage_probing') }
    side = (
      <div className="grid content-start gap-3">
        <div className="text-[16px] font-bold">{t('tune.calibrate.checking')}</div>
        {running.stages.map((stage, i) => (
          // i18n-ignore: a count of screws
          <StageRow key={stage} done={i < at} now={i === at} extra={stage === 'probing' && probing != null ? `${probing + 1} / ${list.length}` : undefined}>
            {label[stage]}
          </StageRow>
        ))}
        <div className="bar">
          <i style={{ width: `${((at + (probing != null ? (probing + 0.5) / Math.max(1, list.length) : 0.5)) / running.stages.length) * 100}%` }} />
        </div>
      </div>
    )
  } else if (check.state === 'failed') {
    side = (
      <div className="grid content-start gap-2">
        <div className="flex items-center gap-2 text-[16px] font-bold text-bad">
          <CircleAlert size={18} /> {t('tune.calibrate.check_stopped')}
        </div>
        <p className="m-0 text-[13px] text-ink-2">{check.error}</p>
        {idle && (
          <button className="btn btn-primary mt-2" onClick={() => runCheck(full)}>
            {t('tune.calibrate.try_again')}
          </button>
        )}
      </div>
    )
  } else if (summary.checked) {
    const level = summary.toTurn === 0
    const deviation = t('tune.calibrate.max_deviation', { value: (summary.maxDeviation ?? 0).toFixed(3) })
    side = (
      <div className="grid content-start gap-2">
        {level ? (
          <div className="flex items-center gap-2 text-[17px] font-bold text-good">
            <Check size={19} /> {t('tune.calibrate.bed_level')}
          </div>
        ) : (
          <div className="text-[17px] font-bold">{t('tune.calibrate.turn_screws', { count: summary.toTurn })}</div>
        )}
        <span className={`pill ${level ? 'tone-good' : 'tone-warn'} justify-self-start`}>{deviation}</span>
        {!level && <p className="m-0 text-[12.5px] text-ink-2">{t('tune.calibrate.turn_hint')}</p>}
        {idle && (
          <div className="mt-2 grid gap-1.5">
            <button className={`btn ${level ? '' : 'btn-primary'}`} onClick={() => runCheck(full)}>
              {t('tune.calibrate.check_again')}
            </button>
            {homed && (
              <button className="btn btn-ghost" onClick={() => runCheck(['probing'])}>
                {t('tune.calibrate.again_no_home')}
              </button>
            )}
          </div>
        )}
      </div>
    )
  } else {
    side = (
      <div className="grid content-start gap-2">
        <div className="text-[16px] font-bold">{t('tune.calibrate.not_checked')}</div>
        <p className="m-0 text-[12.5px] text-ink-2">{zTilt ? t('tune.calibrate.check_hint') : t('tune.calibrate.check_hint_no_tilt')}</p>
        {idle && (
          <button className="btn btn-primary mt-2" onClick={() => runCheck(full)}>
            {t('tune.calibrate.check_screws')}
          </button>
        )}
      </div>
    )
  }

  const wide = width >= 620
  return (
    <div ref={ref} className="grid gap-2.5">
      <span className="section-label">{t('tune.calibrate.bed_screws')}</span>
      <div className={wide ? 'grid grid-cols-[minmax(0,1fr)_240px] items-start gap-4' : 'grid gap-3'}>
        <div className={wide ? '' : 'mx-auto w-full max-w-[460px]'}>
          <ScrewMap screws={list} state={state} />
        </div>
        <div className="grid content-start gap-3">
          {side}
          {byHand && idle && (
            <button className="btn" onClick={() => levelByHand(homed)}>
              <Hand size={15} /> {t('tune.calibrate.level_by_hand')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
