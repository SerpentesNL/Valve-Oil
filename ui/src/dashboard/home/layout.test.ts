import { describe, expect, it, vi } from 'vitest'
import { resolveLayout } from '..'
import { builtIn, resolveHome } from './model'

vi.stubGlobal('location', { search: '', origin: 'http://localhost', protocol: 'http:', host: 'localhost' })
const { homeDefinition } = await import('./layout')

function page(view: 'normal' | 'compact', size: 'desktop' | 'tablet' | 'phone', available = true) {
  const model = builtIn(view)
  const resolved = resolveHome(model, view, size)
  return homeDefinition(resolved, view, model.settings, {
    boxPresent: true, spoolman: available, camera: available,
    cameras: [], jobs: [], renderPrint: () => null,
  })
}

describe('Home dashboard mapping', () => {
  it('uses the real model on all three sizes and both views', () => {
    for (const view of ['normal', 'compact'] as const) for (const size of ['desktop', 'tablet', 'phone'] as const) {
      const model = builtIn(view)
      const resolved = resolveHome(model, view, size)
      const definition = page(view, size)
      const layout = resolveLayout(definition, size)
      expect(layout.blocks.map((block) => block.id)).toEqual(resolved.panels.map((panel) => panel.id))
      expect(layout.blocks.every((block) => block.width > 0 && block.x >= 0)).toBe(true)
      expect(layout.columns).toBe(resolved.grid.tracks)
      expect(layout.gap).toBe(resolved.grid.gap)
    }
  })
  it('keeps dormant memberships and shares a single grouped tools panel', () => {
    const definition = page('compact', 'desktop', false)
    const layout = resolveLayout(definition, 'desktop')
    expect(definition.blocks.some((block) => block.id === 'spoolman')).toBe(true)
    expect(layout.blocks.some((block) => block.id === 'spoolman')).toBe(false)
    expect(layout.blocks.some((block) => block.id === 'camera')).toBe(false)
    expect(layout.blocks.filter((block) => block.id === 'tools')).toHaveLength(1)
    expect(layout.blocks.some((block) => block.id === 'macros' || block.id === 'console')).toBe(false)
    expect(definition.registry.macros.render({ grouped: true })).toMatchObject({ props: { hideTitle: true } })
    expect(definition.registry.console.render({ grouped: true })).toMatchObject({ props: { hideTitle: true, limit: 150 } })
    expect(definition.registry.recent.render({ grouped: false })).toMatchObject({ props: { hideTitle: false, limit: 5 } })
  })
  it('keeps the same live rows in Edit, even with no camera or Spoolman', () => {
    const model = builtIn('normal')
    const measured = Object.fromEntries(model.panels.filter((p) => !['camera', 'spoolman'].includes(p.id)).map(({ id }) => {
      const folded = id === 'console' || id === 'macros'
      return [id, { folded, height: folded ? 52 : 440 }]
    }))
    const resolved = resolveHome(model, 'normal', 'phone', 390, measured)
    const cards = { boxPresent: true, spoolman: false, camera: false, cameras: [], jobs: [], renderPrint: () => null }
    const normal = resolveLayout(homeDefinition(resolved, 'normal', model.settings, cards), 'phone')
    const edit = resolveLayout(homeDefinition(resolved, 'normal', model.settings, {
      ...cards, editor: { toolbar: null, decoratePanel: () => null },
    }), 'phone')
    expect(edit).toEqual(normal)
    expect(edit.blocks.map(({ id, y, height }) => [id, y, height])).toEqual([
      ['filament', 0, 6], ['outputs', 6, 6], ['toolhead', 12, 6], ['temperatures', 18, 6],
      ['print', 24, 6], ['recent', 30, 6], ['macros', 36, 1], ['console', 37, 1],
    ])
  })
  it('maps saved explicit rectangles without a second placement tree', () => {
    const model = builtIn('normal')
    const original = resolveHome(model, 'normal', 'phone')
    model.sizes.phone = { grid: original.grid, rects: Object.fromEntries(original.panels.map((p) => [p.id, p.rect])) }
    const resolved = resolveHome(model, 'normal', 'phone')
    const definition = homeDefinition(resolved, 'normal', model.settings, {
      boxPresent: false, spoolman: true, camera: true,
      cameras: [], jobs: [], renderPrint: () => null,
    })
    const layout = resolveLayout(definition, 'phone')
    expect(layout.mode).toBe('cells')
    expect(layout.blocks.map((block) => [block.id, block.x, block.y, block.width, block.height])).toEqual(
      resolved.panels.map((panel) => [panel.id, panel.rect.x, panel.rect.y, panel.rect.width, panel.rect.height]),
    )
  })
})
