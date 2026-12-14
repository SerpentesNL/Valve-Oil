import { describe, expect, it } from 'vitest'
import { initialPanels, positions, type Size, type View } from './layout'

for (const view of ['normal', 'compact'] as View[]) {
  describe(view, () => {
    it('contains every widget once and keeps protected widgets standalone', () => {
      const panels = initialPanels(view)
      const ids = panels.flatMap(panel => panel.widgets)
      expect(new Set(ids).size).toBe(10)
      expect(ids).toHaveLength(10)
      for (const id of ['print', 'filament']) expect(panels.find(panel => panel.widgets.includes(id as 'print'))?.widgets).toEqual([id])
    })
    for (const size of ['phone', 'tablet', 'desktop'] as Size[]) {
      it(`places every ${size} panel once without overlap`, () => {
        const panels = initialPanels(view)
        const heights = Object.fromEntries(panels.map((panel, i) => [panel.id, 80 + i * 31]))
        const result = positions(view, size, panels, heights, 14, false)
        expect(Object.keys(result)).toHaveLength(panels.length)
        const rects = Object.values(result).map(value => {
          const [x, width] = value.column.split(' / span ').map(Number)
          const [y, height] = value.row.split(' / span ').map(Number)
          return { x, y, width, height }
        })
        for (let i = 0; i < rects.length; i++) {
          const a = rects[i]
          expect(a.x + a.width - 1).toBeLessThanOrEqual(size === 'phone' ? 1 : size === 'tablet' ? 2 : 4)
          for (const b of rects.slice(i + 1)) expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false)
        }
      })
    }
  })
}

it('keeps Normal phone order and Compact tablet priorities', () => {
  expect(initialPanels('normal').map(panel => panel.id)).toEqual(['camera', 'filament', 'spoolman', 'outputs', 'toolhead', 'temperatures', 'print', 'recent', 'macros', 'console'])
  const panels = initialPanels('compact')
  const heights = Object.fromEntries(panels.map(panel => [panel.id, 100]))
  const p = positions('compact', 'tablet', panels, heights, 8, false)
  expect(p.print.row).toBe('1 / span 100')
  expect(p.temperatures.row).toBe('1 / span 100')
  expect(p.camera.column).toBe('1 / span 2')
  expect(p.camera.row).toBe('109 / span 100')
})
it('does not stretch a folded Console', () => {
  const panels = initialPanels('normal')
  const heights = Object.fromEntries(panels.map(panel => [panel.id, panel.id === 'filament' ? 1000 : 80]))
  const p = positions('normal', 'desktop', panels, heights, 14, false, true)
  expect(p.console.row.endsWith('/ span 80')).toBe(true)
  expect(p.console.minHeight).toBeUndefined()
})
it('keeps removed panels absent and adds a restored panel once', () => {
  const panels = initialPanels('compact').filter(panel => panel.id !== 'recent')
  const p = positions('compact', 'desktop', panels, {}, 8, false)
  expect(p.recent).toBeUndefined()
  panels.push({ id: 'recent', widgets: ['recent'] })
  expect(Object.keys(positions('compact', 'desktop', panels, {}, 8, true))).toHaveLength(panels.length)
})
