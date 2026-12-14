import { beforeAll, describe, expect, it, vi } from 'vitest'
import { positionFlow } from '../dashboard/resolve'
import type { ResolvedLayout } from '../dashboard'

let controlLayout: typeof import('./Control').controlLayout
let consoleLayout: typeof import('./Console').consoleLayout

beforeAll(async () => {
  vi.stubGlobal('location', new URL('http://printer.test/valve-oil/'))
  ;({ controlLayout } = await import('./Control'))
  ;({ consoleLayout } = await import('./Console'))
})

describe('registered tool page regions', () => {
  it('keeps individual Control cards in independent lanes and a chart across both', () => {
    expect(controlLayout('move', 2).placements.map((p) => p.id)).toEqual(['toolhead', 'box-tools', 'extruder', 'z-offset', 'speed-flow'])
    const temperatures = controlLayout('temps', 2)
    expect(temperatures.placements.map((p) => [p.id, p.x, p.width])).toEqual([
      ['chart', 0, 2], ['heaters', 0, 1], ['temperature-fans', 1, 1], ['sensors', 1, 1],
    ])
    expect(positionFlow({ ...temperatures, size: 'desktop', blocks: temperatures.placements.map((p) => ({ ...p, block: { id: p.id, kind: 'region' as const, widget: p.id } })) } satisfies ResolvedLayout,
      { chart: 300, heaters: 400, 'temperature-fans': 100, sensors: 100 }).positions.map(({ id, top }) => [id, top])).toEqual([
      ['chart', 0], ['heaters', 314], ['temperature-fans', 314], ['sensors', 428],
    ])
    expect(controlLayout('limits', 1).placements.every((p) => p.x === 0)).toBe(true)
  })

  it('moves one Console input around output, retaining the same block IDs and full scrollback', () => {
    for (const wide of [false, true]) {
      const normal = consoleLayout(false, wide)
      const flipped = consoleLayout(true, wide)
      expect(normal.placements.map((p) => p.id)).toEqual(wide ? ['output', 'input', 'commands'] : ['output', 'input'])
      expect(flipped.placements.map((p) => p.id)).toEqual(wide ? ['input', 'output', 'commands'] : ['input', 'output'])
      expect(flipped.placements.find((p) => p.id === 'output')?.sizing).toBe('fill')
      expect(normal.placements.find((p) => p.id === 'input')?.sizing).toBe('intrinsic')
    }
  })
})
