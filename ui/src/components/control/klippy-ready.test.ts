// The move, temperature, and output controls on Home and Control wait for Klipper to be ready on this connection, while
// the cards keep showing the printer's last state.
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const values = new Map<string, string>()
  const storage = { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => void values.set(k, v), removeItem: (k: string) => void values.delete(k) }
  const media = { matches: false, addEventListener: () => {}, removeEventListener: () => {} }
  vi.stubGlobal('location', new URL('http://printer.test/valve-oil/'))
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('window', { matchMedia: () => media, addEventListener: () => {}, removeEventListener: () => {}, localStorage: storage })
})

import { printer, type KlippyState } from '../../state/printer'
import { t } from '../../i18n'
import { ToolheadCard as ControlToolhead, ZOffsetCard } from './Move'
import { HeatersCard } from './Thermals'
import { PinRow } from './Outputs'
import { ToolheadCard as HomeToolhead } from '../home-deck/ToolheadCard'
import { TempsCard } from '../home-deck/TempsCard'
import { OutputsDeck } from '../home-deck/OutputsCard'

function page(klippy: KlippyState) {
  printer.set((s) => ({
    ...s,
    conn: 'open',
    klippy,
    objects: ['toolhead', 'extruder', 'heater_bed', 'output_pin caselight', 'output_pin beeper'],
    status: {
      print_stats: { state: 'standby' },
      toolhead: { homed_axes: 'xyz', position: [10, 10, 10, 0], axis_minimum: [0, 0, 0, 0], axis_maximum: [300, 300, 300, 0] },
      extruder: { temperature: 25, target: 0, can_extrude: false },
      heater_bed: { temperature: 25, target: 0 },
      gcode_move: { homing_origin: [0, 0, 0.1, 0] },
      'output_pin caselight': { value: 0 },
      'output_pin beeper': { value: 0 },
    },
  }))
}

const render = (card: FunctionComponent) => renderToStaticMarkup(createElement(card))
/** The opening tag of the button or input whose attributes include `attr`. */
const control = (html: string, attr: string) => {
  const at = html.indexOf(attr)
  expect(at, attr).toBeGreaterThan(-1)
  const start = Math.max(html.lastIndexOf('<button', at), html.lastIndexOf('<input', at))
  return html.slice(start, html.indexOf('>', start) + 1)
}
const disabled = (html: string, attr: string) => /\sdisabled=""/.test(control(html, attr))
const target = (name: string) => `aria-label="${t('control.target_stepper.target', { name })}"`

const CASES: [string, FunctionComponent, string][] = [
  ['Control: home Z', ControlToolhead, `title="${t('control.toolhead.home_z')}"`],
  ['Control: Z offset closer', ZOffsetCard, `>${t('control.z_offset.closer')}`],
  ['Control: nozzle target', HeatersCard, target('Nozzle')],
  ['Control: case light', () => createElement(PinRow, { obj: 'output_pin caselight' }), `aria-label="Caselight"`],
  ['Home: home Z', HomeToolhead, `title="${t('control.toolhead.home_z')}"`],
  ['Home: nozzle target', TempsCard, target('Nozzle')],
  ['Home: case light', OutputsDeck, `>${t('home.outputs.case_light')}`],
]

describe('controls while Klipper has not answered on this connection', () => {
  beforeEach(() => page('ready'))

  it.each(CASES)('%s is enabled once Klipper is ready', (_, card, attr) => {
    expect(disabled(render(card), attr)).toBe(false)
  })

  it.each(CASES)('%s waits while Klipper has not answered', (_, card, attr) => {
    page('unknown')
    expect(disabled(render(card), attr)).toBe(true)
  })

  it.each(CASES)('%s waits while Klipper is shut down', (_, card, attr) => {
    page('shutdown')
    expect(disabled(render(card), attr)).toBe(true)
  })
})
