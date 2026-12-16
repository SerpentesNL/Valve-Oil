import { useState } from 'react'
import { Loader2, Play } from 'lucide-react'
import { attempt } from '../toast'
import { runGcode } from '../../state/printer'
import { slotByIndex, useBox } from '../../state/box'
import { resumeSlot, retryOffered, type RunoutStatus } from '../../state/runout'
import { QIDI_BOX_EXTERNAL_SLOT, qidiBoxSlotLabel } from '../../qidi/qidi-box'
import { t } from '../../i18n'

/**
 * On a print paused because a Box slot or the external spool ran out: what ran out and the sources the printer offers,
 * each continuing the print from that source with VO_RUNOUT_CONTINUE. The printer picks them by the material family
 * that ran out, with the one the runout setting would pick first, and offers the external spool after a Box slot runout. A
 * new spool in the slot that ran out shows up as a choice too. After the Box couldn't feed a slot (a tangled spool) the
 * external spool isn't offered, and continuing unloads that slot first. The print's Resume carries on from the tool's
 * slot: what ran out, or the slot a Box load during the pause moved the tool to.
 */
export function RunoutContinue({ runout, resuming }: { runout: RunoutStatus; resuming: boolean }) {
  const box = useBox()
  // From the click until Klipper reports the continue, so a second click doesn't wait on the next status.
  const [sent, setSent] = useState<number | null>(null)
  const loading = runout.continuing ?? sent
  const busy = loading != null || resuming
  const external = runout.source === 'external'
  const tangled = runout.cause === 'tangled'
  const family = runout.family
  const label = (index: number) => slotByIndex(box, index)?.label ?? qidiBoxSlotLabel(index)
  const slot = label(runout.slot)
  const go = async (index: number) => {
    if (busy) return
    setSent(index)
    try {
      await attempt(() => runGcode(`VO_RUNOUT_CONTINUE SLOT=${index}`))
    } finally {
      setSent(null)
    }
  }
  const choice = (index: number) => {
    const s = slotByIndex(box, index)
    const suggestion = index === runout.suggested
    return (
      <button
        key={index}
        className={`btn h-auto min-h-9 min-w-0 justify-start gap-2 py-1.5 text-left whitespace-normal ${suggestion ? 'btn-primary' : ''} ${index === QIDI_BOX_EXTERNAL_SLOT ? '@min-[400px]:col-span-2' : ''}`}
        disabled={busy}
        onClick={() => go(index)}
      >
        {loading === index ? <Loader2 size={14} className="spin flex-none" /> : <Play size={14} className="flex-none" />}
        {index === QIDI_BOX_EXTERNAL_SLOT ? (
          <span className="min-w-0">
            <span className="font-semibold">{t('home.runout.external')}</span>
            <span className="block text-[11.5px] font-medium opacity-80">{t('home.runout.external_sub')}</span>
          </span>
        ) : (
          <>
            {s?.color ? <span className="swatch flex-none" style={{ background: s.color }} /> : null}
            <span className="min-w-0">
              <span className="font-semibold">{label(index)}</span>
              <span className="opacity-80"> · {index === runout.slot ? t('home.runout.refilled') : (s?.name ?? s?.type ?? t('home.runout.unknown_filament'))}</span>
              {suggestion && <span className="block text-[11.5px] font-medium opacity-80">{t('home.runout.suggested')}</span>}
            </span>
          </>
        )}
      </button>
    )
  }
  const from = resumeSlot(runout, box.toolMap)
  const moved = from !== runout.slot
  const resume = !retryOffered(runout, box)
    ? ''
    : moved
      ? t('home.runout.resume_from', { slot: label(from) })
      : external
        ? ''
        : tangled
          ? t('home.runout.retry_tangled', { slot })
          : t('home.runout.retry', { slot })
  const why = tangled
    ? family
      ? t('home.runout.hint_tangled', { family })
      : t('home.runout.hint_any', { slot })
    : family
      ? t('home.runout.hint', { slot, family })
      : t('home.runout.hint_any', { slot })
  const hint =
    loading === QIDI_BOX_EXTERNAL_SLOT
      ? t('home.runout.continuing_external')
      : loading != null
        ? t('home.runout.continuing', { slot: label(loading) })
        : `${external ? (family ? t('home.runout.hint_external', { family }) : t('home.runout.hint_external_any')) : why}${resume ? ` ${resume}` : ''}`
  const none = external
    ? family
      ? t('home.runout.none_external', { family })
      : t('home.runout.none_external_any')
    : family
      ? t('home.runout.none_family', { family })
      : t('home.runout.none_loaded')

  return (
    <div className="tone-warn grid gap-2 rounded-lg px-3 py-2 text-ink">
      <div>
        <div className="font-semibold">{external ? t('home.runout.title_external') : tangled ? t('home.runout.title_tangled', { slot }) : t('home.runout.title', { slot })}</div>
        <div className="text-[12.5px] text-ink-2">{hint}</div>
        {external && runout.choices.some((c) => c !== QIDI_BOX_EXTERNAL_SLOT) && <div className="text-[12.5px] text-ink-2">{t('home.runout.hub_note')}</div>}
      </div>
      {runout.error && loading == null && <div className="tone-bad rounded-md px-2.5 py-1.5 text-[12.5px]">{runout.error}</div>}
      {runout.choices.length ? (
        <div className="grid gap-1.5 @min-[400px]:grid-cols-2">{runout.choices.map(choice)}</div>
      ) : (
        <div className="text-[12.5px] text-ink-2">{none}</div>
      )}
      {/* After a Box load moved the tool, the tangled slot's filament has already left the toolhead. */}
      {tangled && !moved && runout.choices.length > 0 && <div className="text-[12.5px] text-ink-2">{t('home.runout.tangled_note', { slot })}</div>}
    </div>
  )
}
