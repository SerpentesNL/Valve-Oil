import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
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
function render(index: number) {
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
  return renderToStaticMarkup(createElement(SlotPanel, { box, slot: slotByIndex(box, index)! }))
}

const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim()).filter(Boolean)

function findButton(node: ReactNode): ReactElement<{ onClick: () => void; disabled: boolean }> | null {
  if (!isValidElement(node)) return null
  if (node.type === 'button') return node as ReactElement<{ onClick: () => void; disabled: boolean }>
  const children = (node.props as { children?: ReactNode }).children
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = findButton(child)
    if (found) return found
  }
  return null
}

describe('a Box slot marked Tangled', () => {
  it('says so and what to do, offers Clear Tangled and Eject, and hides Load', () => {
    const html = render(4)
    expect(html).toMatch(/>Tangled</)
    expect(html).toContain('Free its filament, then clear Tangled.')
    expect(buttons(html)).toContain('Clear Tangled')
    expect(buttons(html)).toContain('Eject')
    expect(buttons(html)).not.toContain('Load')
  })

  it('leaves a slot not marked as it was', () => {
    const html = render(5)
    expect(html).not.toContain('Clear Tangled')
    expect(buttons(html)).toEqual(expect.arrayContaining(['Load', 'Eject']))
  })

  it('clears the mark with VO_BOX_TANGLE_CLEAR, once Klipper is ready', () => {
    const button = findButton(TangledNotice({ slot: 4, ready: true }))!
    expect(button.props.disabled).toBe(false)
    button.props.onClick()
    expect(sent).toEqual(['VO_BOX_TANGLE_CLEAR SLOT=4'])
    expect(findButton(TangledNotice({ slot: 4, ready: false }))!.props.disabled).toBe(true)
  })
})
