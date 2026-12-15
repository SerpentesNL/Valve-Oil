// QIDI Box state for the UI, derived with the logic ported from the Fluidd fork (src/qidi/). The derivation and the
// commands are in box-model.ts, which has no import-time side effects; this file adds the stores and hooks.
import { useEffect, useState } from 'react'
import { deepEqual, useStore } from '../lib/store'
import { usePrinter, type PrinterState } from './printer'
import { ensureFilamentLists, filamentLists } from './filament-library'
import { QIDI_BOX_EXTERNAL_SLOT, qidiBoxSlotLabel, type QidiBoxToolButton, type QidiBoxSlot, type QidiFilament } from '../qidi/qidi-box'
import { qidiBoxTask } from '../qidi/qidi-box-task'
import { deriveBox, heatLeft, TAG_FORMAT_KEY, tagFormat, type BoxClimate, type BoxState, type Lists, type TagFormat } from './box-model'
import { useDbItem, VALVE_OIL_UI } from './database'

export { QIDI_BOX_EXTERNAL_SLOT, qidiBoxSlotLabel }
export type { QidiBoxSlot, QidiFilament, QidiBoxToolButton }
export { TAG_FORMAT_KEY, tagFormat, tagSets } from './box-model'
export type { TagFormat } from './box-model'
export { boxCommands, boxHeaterMax, boxHeatLimiters, boxSwitch, deriveBox, externalIdle, externalSpoolLoads, externalSpoolUnloadsWithBox, heatLeft, runoutText, shownButtons, slotActions, slotByIndex, slotOverline, slotStatus } from './box-model'
export type { BoxClimate, BoxSetting, BoxState, ShownButtons, SlotActions, SpoolRoll } from './box-model'

// ---- the filaments slots are set from, which the Box pickers offer (filament-library.ts) ----
export { ensureFilamentLists, filamentLists, loadFilamentLists } from './filament-library'

// The Box as last derived, shared by every useBox on the page. The printer store changes several times a second, mostly
// for things the Box doesn't show; a derivation that comes out the same keeps the last object, so its users don't draw
// again.
let derived: { state: PrinterState; lists: Lists; box: BoxState } | null = null
export function sharedBox(state: PrinterState, lists: Lists): BoxState {
  if (derived && derived.state === state && derived.lists === lists) return derived.box
  const box = deriveBox(state, lists)
  derived = { state, lists, box: derived && deepEqual(derived.box, box) ? derived.box : box }
  return derived.box
}

export function useBox(): BoxState {
  const lists = useStore(filamentLists, (l) => l, Object.is)
  const wanted = usePrinter((s) => s.klippy === 'ready' && (Number(s.status.save_variables?.variables?.box_count ?? 0) > 0 || s.status.multi_color_controller != null))
  useEffect(() => {
    if (wanted) ensureFilamentLists()
  }, [wanted])
  return usePrinter((s) => sharedBox(s, lists))
}

export function useBoxPresent() {
  return usePrinter((s) => Number(s.status.save_variables?.variables?.box_count ?? 0) > 0)
}

export function useBoxBusy() {
  return usePrinter((s) => {
    if (s.klippy !== 'ready') return false
    const st = s.status
    return !!st.box_extras?.box_button_state || qidiBoxTask(st) != null
  })
}

/** heatLeft for a Box, from the clock at each render, which runs again every 15 seconds while the Box heats on a timer. */
export function useHeatLeft(c: BoxClimate | undefined): number | null {
  const [, tick] = useState(0)
  const timed = !!c?.target && c.endsAt != null
  useEffect(() => {
    if (!timed) return
    const t = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(t)
  }, [timed])
  return heatLeft(c, Date.now() / 1000)
}

/** The spool tag format last written, from VO UI or the VO screen, and its setter; a write starts on it. */
export function useTagFormat(): [TagFormat, (v: TagFormat) => Promise<void>, boolean] {
  const [stored, save, loaded] = useDbItem<unknown>(VALVE_OIL_UI, TAG_FORMAT_KEY, 'qidi')
  return [tagFormat(stored), (v: TagFormat) => save(tagFormat(v)), loaded]
}
