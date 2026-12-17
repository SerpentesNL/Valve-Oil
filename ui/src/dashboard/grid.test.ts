import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DashboardGrid } from './grid'
import { DashboardDefinitionError, positionFlow, resolveLayout } from './resolve'
import { regionPage, stack } from './region-page'
import type { Block, DashboardSize, GridDefinition, PageDefinition, WidgetRegistry } from './model'

const widgets: WidgetRegistry = {
  camera: { kind: 'widget', render: () => createElement('button', null, 'Camera'), label: 'Camera' },
  print: { kind: 'widget', render: () => createElement('button', null, 'Print'), label: 'Print' },
  console: { kind: 'widget', render: () => createElement('input', { defaultValue: 'draft' }), label: 'Console' },
  header: { kind: 'region', render: () => createElement('h1', null, 'Header') },
}
const blocks: Block[] = [
  { id: 'camera', kind: 'widget', widget: 'camera' },
  { id: 'print', kind: 'widget', widget: 'print' },
  { id: 'console', kind: 'widget', widget: 'console' },
  { id: 'header', kind: 'region', widget: 'header' },
]
const flow = (columns: number, placements: GridDefinition['placements']): GridDefinition => ({ mode: 'flow', columns, gap: 14, placements })
const desktop = flow(2, [
  { id: 'camera', x: 0, y: 0, width: 2, sizing: 'intrinsic' },
  { id: 'print', x: 0, y: 1, width: 1, sizing: 'intrinsic' },
  { id: 'console', x: 1, y: 1, width: 1, sizing: 'fill' },
  { id: 'header', x: 0, y: 2, width: 1, sizing: 'intrinsic' },
])
const tablet = flow(2, desktop.placements)
const phone = flow(1, ['print', 'camera', 'console', 'header'].map((id, y) => ({ id, x: 0, y, width: 1, sizing: 'intrinsic' })))
const definition: PageDefinition<'home'> = {
  route: 'home', allowedKinds: ['camera', 'print', 'console', 'header'], blocks, registry: widgets,
  template: { id: 'normal', sizes: { desktop, tablet, phone } },
}
const at = (size: DashboardSize) => resolveLayout(definition, size)

function failure(page: PageDefinition, size: DashboardSize, code: DashboardDefinitionError['code']) {
  expect(() => resolveLayout(page, size)).toThrow(DashboardDefinitionError)
  try { resolveLayout(page, size) } catch (error) { expect(error).toMatchObject({ code }) }
}

describe('dashboard definition', () => {
  it('resolves all sizes in their own reading order with stable IDs', () => {
    expect(at('phone').blocks.map((block) => block.id)).toEqual(['print', 'camera', 'console', 'header'])
    expect(at('desktop').blocks.map((block) => block.id)).toEqual(['camera', 'print', 'console', 'header'])
    expect(at('desktop').blocks.map((block) => block.block)).toEqual([blocks[0], blocks[1], blocks[2], blocks[3]])
  })
  it('advances independent stacks under a spanning camera', () => {
    const layout = at('desktop')
    const placed = positionFlow(layout, { camera: 200, print: 400, console: 60, header: 20 })
    expect(placed.positions).toEqual([
      { id: 'camera', top: 0, height: 200 },
      { id: 'print', top: 214, height: 400 },
      { id: 'console', top: 214, height: 60 },
      { id: 'header', top: 628, height: 20 },
    ])
    expect(placed.height).toBe(648)
  })
  it('keeps keyed panels and native scroll ownership in the renderer', () => {
    const html = renderToStaticMarkup(createElement(DashboardGrid, { layout: at('desktop'), blocks, registry: widgets }))
    expect((html.match(/data-dashboard-id=/g) ?? [])).toHaveLength(4)
    expect(html).toContain('data-sizing="fill"')
    expect(html).toContain('grid-column:1 / span 2')
    expect(html).not.toContain('overflow:hidden')
    expect(html).toContain('value="draft"')
  })
  it('rejects unknown, duplicate and forbidden kinds before rendering', () => {
    failure({ ...definition, blocks: [...blocks, { id: 'print', kind: 'widget', widget: 'print' }] }, 'desktop', 'duplicate-id')
    failure({ ...definition, allowedKinds: ['camera'] }, 'desktop', 'outside-allowlist')
    failure({ ...definition, blocks: [...blocks, { id: 'broken', kind: 'widget', widget: 'missing' }] }, 'desktop', 'outside-allowlist')
    failure({ ...definition, template: { ...definition.template, sizes: { ...definition.template.sizes, phone: flow(1, [{ id: 'camera', x: 0, y: 0, width: 1, sizing: 'invalid' as 'intrinsic' }]) } } }, 'phone', 'invalid-placement')
    failure({ ...definition, template: { ...definition.template, sizes: { ...definition.template.sizes, phone: flow(1, [{ id: 'unknown', x: 0, y: 0, width: 1, sizing: 'intrinsic' }]) } } }, 'phone', 'unknown-id')
  })
  it('lets an editor hold DOM order and move one live frame without duplicating widgets', () => {
    const html = renderToStaticMarkup(createElement(DashboardGrid, {
      layout: at('desktop'), blocks, registry: widgets,
      editor: { toolbar: null, panelOrder: ['print', 'camera', 'console', 'header'],
        panelStyle: (id) => id === 'camera' ? { transform: 'translate(13px, 26px)' } : undefined },
    }))
    expect([...html.matchAll(/data-dashboard-id="(.*?)"/g)].map((match) => match[1])).toEqual(['print', 'camera', 'console', 'header'])
    expect(html).toContain('transform:translate(13px, 26px)')
    expect((html.match(/<button>Camera<\/button>/g) ?? [])).toHaveLength(1)
    expect((html.match(/value="draft"/g) ?? [])).toHaveLength(1)
  })
  it('rejects repeated group members, nested groups and duplicate placement', () => {
    const group: Block = { id: 'tools', kind: 'group', widgets: ['camera', 'console'], active: 'camera' }
    failure({ ...definition, blocks: [...blocks, { ...group, widgets: ['camera', 'camera'] }] }, 'desktop', 'invalid-group')
    failure({ ...definition, blocks: [...blocks, group, { id: 'outer', kind: 'group', widgets: ['tools'], active: 'tools' }] }, 'desktop', 'invalid-group')
    const compact = { ...definition, blocks: [...blocks, group], template: { ...definition.template, sizes: {
      ...definition.template.sizes,
      phone: flow(1, [{ id: 'tools', x: 0, y: 0, width: 1, sizing: 'intrinsic' }]),
    } } }
    expect(resolveLayout(compact, 'phone').blocks.map((item) => item.id)).toEqual(['tools'])
    expect(resolveLayout(compact, 'desktop').blocks.map((item) => item.id)).toEqual(['camera', 'print', 'console', 'header'])
    failure({ ...compact, template: { ...compact.template, sizes: { ...compact.template.sizes, phone: flow(1, [
      { id: 'tools', x: 0, y: 0, width: 1, sizing: 'intrinsic' },
      { id: 'camera', x: 0, y: 1, width: 1, sizing: 'intrinsic' },
    ]) } } }, 'phone', 'duplicate-id')
    failure({ ...definition, template: { ...definition.template, sizes: { ...definition.template.sizes, desktop: flow(2, [...desktop.placements, desktop.placements[0]]) } } }, 'desktop', 'duplicate-id')
  })
  it('renders group tabs with one active widget, keyboard controls, and an inert edit preview', () => {
    const group: Block = { id: 'tools', kind: 'group', widgets: ['camera', 'console'], active: 'console' }
    const grouped = { ...definition, blocks: [...blocks, group], template: { ...definition.template, sizes: {
      ...definition.template.sizes,
      phone: flow(1, [{ id: 'tools', x: 0, y: 0, width: 1, sizing: 'intrinsic' }]),
    } } }
    const html = renderToStaticMarkup(createElement(DashboardGrid, {
      layout: resolveLayout(grouped, 'phone'), blocks: grouped.blocks, registry: widgets,
      editor: { toolbar: null, decoratePanel: () => createElement('button', null, 'Move') },
    }))
    expect(html).toContain('role="tablist"')
    expect(html).toContain('aria-selected="true"')
    expect(html).toContain('aria-labelledby=')
    expect(html).toContain('inert=""')
    expect(html).toContain('Move')
    expect(html).toContain('value="draft"')
    expect(html).not.toContain('<button>Camera</button>')
  })
  it('validates explicit rectangles and removes dormant widgets without changing saved membership', () => {
    const cells: GridDefinition = { mode: 'cells', columns: 2, gap: 8, placements: [
      { id: 'print', x: 0, y: 0, width: 1, height: 5, sizing: 'cells' },
      { id: 'console', x: 1, y: 0, width: 1, height: 5, sizing: 'cells' },
    ] }
    const page = { ...definition, registry: { ...widgets, console: { ...widgets.console, available: false } }, template: { ...definition.template, sizes: { ...definition.template.sizes, desktop: cells } } }
    expect(resolveLayout(page, 'desktop').blocks.map((block) => block.id)).toEqual(['print'])
    failure({ ...page, registry: widgets, template: { ...page.template, sizes: { ...page.template.sizes, desktop: { ...cells, placements: cells.placements.map((p) => ({ ...p, x: 0 })) } } } }, 'desktop', 'invalid-placement')
    failure({ ...page, template: { ...page.template, sizes: { ...page.template.sizes, desktop: { ...cells, placements: [{ ...cells.placements[0], width: 3 }] } } } }, 'desktop', 'invalid-placement')
  })
})

describe('regionPage', () => {
  it('builds the definition a page of regions spells out', () => {
    const header = () => 'Header'
    const queue = () => 'Queue'
    const grid = stack(['header', 'queue'])
    const phone = stack(['queue'])
    expect(regionPage({ route: 'history', title: 'History', regions: { header, queue: { available: false, render: queue } }, grid, phone, layout: 'jobs' })).toEqual({
      route: 'history',
      title: 'History',
      allowedKinds: ['header', 'queue'],
      blocks: [{ id: 'header', kind: 'region', widget: 'header' }, { id: 'queue', kind: 'region', widget: 'queue' }],
      registry: { header: { kind: 'region', render: header }, queue: { kind: 'region', available: false, render: queue } },
      template: { id: 'jobs', sizes: { desktop: grid, tablet: grid, phone } },
    })
    expect(grid).toEqual({ mode: 'flow', columns: 1, gap: 14, placements: [{ id: 'header', x: 0, y: 0, width: 1, sizing: 'intrinsic' }, { id: 'queue', x: 0, y: 1, width: 1, sizing: 'intrinsic' }] })
    expect(regionPage({ route: 'system', regions: {}, grid }).template).toEqual({ id: 'system', sizes: { desktop: grid, tablet: grid, phone: grid } })
  })
})
