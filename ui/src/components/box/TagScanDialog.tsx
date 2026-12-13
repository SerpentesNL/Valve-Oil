import { useEffect, useRef, useState } from 'react'
import { Dialog } from '../ui'
import { t } from '../../i18n'
import { runGcode, usePrinter } from '../../state/printer'
import { boxCommands, slotActions, type BoxState, type QidiBoxSlot } from '../../state/box'
import { scanResult } from '../../state/box-model'

export function TagScanDialog({ box, slot, onClose }: { box: BoxState; slot: QidiBoxSlot; onClose: () => void }) {
  const online = usePrinter((s) => s.conn === 'open' && !s.connLost && s.klippy === 'ready')
  const [after] = useState(box.scanJob?.run)
  const [phase, setPhase] = useState<'confirm' | 'scan' | 'accept' | 'failed'>('confirm')
  const sent = useRef(false)
  const current = after !== undefined && online && !box.mappingLocked && slotActions(box, slot).scan
  const confirm = phase === 'confirm' && current && box.scanJob?.run === after
  const result = phase === 'scan' && after !== undefined ? scanResult(box, slot, after) : null
  const choices = typeof result === 'object' && current ? result : null
  const [choice, setChoice] = useState<{ id: string; tag: string }>()
  const selected = choices && choice?.id === choices.id && choices.tags.some((item) => item.tag === choice.tag) ? choice : null
  useEffect(() => {
    if (!online) onClose()
  }, [online, onClose])

  function start() {
    if (!confirm || sent.current) return
    sent.current = true
    setPhase('scan')
    void runGcode(boxCommands.scan(slot.index, after)).catch(() => setPhase('failed'))
  }
  function accept() {
    if (!selected || phase !== 'scan') return
    setPhase('accept')
    void runGcode(boxCommands.acceptScan(slot.index, selected.id, selected.tag)).then(onClose, () => setPhase('failed'))
  }
  const message = confirm ? t('box.scan.confirm', { slot: slot.label })
    : phase === 'failed' || result === 'failed' ? t('box.scan.failed')
    : phase === 'accept' ? t('common.loading')
    : result === 'running' || result === 'waiting' ? t('box.scan.running')
    : result === 'empty' ? t('box.scan.empty')
    : choices ? t('box.scan.choose', { slot: slot.label }) : t('box.scan.expired')
  return (
    <Dialog open onClose={onClose} title={t('box.scan.title', { slot: slot.label })} footer={
      <>
        <button className="btn" onClick={onClose}>{confirm || choices ? t('common.cancel') : t('common.close')}</button>
        {confirm && <button className="btn btn-primary" onClick={start}>{t('box.scan.start')}</button>}
        {choices && <button className="btn btn-primary" disabled={!selected} onClick={accept}>{t('box.scan.use', { slot: slot.label })}</button>}
      </>
    }>
      <p role="status">{message}</p>
      {choices && <div className="mt-3 grid gap-2">
        {choices.tags.map(({ tag, hits, colors, sets_name, brand, material }) => (
          <label key={tag} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3">
            <input type="radio" name="scan-tag" checked={selected?.tag === tag} onChange={() => setChoice({ id: choices.id, tag })} />
            <span className="min-w-0 break-words">
              <strong>{[brand, material].filter(Boolean).join(' ') || sets_name || t('box.unknown_filament')}</strong>
              <span className="flex flex-wrap gap-2">
                {colors?.filter((c) => /^[0-9a-f]{6}$/i.test(c)).map((c, i) => <span className="inline-flex items-center gap-1" key={i}>
                  <span className="size-4 rounded-full border" style={{ backgroundColor: `#${c}` }} />#{c}
                </span>)}
              </span>
              <span className="text-sm text-ink-2">{tag} · {t('box.scan.hits', { n: hits })}</span>
            </span>
          </label>
        ))}
      </div>}
    </Dialog>
  )
}
