// @vitest-environment happy-dom
import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act, render } from '../../test/dom'
import type { PrinterState } from '../../state/printer'

const sent = vi.hoisted(() => [] as string[])
const data = vi.hoisted(() => ({ printer: null as unknown as PrinterState }))
vi.mock('../control/common', () => ({ send: (gcode: string) => sent.push(gcode) }))
vi.mock('../../state/printer', () => ({ usePrinter: <T,>(select: (s: PrinterState) => T) => select(data.printer), useKlippyReady: () => true }))
vi.mock('../../state/box', () => ({ useBoxPresent: () => false }))
vi.mock('./fluidd', () => ({ useUiSetting: () => [false, () => {}] }))

import { PrinterSettings } from './PrinterSettings'

function page(variables: Record<string, unknown> = {}) {
  data.printer = {
    conn: 'open', klippy: 'ready', console: [], commands: [], settings: {},
    objects: ['vo_quiet_hours', 'fan_generic chamber_circulation_fan', 'neopixel RGB', 'vo_beeper'],
    status: { save_variables: { variables } },
  } as unknown as PrinterState
  sent.length = 0
  return render(createElement(PrinterSettings)).container
}

const hourSelect = (el: Element, label: string) => el.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!
function pick(select: HTMLSelectElement, hour: number) {
  act(() => {
    select.value = String(hour)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('Quiet hours in Settings → Printer', () => {
  it('shows its rows, the hours from the saved window', () => {
    const el = page({ vo_quiet_hours: 1, vo_quiet_hours_start: 21, vo_quiet_hours_end: 6 })
    for (const title of ['Quiet hours', 'Hours', 'Print speed', 'Exhaust fan limit', 'Lights off', 'Beeper off']) expect(el.textContent).toContain(title)
    expect(el.textContent).toContain('Prints run at this share of their speed and acceleration.')
    expect(el.textContent).toContain('Not during a print with timelapse on.')
    expect(hourSelect(el, 'Start hour').value).toBe('21')
    expect(hourSelect(el, 'End hour').value).toBe('6')
  })

  it('saves both hours when they make a window', () => {
    const el = page()
    pick(hourSelect(el, 'Start hour'), 23)
    expect(sent).toEqual(['SAVE_VARIABLE VARIABLE=vo_quiet_hours_start VALUE=23\nSAVE_VARIABLE VARIABLE=vo_quiet_hours_end VALUE=8'])
  })

  it("doesn't save a start equal to the end, and asks for different hours until they differ", () => {
    const el = page()
    pick(hourSelect(el, 'Start hour'), 8)
    expect(sent).toEqual([])
    expect(el.textContent).toContain('Pick a different start and end hour.')
    expect(hourSelect(el, 'Start hour').value).toBe('8')
    pick(hourSelect(el, 'End hour'), 9)
    expect(sent).toEqual(['SAVE_VARIABLE VARIABLE=vo_quiet_hours_start VALUE=8\nSAVE_VARIABLE VARIABLE=vo_quiet_hours_end VALUE=9'])
    expect(el.textContent).not.toContain('Pick a different start and end hour.')
  })
})
