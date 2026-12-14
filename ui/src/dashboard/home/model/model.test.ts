import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HomeSession, HOME_KEY, WIDGET_IDS, SIZES, homeSize, builtIn, editHome, emptyRecord, fitRows, homeCatalog, loadHome, resolveHome, saveHome, templateRects, validView, widgetSettings, type HomeView } from './index'

const accepted = (result: ReturnType<typeof editHome>): HomeView => {
  expect(result).toMatchObject({ ok: true })
  if (!result.ok) throw new Error(result.reason)
  expect(validView(result.view)).toBe(true)
  return result.view
}
class StorageFake {
  data = new Map<string, string>()
  refuses = false
  getItem(key: string) { return this.data.get(key) ?? null }
  setItem(key: string, value: string) { if (this.refuses) throw new Error('quota'); this.data.set(key, value) }
}
let store: StorageFake
beforeEach(() => { store = new StorageFake(); vi.stubGlobal('localStorage', store) })
afterEach(() => vi.unstubAllGlobals())

describe('templates and geometry', () => {
  it('keeps the approved Compact desktop lanes populated', () => {
    const rects = templateRects('compact', 'desktop')
    expect(['print', 'filament', 'recent'].map((id) => rects[id].x)).toEqual([0, 0, 0])
    expect(['temperatures', 'toolhead', 'tools'].map((id) => rects[id].x)).toEqual([3, 3, 3])
    expect(rects.camera).toMatchObject({ x: 6, width: 6 })
    expect(rects.outputs.x).toBe(6)
    expect(rects.spoolman.x).toBe(9)
  })

  it('persists wide valid spans and adapts them on a narrower window without changing the saved geometry', () => {
    const wide = accepted(editHome(builtIn('normal'), 'normal', { kind: 'resize', size: 'desktop', id: 'toolhead', width: 2, height: 13, availableWidth: 1920 }))
    expect(validView(wide)).toBe(true)
    const record = { version: 1 as const, active: 'normal' as const, views: { normal: wide, compact: null } }
    expect(saveHome(record, null).status).toBe('saved')
    expect(resolveHome(wide, 'normal', 'desktop', 1600).panels.find((panel) => panel.id === 'toolhead')!.rect.width).toBeGreaterThanOrEqual(3)
    expect(wide.sizes.desktop?.rects.toolhead.width).toBe(2)
  })

  it('preserves implicit phone inheritance after a membership change', () => {
    const removed = accepted(editHome(builtIn('normal'), 'normal', { kind: 'remove', widgets: ['recent'] }))
    expect(removed.sizes).toEqual({})
    const moved = accepted(editHome(removed, 'normal', { kind: 'move', size: 'desktop', ids: ['print'], dx: 0, dy: 80 }))
    expect(moved.sizes.phone).toBeUndefined()
    expect(resolveHome(moved, 'normal', 'phone').panels.findIndex((panel) => panel.id === 'print'))
      .toBeGreaterThan(resolveHome(removed, 'normal', 'phone').panels.findIndex((panel) => panel.id === 'print'))
  })
  it('covers the catalog once and keeps recovery panels standalone at every size and printer state', () => {
    for (const name of ['normal', 'compact'] as const) {
      const view = builtIn(name)
      expect(view.panels.flatMap((p) => p.tabs).sort()).toEqual([...WIDGET_IDS].sort())
      for (const id of ['print', 'filament']) expect(view.panels.find((p) => p.id === id)?.tabs).toEqual([id])
      for (const size of SIZES) {
        const rendered = resolveHome(view, name, size)
        expect(rendered.panels).toHaveLength(view.panels.length)
        expect(rendered.panels.every((p) => p.heightMode === 'intrinsic')).toBe(true)
        expect(rendered.panels.map((p) => p.rect)).toEqual(rendered.panels.map((p) => templateRects(name, size)[p.id]))
        for (const [index, panel] of rendered.panels.entries()) {
          expect(panel.rect.x + panel.rect.width).toBeLessThanOrEqual(rendered.grid.tracks)
          for (const other of rendered.panels.slice(index + 1)) {
            expect(panel.rect.x >= other.rect.x + other.rect.width || other.rect.x >= panel.rect.x + panel.rect.width ||
              panel.rect.y >= other.rect.y + other.rect.height || other.rect.y >= panel.rect.y + panel.rect.height).toBe(true)
          }
        }
      }
    }
    expect(resolveHome(builtIn('normal'), 'normal', 'phone').panels.map((p) => p.id)).toEqual(
      ['camera', 'filament', 'spoolman', 'outputs', 'toolhead', 'temperatures', 'print', 'recent', 'macros', 'console'])
    expect(resolveHome(builtIn('compact'), 'compact', 'phone').panels.at(-1)?.tabs).toEqual(['macros', 'console'])
  })

  it('inherits narrower placement but preserves an explicitly edited phone and the wide placement', () => {
    const wide = accepted(editHome(builtIn('normal'), 'normal', { kind: 'move', size: 'desktop', ids: ['print'], dx: 0, dy: 20 }))
    expect(wide.sizes.tablet).toBeUndefined()
    const tablet = resolveHome(wide, 'normal', 'tablet')
    expect(tablet.panels.find((p) => p.id === 'print')?.rect.y).not.toBe(templateRects('normal', 'tablet').print.y)
    const phone = accepted(editHome(wide, 'normal', { kind: 'move', size: 'phone', ids: ['print'], dx: 0, dy: -30 }))
    expect(phone.sizes.desktop).toEqual(wide.sizes.desktop)
    expect(resolveHome(phone, 'normal', 'phone').panels.map((p) => p.id)).not.toEqual(resolveHome(wide, 'normal', 'phone').panels.map((p) => p.id))
    expect(resolveHome(phone, 'normal', 'tablet')).toEqual(tablet)
  })

  it('maintains legal spans, pushes neighbors and rejects an impossible group atomically', () => {
    const source = builtIn('normal')
    expect(editHome(source, 'normal', { kind: 'resize', size: 'desktop', id: 'camera', width: 6, height: 4 })).toEqual({ ok: true, view: source })
    const moving = accepted(editHome(source, 'normal', { kind: 'move', size: 'desktop', ids: ['filament', 'spoolman'], dx: 3, dy: 0 }))
    expect(moving.sizes.desktop?.rects.filament.x).toBe(3)
    expect(moving.sizes.desktop?.rects.spoolman.x).toBe(3)
    expect(moving.sizes.desktop?.rects.outputs.y).toBeGreaterThan(templateRects('normal', 'desktop').outputs.y)
    const chain = accepted(editHome(source, 'normal', { kind: 'move', size: 'desktop', ids: ['print'], dx: -9, dy: 0 }))
    expect(chain.sizes.desktop!.rects.camera.y).toBeGreaterThan(templateRects('normal', 'desktop').camera.y)
    expect(chain.sizes.desktop!.rects.filament.y).toBeGreaterThan(templateRects('normal', 'desktop').filament.y)
    expect(editHome(source, 'normal', { kind: 'move', size: 'desktop', ids: ['filament', 'spoolman'], dx: 11, dy: 0 })).toEqual({ ok: false, reason: 'no-space' })
    expect(source).toEqual(builtIn('normal'))
    expect(editHome(source, 'normal', { kind: 'resize', size: 'desktop', id: 'toolhead', width: 1, height: 2 })).toEqual({ ok: false, reason: 'no-space' })
  })

  it('swaps two equal singletons halfway and reorders a phone selection as a block', () => {
    const view = builtIn('normal')
    const equal = accepted(editHome(view, 'normal', { kind: 'resize', size: 'desktop', id: 'outputs', width: 3, height: 5 }))
    const swapped = accepted(editHome(equal, 'normal', { kind: 'move', size: 'desktop', ids: ['filament'], dx: 3, dy: 0 }))
    const { filament, outputs } = equal.sizes.desktop!.rects
    expect(swapped.sizes.desktop?.rects.filament).toEqual({ ...filament, x: outputs.x, y: outputs.y })
    expect(swapped.sizes.desktop?.rects.outputs).toEqual({ ...outputs, x: filament.x, y: filament.y })
    const live = resolveHome(swapped, 'normal', 'desktop', 1600, {
      filament: { height: 805, folded: false }, outputs: { height: 805, folded: false },
    })
    expect(live.panels.find(p => p.id === 'filament')!.rect.height).toBe(11)
    expect(live.panels.find(p => p.id === 'outputs')!.rect.height).toBe(5)
    const reordered = accepted(editHome(view, 'normal', { kind: 'move', size: 'phone', ids: ['print', 'recent'], dx: 0, dy: -templateRects('normal', 'phone').print.y }))
    expect(resolveHome(reordered, 'normal', 'phone').panels.slice(0, 2).map((p) => p.id)).toEqual(['print', 'recent'])
    expect(resolveHome(view, 'normal', 'phone').panels[0].id).toBe('camera')
  })

  it('uses the container width and the same cell pitch in both views', () => {
    for (const name of ['normal', 'compact'] as const) {
      for (const [width, tracks] of [[599.9, 1], [600, 6], [1099.9, 6], [1100, 12]]) {
        const home = resolveHome(builtIn(name), name, homeSize(width), width)
        expect(home.grid).toEqual({ tracks, gap: 16 })
        if (width === 1100) expect(home.panels.find((panel) => panel.id === 'toolhead')?.rect.width).toBe(3)
      }
    }
    const camera = builtIn('normal').panels[0]
    expect(fitRows(144, camera)).toBe(2)
    expect(fitRows(145, camera)).toBe(3)
  })

  it('rejects a saved grid other than the automatic one without writing on load', () => {
    const view = builtIn('compact')
    view.sizes.desktop = { grid: { tracks: 8, gap: 8 } as never, rects: templateRects('compact', 'desktop') }
    const raw = JSON.stringify({ version: 1, active: 'compact', views: { normal: null, compact: view } })
    store.setItem(HOME_KEY, raw)
    expect(loadHome().invalid).toEqual(['compact'])
    expect(store.getItem(HOME_KEY)).toBe(raw)
  })

  it('fits bounded content by row rounding, shrinks, and rejects missing measurements all at once', () => {
    const view = builtIn('compact')
    expect(fitRows(100, view.panels[0])).toBe(3)
    expect(fitRows(4000, view.panels[0])).toBe(40)
    const grown = accepted(editHome(view, 'compact', { kind: 'fit', size: 'phone', heights: { print: 900, temperatures: 88 } }))
    expect(grown.sizes.phone?.rects.print.height).toBe(fitRows(900, view.panels[0]))
    expect(grown.sizes.phone?.rects.temperatures.height).toBe(3)
    const stable = accepted(editHome(grown, 'compact', { kind: 'fit', size: 'phone', heights: { print: 900, temperatures: 88 } }))
    expect(stable).toEqual(grown)
    expect(editHome(view, 'compact', { kind: 'fit', size: 'phone', heights: { print: 500, temperatures: 0 } })).toEqual({ ok: false, reason: 'unavailable' })
  })
})

describe('widgets and tabs', () => {
  it('keeps mandatory panels and rejects mixed bulk removal while preserving settings', () => {
    const view = builtIn('normal')
    expect(editHome(view, 'normal', { kind: 'remove', widgets: ['print', 'recent'] })).toEqual({ ok: false, reason: 'protected' })
    const removed = accepted(editHome(view, 'normal', { kind: 'remove', widgets: ['recent', 'spoolman'] }))
    expect(removed.panels.flatMap((p) => p.tabs)).not.toContain('recent')
    expect(removed.settings).toEqual(view.settings)
    const added = accepted(editHome(removed, 'normal', { kind: 'add', widget: 'recent', measurements: { phone: 350 } }))
    expect(added.panels.flatMap((p) => p.tabs).filter((id) => id === 'recent')).toHaveLength(1)
    expect(editHome(added, 'normal', { kind: 'add', widget: 'recent' })).toEqual({ ok: false, reason: 'invalid' })
  })

  it('merges, reorders, transfers, detaches and splits without losing sizes or widget settings', () => {
    let view = builtIn('normal')
    view = accepted(editHome(view, 'normal', { kind: 'settings', widget: 'recent', settings: { rows: 5 } }))
    expect(editHome(view, 'normal', { kind: 'merge', ids: ['print', 'recent'], groupId: 'mixed', size: 'desktop' })).toEqual({ ok: false, reason: 'protected' })
    view = accepted(editHome(view, 'normal', { kind: 'merge', ids: ['recent', 'macros'], groupId: 'reading', size: 'desktop' }))
    expect(view.panels.find((p) => p.id === 'reading')?.tabs).toEqual(['recent', 'macros'])
    expect(SIZES.every((size) => resolveHome(view, 'normal', size).panels.some((panel) => panel.id === 'reading'))).toBe(true)
    expect(view.sizes).toEqual({})
    view = accepted(editHome(view, 'normal', { kind: 'reorder-tabs', id: 'reading', tabs: ['macros', 'recent'] }))
    view = accepted(editHome(view, 'normal', { kind: 'transfer', widget: 'recent', to: 'console', groupId: 'terminal' }))
    expect(view.panels.find((p) => p.id === 'terminal')?.tabs).toEqual(['console', 'recent'])
    expect(view.panels.find((p) => p.id === 'macros')?.tabs).toEqual(['macros'])
    view = accepted(editHome(view, 'normal', { kind: 'detach', widget: 'recent' }))
    expect(view.panels.find((p) => p.id === 'console')?.tabs).toEqual(['console'])
    expect(view.panels.find((p) => p.id === 'recent')?.tabs).toEqual(['recent'])
    view = accepted(editHome(view, 'normal', { kind: 'merge', ids: ['recent', 'console'], groupId: 'again', size: 'phone' }))
    view = accepted(editHome(view, 'normal', { kind: 'split', ids: ['again'] }))
    expect(view.settings.recent.rows).toBe(5)
    expect(view.panels.flatMap((p) => p.tabs).sort()).toEqual([...WIDGET_IDS].sort())
  })

  it('validates display options without changing the full console or printer preferences', () => {
    const original = builtIn('normal')
    expect(editHome(original, 'normal', { kind: 'settings', widget: 'recent', settings: { rows: 7 as 5 } })).toEqual({ ok: false, reason: 'invalid' })
    const changed = accepted(editHome(original, 'normal', { kind: 'settings', widget: 'console', settings: { timestamps: true, lines: 50 } }))
    expect(changed.settings.console).toEqual({ timestamps: true, lines: 50 })
    expect(changed.settings.recent).toEqual(original.settings.recent)
    expect(changed.sizes).toEqual({})
    expect(widgetSettings('camera')).toBeNull()
    expect(widgetSettings('console')).toMatchObject({ lines: [50, 100, 150] })
    const listing = homeCatalog(changed, { spoolman: false })
    expect(listing.find((item) => item.id === 'spoolman')).toMatchObject({ present: true, available: false })
    const removed = accepted(editHome(changed, 'normal', { kind: 'remove', widgets: ['spoolman'] }))
    expect(homeCatalog(removed).find((item) => item.id === 'spoolman')).toMatchObject({ present: false })
    expect(editHome(removed, 'normal', { kind: 'settings', widget: 'console', settings: { timestamps: false, lines: 150 }, fit: { size: 'phone', height: 0, width: 320 } })).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('applies settings and measured height in one undo step', () => {
    const session = new HomeSession()
    session.begin()
    const original = session.view
    expect(session.edit({ kind: 'settings', widget: 'recent', settings: { rows: 5 }, fit: { size: 'phone', height: 500, width: 320 } }).ok).toBe(true)
    expect(session.view.settings.recent.rows).toBe(5)
    expect(session.view.sizes.phone?.rects.recent.height).toBe(fitRows(500, original.panels.find((panel) => panel.id === 'recent')!))
    expect(session.undo()).toBe(true)
    expect(session.view).toEqual(original)
    expect(session.canUndo).toBe(false)
  })
})

describe('browser-local saves and drafts', () => {
  it('restores views independently and refuses malformed or unsafe records without writing over them', () => {
    const normal = accepted(editHome(builtIn('normal'), 'normal', { kind: 'settings', widget: 'recent', settings: { rows: 10 } }))
    const record = { version: 1 as const, active: 'normal' as const, views: { normal, compact: builtIn('compact') } }
    const raw = JSON.stringify(record)
    store.setItem(HOME_KEY, raw)
    const parsed = JSON.parse(raw)
    parsed.views.compact.panels.push(parsed.views.compact.panels[0])
    store.setItem(HOME_KEY, JSON.stringify(parsed))
    const loaded = loadHome()
    expect(loaded.invalid).toEqual(['compact'])
    expect(loaded.record.views.normal).toEqual(normal)
    expect(loaded.record.views.compact).toBeNull()
    expect(store.getItem(HOME_KEY)).toBe(JSON.stringify(parsed))
    parsed.active = 'other'
    store.setItem(HOME_KEY, JSON.stringify(parsed))
    expect(loadHome().record.active).toBe('normal')
    store.setItem(HOME_KEY, '{bad')
    expect(loadHome()).toMatchObject({ unreadable: true, invalid: ['normal', 'compact'] })
    expect(store.getItem(HOME_KEY)).toBe('{bad')
    store.data.delete(HOME_KEY)
    expect(loadHome()).toMatchObject({ unreadable: false, invalid: [] })
  })

  it('rejects duplicate tabs, missing recovery, overlap, bounds, unsupported version and unexpected data', () => {
    const view = builtIn('normal')
    const altered = structuredClone(view)
    altered.panels[0].tabs.push('camera')
    expect(validView(altered)).toBe(false)
    altered.panels = view.panels.filter((p) => p.id !== 'print')
    expect(validView(altered)).toBe(false)
    altered.panels = view.panels
    altered.sizes.desktop = { grid: { tracks: 12, gap: 16 }, rects: templateRects('normal', 'desktop') }
    expect(validView(altered)).toBe(true)
    altered.sizes.desktop.rects.print = { ...altered.sizes.desktop.rects.camera }
    expect(validView(altered)).toBe(false)
    altered.sizes.desktop.rects.print = { ...templateRects('normal', 'desktop').print, x: 12 }
    expect(validView(altered)).toBe(false)
    store.setItem(HOME_KEY, JSON.stringify({ ...emptyRecord(), version: 99 }))
    expect(loadHome().unreadable).toBe(true)
    expect(saveHome({ ...emptyRecord(), commands: ['G28'] } as ReturnType<typeof emptyRecord>, null)).toEqual({ status: 'invalid' })
    store.data.delete(HOME_KEY)
    expect(validView({ ...builtIn('normal'), telemetry: {} })).toBe(false)
    expect(editHome(view, 'normal', { kind: 'merge', ids: ['recent', 'macros'], groupId: '__proto__', size: 'desktop' })).toEqual({ ok: false, reason: 'invalid' })
    expect(validView({ ...view, panels: [{ id: '__proto__', tabs: ['camera'] }, ...view.panels.filter((p) => p.id !== 'camera')] })).toBe(false)
  })

  it('keeps the previous saved view on refusal, detects conflicting tabs, reloads or explicitly replaces', () => {
    store.setItem('vo-theme', 'dark')
    const a = new HomeSession()
    const b = new HomeSession()
    a.begin()
    expect(a.edit({ kind: 'settings', widget: 'recent', settings: { rows: 5 } }).ok).toBe(true)
    expect(a.leave()).toBe('needs-decision')
    store.refuses = true
    expect(a.save()).toEqual({ status: 'refused' })
    expect(a.dirty).toBe(true)
    expect(store.getItem(HOME_KEY)).toBeNull()
    store.refuses = false
    b.begin()
    expect(b.edit({ kind: 'settings', widget: 'recent', settings: { rows: 10 } }).ok).toBe(true)
    expect(b.save().status).toBe('saved')
    expect(a.save()).toEqual({ status: 'conflict' })
    expect(a.save(true).status).toBe('saved')
    expect(new HomeSession().view.settings.recent.rows).toBe(5)
    expect(store.getItem('vo-theme')).toBe('dark')
    a.reload()
    expect(a.view.settings.recent.rows).toBe(5)
  })

  it('replaces only the edited view or active choice after a conflict', () => {
    const normal = new HomeSession(), compact = new HomeSession(), picker = new HomeSession()
    normal.begin()
    normal.edit({ kind: 'settings', widget: 'recent', settings: { rows: 5 } })
    compact.switchView('compact')
    compact.begin()
    compact.edit({ kind: 'settings', widget: 'recent', settings: { rows: 20 } })
    expect(compact.save().status).toBe('saved')
    const savedCompact = loadHome().record.views.compact
    expect(normal.save().status).toBe('conflict')
    expect(normal.save(true).status).toBe('saved')
    expect(new HomeSession().view.settings.recent.rows).toBe(5)
    expect(loadHome().record.views.compact).toEqual(savedCompact)
    expect(picker.switchView('compact').status).toBe('conflict')
    expect(picker.switchView('compact', true).status).toBe('saved')
    expect(new HomeSession().view.settings.recent.rows).toBe(20)
    expect(loadHome().record.views.normal?.settings.recent.rows).toBe(5)
  })

  it('undoes entire operations, invalidates redo, resets one view and preserves the other', () => {
    const session = new HomeSession()
    session.begin()
    session.edit({ kind: 'remove', widgets: ['recent', 'spoolman'] })
    expect(session.view.panels.some((p) => p.id === 'recent')).toBe(false)
    expect(session.undo()).toBe(true)
    expect(session.view).toEqual(builtIn('normal'))
    expect(session.redo()).toBe(true)
    expect(session.edit({ kind: 'add', widget: 'recent' }).ok).toBe(true)
    expect(session.edit({ kind: 'settings', widget: 'recent', settings: { rows: 5 } }).ok).toBe(true)
    expect(session.canRedo).toBe(false)
    expect(session.save().status).toBe('saved')
    expect(session.switchView('compact').status).toBe('saved')
    session.begin()
    session.edit({ kind: 'remove', widgets: ['spoolman'] })
    session.edit({ kind: 'reset' })
    expect(session.undo()).toBe(true)
    expect(session.view.panels.some((p) => p.id === 'spoolman')).toBe(false)
    session.redo()
    expect(session.save().status).toBe('saved')
    const restored = new HomeSession()
    expect(restored.active).toBe('compact')
    expect(restored.view).toEqual(builtIn('compact'))
    expect(restored.switchView('normal').status).toBe('saved')
    expect(restored.view.settings.recent.rows).toBe(5)
    expect(store.data.size).toBe(1)
  })

  it('cancels drafts, prevents dirty view switches and ignores late fits after resize or undo', () => {
    const session = new HomeSession()
    session.begin()
    const ticket = session.requestFit('phone', ['print', 'camera'], 320)!
    expect(session.applyFit(ticket, { print: 500 })).toEqual({ ok: false, reason: 'unavailable' })
    expect(session.applyFit(ticket, { print: 500, camera: 320 }).ok).toBe(true)
    expect(session.applyFit(ticket, { print: 500, camera: 320 })).toEqual({ ok: false, reason: 'unavailable' })
    expect(session.switchView('compact')).toEqual({ status: 'needs-decision' })
    const late = session.requestFit('phone', ['print'], 320)!
    session.edit({ kind: 'resize', size: 'phone', id: 'print', width: 1, height: 15 })
    expect(session.applyFit(late, { print: 500 })).toEqual({ ok: false, reason: 'unavailable' })
    session.undo()
    session.cancel()
    expect(session.view).toEqual(builtIn('normal'))
    expect(store.getItem(HOME_KEY)).toBeNull()
  })

  it('discards an earlier measurement when the same panel is fitted again at a different width', () => {
    const session = new HomeSession()
    session.begin()
    const old = session.requestFit('phone', ['recent'], 900)!
    const latest = session.requestFit('phone', ['recent'], 300)!
    expect(session.applyFit(old, { recent: 900 })).toEqual({ ok: false, reason: 'unavailable' })
    expect(session.applyFit(latest, { recent: 300 }).ok).toBe(true)
    expect(session.undo()).toBe(true)
    expect(session.applyFit(latest, { recent: 300 })).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('uses measured live bounds for the first spatial edit without materializing other panels', () => {
    const session = new HomeSession()
    session.begin()
    const measured = Object.fromEntries(Object.entries(templateRects('normal', 'desktop')).map(([id, rect]) => [id, { ...rect, height: rect.height + (id === 'camera' ? 1 : 0) }]))
    const before = session.view
    session.materialize({ size: 'desktop', width: 1600, grid: { tracks: 12, gap: 16 }, rects: measured })
    expect(session.edit({ kind: 'move', size: 'desktop', ids: ['print'], dx: 0, dy: 20 }).ok).toBe(true)
    expect(session.view.sizes.desktop?.rects.camera.height).toBe(measured.camera.height)
    expect(session.view.sizes.tablet).toBeUndefined()
    expect(session.undo()).toBe(true)
    expect(session.view).toEqual(before)
  })

  it.each(['resize', 'settings'] as const)('keeps other panels automatic after saving a %s', (kind) => {
    const session = new HomeSession()
    session.begin()
    const size = 'phone'
    const grid = { tracks: 1, gap: 16 } as const
    const rects = templateRects('normal', size)
    rects.filament.height = 3
    session.materialize({ size, width: 390, grid, rects })
    const result = kind === 'resize'
      ? session.edit({ kind, size, id: 'recent', width: 1, height: 4 })
      : session.edit({ kind, widget: 'recent', settings: { rows: 5 }, fit: { size, width: 390, height: 304 } })
    expect(result.ok).toBe(true)
    expect(session.save().status).toBe('saved')
    const restored = new HomeSession()
    const measured = { filament: { height: 805, folded: false }, recent: { height: 700, folded: false } }
    const live = resolveHome(restored.view, 'normal', size, 390, measured)
    const box = live.panels.find(p => p.id === 'filament')!
    expect(box.rect.height).toBe(11)
    // A resize fixes Recent files' rows. A row-count change only refits them.
    expect(live.panels.find(p => p.id === 'recent')!.rect.height).toBe(kind === 'resize' ? 4 : fitRows(700, builtIn('normal').panels.find(p => p.id === 'recent')!))
    expect(restored.view.sizes.phone!.rects.filament.height).toBe(3)
    restored.begin()
    restored.materialize({ size, width: 390, grid, rects: Object.fromEntries(live.panels.map(p => [p.id, p.rect])) })
    expect(restored.view.sizes.phone!.rects.filament.height).toBe(11)
    expect(restored.edit({ kind: 'resize', size, id: 'recent', width: 1, height: 5 }).ok).toBe(true)
    measured.filament.height = 350
    const smaller = resolveHome(restored.view, 'normal', size, 390, measured)
    expect(smaller.panels.find(p => p.id === 'filament')!.rect.height).toBe(5)
    expect(restored.undo()).toBe(true)
    expect(restored.view).toEqual(session.view)
  })

  it('keeps the camera slot after a late, wider frame without fixing its height', () => {
    const session = new HomeSession()
    session.begin()
    const size = 'phone'
    const rects = templateRects('normal', size)
    session.materialize({ size, width: 390, grid: { tracks: 1, gap: 16 }, rects })
    expect(session.edit({ kind: 'resize', size, id: 'recent', width: 1, height: 4 }).ok).toBe(true)
    expect(session.save().status).toBe('saved')
    const view = new HomeSession().view
    const live = (height: number) => resolveHome(view, 'normal', size, 390, { camera: { height, folded: false } })
    expect(live(210)).toEqual(live(290))
    expect(live(420).panels.find(p => p.id === 'camera')!.rect.height).toBe(6)
  })

  it('follows content for rows without a fixed height and keeps fixed ones', () => {
    const view = builtIn('normal')
    const rects = templateRects('normal', 'phone')
    rects.console = { ...rects.console, height: 8, autoHeight: false }
    view.sizes.phone = { grid: { tracks: 1, gap: 16 }, rects }
    const raw = JSON.stringify({ ...emptyRecord(), views: { normal: view, compact: null } })
    store.setItem(HOME_KEY, raw)
    const session = new HomeSession()
    const live = (height: number) => resolveHome(session.view, 'normal', 'phone', 390, {
      filament: { height, folded: height < 100 }, console: { height: 50, folded: true },
    })
    const folded = live(50)
    expect(folded.panels.find(p => p.id === 'filament')!.rect.height).toBe(3)
    expect(store.getItem(HOME_KEY)).toBe(raw)
    session.begin()
    session.materialize({ size: 'phone', width: 390, grid: folded.grid,
      rects: Object.fromEntries(folded.panels.map(p => [p.id, p.rect])) })
    expect(session.edit({ kind: 'resize', size: 'phone', id: 'recent', width: 1, height: 4 }).ok).toBe(true)
    expect(session.save().status).toBe('saved')
    const restored = resolveHome(new HomeSession().view, 'normal', 'phone', 390, {
      filament: { height: 805, folded: false }, console: { height: 50, folded: true },
    })
    expect(restored.panels.find(p => p.id === 'filament')!.rect.height).toBe(11)
    expect(restored.panels.find(p => p.id === 'console')!.rect.height).toBe(8)
  })

  it('keeps Console automatic after a display change, so folding it shrinks the panel', () => {
    const session = new HomeSession()
    session.begin()
    const size = 'phone'
    session.materialize({ size, width: 390, grid: { tracks: 1, gap: 16 }, rects: templateRects('normal', size) })
    expect(session.edit({ kind: 'settings', widget: 'console', settings: { timestamps: true, lines: 150 }, fit: { size, width: 390, height: 500 } }).ok).toBe(true)
    expect(session.view.sizes.phone!.rects.console.height).toBe(7)
    expect(session.save().status).toBe('saved')
    const live = resolveHome(new HomeSession().view, 'normal', size, 390, { console: { height: 52, folded: true } })
    expect(live.panels.find(p => p.id === 'console')).toMatchObject({ heightMode: 'intrinsic', rect: { height: 1 } })
  })

  it('keeps a widget added with a measurement automatic', () => {
    const session = new HomeSession()
    session.begin()
    const size = 'phone'
    expect(session.edit({ kind: 'remove', widgets: ['recent'] }).ok).toBe(true)
    expect(session.edit({ kind: 'add', widget: 'recent', measurements: { phone: 700 }, widths: { phone: 390 } }).ok).toBe(true)
    expect(session.view.sizes.phone!.rects.recent.height).toBe(9)
    const live = resolveHome(session.view, 'normal', size, 390, { recent: { height: 200, folded: false } })
    expect(live.panels.find(p => p.id === 'recent')).toMatchObject({ heightMode: 'intrinsic', rect: { height: 3 } })
  })

  it('ends the wide Normal columns together with Macros and Console at the bottom', () => {
    const heights: Record<string, number> = { camera: 400, filament: 500, outputs: 1500, toolhead: 450, temperatures: 300, print: 300, macros: 150, console: 300 }
    const measure = (recent: number) => Object.fromEntries(Object.entries({ ...heights, recent }).map(([id, height]) => [id, { height, folded: false }]))
    for (const recent of [1700, 200]) {
      const live = resolveHome(builtIn('normal'), 'normal', 'desktop', 1600, measure(recent))
      const rect = (id: string) => live.panels.find(p => p.id === id)!.rect
      const fit = (id: string) => fitRows(heights[id], live.panels.find(p => p.id === id)!)!
      const end = (id: string) => rect(id).y + rect(id).height
      const bottom = Math.max(...live.panels.filter(p => p.id !== 'spoolman').map(p => p.rect.y + p.rect.height))
      // The tallest column without Recent files sets the bottom, and Recent files takes what Print, Macros, and Console leave.
      expect(bottom).toBe(fit('camera') + fit('outputs'))
      for (const id of ['filament', 'outputs', 'temperatures', 'console']) expect(end(id)).toBe(bottom)
      expect(rect('console').height).toBe(fit('console'))
      expect(rect('macros').y).toBe(end('recent'))
      expect(rect('recent').height).toBe(bottom - fit('print') - fit('macros') - fit('console'))
    }
    const folded = resolveHome(builtIn('normal'), 'normal', 'desktop', 1600, { ...measure(1100), recent: { height: 40, folded: true } })
    const recent = folded.panels.find(p => p.id === 'recent')!
    expect(recent.rect.height).toBe(fitRows(40, recent))
  })

  it('keeps the room Recent files was given in a saved wide Normal layout', () => {
    const view = accepted(editHome(builtIn('normal'), 'normal', { kind: 'resize', size: 'desktop', id: 'outputs', width: 3, height: 6 }))
    const recent = view.sizes.desktop!.rects.recent
    const measured = Object.fromEntries(view.panels.map(p => [p.id, { height: p.id === 'recent' ? 1700 : 200, folded: false }]))
    const live = resolveHome(view, 'normal', 'desktop', 1600, measured)
    expect(live.panels.find(p => p.id === 'recent')!.rect.height).toBe(recent.height)
  })

  it('closes a hidden camera slot in a saved layout without overlapping it', () => {
    const view = accepted(editHome(builtIn('normal'), 'normal', { kind: 'resize', size: 'phone', id: 'recent', width: 1, height: 9 }))
    const saved = view.sizes.phone!.rects
    expect(saved.camera.y).toBe(0)
    const measured = Object.fromEntries(view.panels.filter(p => p.id !== 'camera').map(p => [p.id, { height: 300, folded: false }]))
    const live = resolveHome(view, 'normal', 'phone', 390, measured)
    const rect = (id: string) => live.panels.find(p => p.id === id)!.rect
    expect(rect('filament').y).toBe(0)
    expect(rect('spoolman').y).toBe(rect('filament').height)
    const visible = live.panels.filter(p => p.id !== 'camera')
    const bottom = Math.max(...visible.map(p => p.rect.y + p.rect.height))
    expect(rect('camera').y).toBeGreaterThanOrEqual(bottom)
    const withCamera = resolveHome(view, 'normal', 'phone', 390, { ...measured, camera: { height: 300, folded: false } })
    expect(withCamera.panels[0].id).toBe('camera')
    expect(withCamera.panels.find(p => p.id === 'filament')!.rect.y).toBe(saved.filament.y)
  })

  it('saves only the Console resize in the visible phone stack without Spoolman', () => {
    const session = new HomeSession()
    session.begin()
    const visible = session.view.panels.filter((panel) => panel.id !== 'spoolman')
    const rects = Object.fromEntries(visible.map(({ id }, index) => [id, {
      x: 0, y: index * 6, width: 1, height: id === 'console' ? 1 : 6,
    }]))
    session.materialize({ size: 'phone', width: 390, grid: { tracks: 1, gap: 16 }, rects })
    expect(session.edit({ kind: 'resize', size: 'phone', id: 'console', width: 1, height: 2 }).ok).toBe(true)
    expect(session.save().status).toBe('saved')
    const saved = new HomeSession().view.sizes.phone!.rects
    expect(saved).toMatchObject({ ...rects, console: { ...rects.console, height: 2 } })
    expect(saved.spoolman.y).toBeGreaterThanOrEqual(saved.console.y + saved.console.height)
  })

  it('suspends a draft for printer recovery without saving or accepting edits and resumes it explicitly', () => {
    const session = new HomeSession()
    session.begin()
    session.edit({ kind: 'settings', widget: 'recent', settings: { rows: 5 } })
    const pending = session.requestFit('phone', ['recent'], 320)!
    session.suspend()
    expect(session.editing).toBe(false)
    expect(session.suspended).toBe(true)
    expect(session.dirty).toBe(true)
    expect(session.view).toEqual(builtIn('normal'))
    expect(session.save()).toEqual({ status: 'invalid' })
    expect(session.edit({ kind: 'remove', widgets: ['recent'] })).toEqual({ ok: false, reason: 'invalid' })
    expect(session.leave()).toBe('needs-decision')
    expect(store.getItem(HOME_KEY)).toBeNull()
    expect(session.resume()).toBe(true)
    expect(session.view.settings.recent.rows).toBe(5)
    expect(session.applyFit(pending, { recent: 500 })).toEqual({ ok: false, reason: 'unavailable' })
    const current = session.requestFit('phone', ['recent'], 320)!
    session.invalidateMeasurements()
    expect(session.applyFit(current, { recent: 500 })).toEqual({ ok: false, reason: 'unavailable' })
    session.cancel()
    expect(session.view).toEqual(builtIn('normal'))
  })
})
