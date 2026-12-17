// Time left in a bed dry and a Box's timed heat, on a browser whose clock is an hour behind the printer's.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

const HOUR = 3600
vi.hoisted(() => vi.stubGlobal('location', new URL('http://printer.test/valve-oil/')))
vi.mock('./printer', async (importOriginal) => ({ ...(await importOriginal<typeof import('./printer')>()), printerNow: () => Date.now() / 1000 + 3600 }))

import { printer, type PrinterState } from './printer'
import { useBedDryLeft } from './job'
import { useHeatLeft } from './box'
import type { BoxClimate } from './box-model'

const shown = (hook: () => number | null) => Number(renderToStaticMarkup(createElement(() => String(hook()))))

it('counts a bed dry down by the printer’s clock', () => {
  const printerTime = Date.now() / 1000 + HOUR
  printer.set((s) => ({ ...s, status: { vo_bed_dry: { temperature: 80, end_time: printerTime + 2 * HOUR } } as PrinterState['status'] }))
  expect(shown(useBedDryLeft)).toBe(2 * HOUR)
})

it('counts a Box’s timed heat down by the printer’s clock', () => {
  const climate: BoxClimate = { box: 1, humidity: null, temperature: 40, target: 50, heater: 'heater_box1', endsAt: Date.now() / 1000 + HOUR + 8 * HOUR }
  expect(shown(() => useHeatLeft(climate))).toBe(8 * HOUR)
})
