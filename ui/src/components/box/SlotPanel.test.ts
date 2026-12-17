// @vitest-environment happy-dom
import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { button, click, render } from '../../test/dom'
import type { PrinterState } from '../../state/printer'

const sent = vi.hoisted(() => [] as string[])
const data = vi.hoisted(() => ({ printer: null as unknown as PrinterState }))
vi.mock('../control/common', () => ({ send: (gcode: string) => sent.push(gcode) }))
vi.mock('../../state/printer', () => ({ usePrinter: <T,>(select: (s: PrinterState) => T) => select(data.printer) }))
vi.mock('../../state/box', async () => ({
  ...(await vi.importActual<typeof import('../../state/box-model')>('../../state/box-model')),
  ...(await vi.importActual<typeof import('../../qidi/qidi-box')>('../../qidi/qidi-box')),
}))
vi.mock('./BoxUnits', () => ({ SLOT_SPOOL: 38 }))
vi.mock('./BackupDialog', () => ({ BackupButton: () => null }))
vi.mock('./FilamentDialog', () => ({ FilamentDialog: () => null }))

import { deriveBox, slotByIndex } from '../../state/box-model'
import { SlotPanel, TangledNotice } from './SlotPanel'

// 2A (4) and 2B (5) hold filament at their inlets, and Valve Oil marked 2A Tangled.
function panel(index: number) {
  data.printer = {
    conn: 'open', klippy: 'ready', objects: [], console: [], commands: [],
    status: {
      multi_color_controller: {},
      save_variables: { variables: { box_count: 2, enable_box: 1, slot_sync: 'slot-1' } },
      print_stats: { state: 'standby' },
      'box_stepper slot4': { runout_button: 0 },
      'box_stepper slot5': { runout_button: 0 },
      vo_box_runout_continue: { mode: 'pause', tangled: [4] },
    },
  } as unknown as PrinterState
  const box = deriveBox(data.printer, { database: null, databaseError: false })
  return render(createElement(SlotPanel, { box, slot: slotByIndex(box, index)! })).container
}

const buttons = (el: Element) => [...el.querySelectorAll('button')].map((b) => b.textContent!.trim()).filter(Boolean)

describe('a Box slot marked Tangled', () => {
  it('says so and what to do, offers Clear Tangled and Eject, and hides Load', () => {
    const el = panel(4)
    expect([...el.querySelectorAll('*')].map((e) => e.textContent)).toContain('Tangled')
    expect(el.textContent).toContain('Free its filament, then clear Tangled.')
    expect(buttons(el)).toContain('Clear Tangled')
    expect(buttons(el)).toContain('Eject')
    expect(buttons(el)).not.toContain('Load')
  })

  it('leaves a slot not marked as it was', () => {
    const el = panel(5)
    expect(el.textContent).not.toContain('Clear Tangled')
    expect(buttons(el)).toEqual(expect.arrayContaining(['Load', 'Eject']))
  })

  it('clears the mark with VO_BOX_TANGLE_CLEAR, once Klipper is ready', async () => {
    const ready = button(render(createElement(TangledNotice, { slot: 4, ready: true })).container, 'Clear Tangled')!
    expect(ready.disabled).toBe(false)
    await click(ready)
    expect(sent).toEqual(['VO_BOX_TANGLE_CLEAR SLOT=4'])
    expect(button(render(createElement(TangledNotice, { slot: 4, ready: false })).container, 'Clear Tangled')!.disabled).toBe(true)
  })
})
