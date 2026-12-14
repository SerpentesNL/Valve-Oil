import { builtIn } from './templates'
import { validPanelId } from './storage'
import { copy, DEFAULT_WIDTH, firstFree, fitRows, layout, minHeight, minSpan, overlaps, readingOrder, settle, validRect } from './geometry'
import { MAX_ROWS, REQUIRED, SIZES, WIDGET_IDS, type EditResult, type HomeView, type Rect, type Size, type SizeLayout, type ViewName, type WidgetId, type WidgetSettings } from './types'

export type HomeEdit =
  | { kind: 'move'; size: Size; ids: string[]; dx: number; dy: number; width?: number }
  | { kind: 'resize'; size: Size; id: string; width: number; height: number; availableWidth?: number }
  | { kind: 'fit'; size: Size; heights: Record<string, number>; width?: number }
  | { kind: 'add'; widget: WidgetId; measurements?: Partial<Record<Size, number>>; widths?: Partial<Record<Size, number>> }
  | { kind: 'remove'; widgets: WidgetId[] }
  | { kind: 'merge'; ids: string[]; groupId: string; size: Size }
  | { kind: 'split'; ids: string[] }
  | { kind: 'reorder-tabs'; id: string; tabs: WidgetId[] }
  | { kind: 'transfer'; widget: WidgetId; to: string; groupId: string }
  | { kind: 'detach'; widget: WidgetId }
  | { kind: 'settings'; widget: 'recent'; settings: WidgetSettings['recent']; fit?: { size: Size; height: number; width: number } }
  | { kind: 'settings'; widget: 'console'; settings: WidgetSettings['console']; fit?: { size: Size; height: number; width: number } }
  | { kind: 'reset' }

const fail = (reason: Extract<EditResult, { ok: false }>['reason']): EditResult => ({ ok: false, reason })
const unique = (ids: string[]) => ids.length > 0 && new Set(ids).size === ids.length
const panelFor = (view: HomeView, id: string) => view.panels.find((panel) => panel.id === id)
const holder = (view: HomeView, widget: WidgetId) => view.panels.find((panel) => panel.tabs.includes(widget))
const geometry = (view: HomeView, name: ViewName, size: Size, width?: number) => layout(view, name, size, width ?? DEFAULT_WIDTH[size])

// Membership changes are applied to all saved sizes together. A failed placement never leaks a partial edit.
function remap(view: HomeView, name: ViewName, prior: HomeView, preferred: Record<string, string>, widths?: Partial<Record<Size, number>>, measured?: Partial<Record<Size, number>>): boolean {
  const sizes: HomeView['sizes'] = {}
  for (const size of SIZES.filter((size) => prior.sizes[size] || measured?.[size] !== undefined)) {
    const width = widths?.[size] ?? DEFAULT_WIDTH[size]
    const old = geometry(prior, name, size, width)
    const rects: Record<string, Rect> = {}
    for (const panel of view.panels) {
      const source = preferred[panel.id] ?? panel.id
      if (old.rects[source]) rects[panel.id] = { ...old.rects[source] }
    }
    // Remove old rectangles before searching. New tabs never create another widget instance.
    for (const panel of view.panels) {
      if (rects[panel.id]) {
        rects[panel.id].width = Math.max(rects[panel.id].width, minSpan(panel, old.grid, width))
        rects[panel.id].x = Math.min(rects[panel.id].x, old.grid.tracks - rects[panel.id].width)
        rects[panel.id].height = Math.max(rects[panel.id].height, minHeight(panel))
      } else {
        const rows = measured?.[size] ? fitRows(measured[size], panel) : undefined
        if (measured?.[size] !== undefined && rows === null) return false
        const free = firstFree(panel, old.grid, rects, width, rows ?? undefined)
        if (!free) return false
        rects[panel.id] = free
      }
    }
    const settled = settle(view.panels, old.grid, rects, [], width)
    if (!settled) return false
    sizes[size] = { grid: old.grid, rects: settled }
  }
  view.sizes = sizes
  return true
}

function phoneMove(view: HomeView, edit: Extract<HomeEdit, { kind: 'move' }>, current: SizeLayout): SizeLayout | null {
  const sorted = view.panels.map((panel) => ({ id: panel.id, rect: current.rects[panel.id] })).sort(readingOrder)
  const selected = sorted.filter((panel) => edit.ids.includes(panel.id))
  const remaining = sorted.filter((panel) => !edit.ids.includes(panel.id))
  const target = Math.min(...selected.map((p) => p.rect.y)) + edit.dy
  if (target < 0 || target >= MAX_ROWS) return null
  const at = remaining.findIndex((panel) => target < panel.rect.y + panel.rect.height / 2)
  remaining.splice(at < 0 ? remaining.length : at, 0, ...selected)
  const rects: Record<string, Rect> = {}
  let y = 0
  for (const { id, rect } of remaining) {
    rects[id] = { ...rect, x: 0, y, width: 1 }
    y += rect.height
  }
  return y <= MAX_ROWS ? { ...current, rects } : null
}

export function editHome(source: HomeView, name: ViewName, edit: HomeEdit): EditResult {
  if (edit.kind === 'reset') return { ok: true, view: builtIn(name) }
  const view = copy(source)
  if (edit.kind === 'settings') {
    const panel = holder(view, edit.widget)
    if (!panel) return fail('missing')
    if (edit.widget === 'recent') {
      if (![5, 10, 20].includes(edit.settings.rows)) return fail('invalid')
      view.settings.recent = { ...edit.settings }
    } else {
      if (![50, 100, 150].includes(edit.settings.lines) || typeof edit.settings.timestamps !== 'boolean') return fail('invalid')
      view.settings.console = { ...edit.settings }
    }
    if (edit.fit) {
      const { size, height, width } = edit.fit
      const fixed = view.sizes[size]?.rects[panel.id]?.autoHeight === false
      const fitted = editHome(view, name, { kind: 'fit', size, heights: { [panel.id]: height }, width })
      // A display change refits the panel without fixing its rows. Only the operator's own fit or resize does.
      if (fitted.ok && !fixed) delete fitted.view.sizes[size]!.rects[panel.id].autoHeight
      return fitted
    }
    return { ok: true, view }
  }
  if (edit.kind === 'move' || edit.kind === 'resize' || edit.kind === 'fit') {
    const width = (edit.kind === 'resize' ? edit.availableWidth : edit.width) ?? DEFAULT_WIDTH[edit.size]
    if (!Number.isFinite(width) || width <= 0) return fail('invalid')
    const current = geometry(view, name, edit.size, width)
    let next: SizeLayout | null = null
    if (edit.kind === 'move') {
      if (!unique(edit.ids) || !edit.ids.every((id) => panelFor(view, id)) || ![edit.dx, edit.dy].every(Number.isSafeInteger)) return fail('invalid')
      if (edit.dx === 0 && edit.dy === 0) return { ok: true, view }
      if (edit.size === 'phone') {
        if (edit.dx !== 0) return fail('invalid')
        next = phoneMove(view, edit, current)
      } else {
        const rects = copy(current.rects)
        for (const id of edit.ids) {
          rects[id].x += edit.dx
          rects[id].y += edit.dy
        }
        if (edit.ids.length === 1) {
          const moving = rects[edit.ids[0]]
          const other = view.panels.find((p) => p.id !== edit.ids[0] && p.tabs.length === 1 &&
            panelFor(view, edit.ids[0])?.tabs.length === 1 &&
            current.rects[p.id].width === moving.width && current.rects[p.id].height === moving.height &&
            overlaps(moving, current.rects[p.id]) &&
            (Math.min(moving.x + moving.width, current.rects[p.id].x + moving.width) - Math.max(moving.x, current.rects[p.id].x)) *
            (Math.min(moving.y + moving.height, current.rects[p.id].y + moving.height) - Math.max(moving.y, current.rects[p.id].y)) * 2 >= moving.width * moving.height)
          if (other && validRect(moving, panelFor(view, edit.ids[0])!, current.grid, width)) {
            const from = current.rects[edit.ids[0]], to = current.rects[other.id]
            rects[other.id] = { ...to, x: from.x, y: from.y }
            rects[edit.ids[0]] = { ...from, x: to.x, y: to.y }
            next = { ...current, rects }
          }
        }
        if (!next) {
          const placed = settle(view.panels, current.grid, rects, edit.ids, width)
          if (placed) next = { ...current, rects: placed }
        }
      }
    } else if (edit.kind === 'resize') {
      const panel = panelFor(view, edit.id)
      if (!panel) return fail('missing')
      if (current.rects[edit.id].width === edit.width && current.rects[edit.id].height === edit.height) return { ok: true, view }
      const rects = copy(current.rects)
      rects[edit.id].width = edit.width
      rects[edit.id].height = edit.height
      if (edit.height !== current.rects[edit.id].height) rects[edit.id].autoHeight = false
      const placed = settle(view.panels, current.grid, rects, [edit.id], width)
      if (placed) next = { ...current, rects: placed }
    } else {
      const ids = Object.keys(edit.heights)
      if (!unique(ids) || !ids.every((id) => panelFor(view, id))) return fail('missing')
      const rects = copy(current.rects)
      for (const id of ids) {
        const rows = fitRows(edit.heights[id], panelFor(view, id)!)
        if (rows === null) return fail('unavailable')
        rects[id].height = rows
        rects[id].autoHeight = false
      }
      const placed = settle(view.panels, current.grid, rects, ids, width, false)
      if (placed) next = { ...current, rects: placed }
    }
    if (!next) return fail('no-space')
    view.sizes[edit.size] = next
    return { ok: true, view }
  }

  const preferred: Record<string, string> = {}
  if (edit.kind === 'add') {
    if (!WIDGET_IDS.includes(edit.widget) || holder(view, edit.widget)) return fail('invalid')
    view.panels.push({ id: edit.widget, tabs: [edit.widget] })
    if (!remap(view, name, source, preferred, edit.widths, edit.measurements)) return fail('no-space')
  } else if (edit.kind === 'remove') {
    if (!unique(edit.widgets) || edit.widgets.some((id) => REQUIRED.includes(id))) return fail('protected')
    if (edit.widgets.some((id) => !holder(view, id))) return fail('missing')
    const removed = new Set(edit.widgets)
    view.panels = view.panels.flatMap((panel) => {
      const tabs = panel.tabs.filter((id) => !removed.has(id))
      if (!tabs.length) return []
      const id = tabs.length === 1 ? tabs[0] : panel.id
      preferred[id] = panel.id
      return [{ id, tabs }]
    })
    if (!remap(view, name, source, preferred)) return fail('no-space')
  } else if (edit.kind === 'merge') {
    if (edit.ids.length < 2 || !unique(edit.ids) || !validPanelId(edit.groupId) || WIDGET_IDS.includes(edit.groupId as WidgetId) || view.panels.some((p) => p.id === edit.groupId)) return fail('invalid')
    const selected = edit.ids.map((id) => panelFor(view, id))
    if (selected.some((panel) => !panel)) return fail('missing')
    if (selected.some((panel) => panel!.tabs.some((id) => REQUIRED.includes(id)))) return fail('protected')
    const current = geometry(view, name, edit.size)
    selected.sort((a, b) => readingOrder({ id: a!.id, rect: current.rects[a!.id] }, { id: b!.id, rect: current.rects[b!.id] }))
    const first = selected[0]!
    const group = { id: edit.groupId, tabs: selected.flatMap((panel) => panel!.tabs) }
    preferred[group.id] = first.id
    view.panels = view.panels.filter((panel) => !edit.ids.includes(panel.id))
    view.panels.push(group)
    if (!remap(view, name, source, preferred)) return fail('no-space')
  } else if (edit.kind === 'split') {
    if (!unique(edit.ids)) return fail('invalid')
    if (edit.ids.some((id) => !panelFor(view, id))) return fail('missing')
    if (edit.ids.some((id) => panelFor(view, id)!.tabs.length === 1)) return fail('invalid')
    view.panels = view.panels.flatMap((panel) => {
      if (!edit.ids.includes(panel.id)) return [panel]
      preferred[panel.tabs[0]] = panel.id
      return panel.tabs.map((id) => ({ id, tabs: [id] }))
    })
    if (!remap(view, name, source, preferred)) return fail('no-space')
  } else if (edit.kind === 'reorder-tabs') {
    const panel = panelFor(view, edit.id)
    if (!panel) return fail('missing')
    if (panel.tabs.length < 2 || !unique(edit.tabs) || edit.tabs.length !== panel.tabs.length || !edit.tabs.every((id) => panel.tabs.includes(id))) return fail('invalid')
    panel.tabs = [...edit.tabs]
  } else if (edit.kind === 'transfer' || edit.kind === 'detach') {
    if (REQUIRED.includes(edit.widget)) return fail('protected')
    const from = holder(view, edit.widget)
    if (!from || from.tabs.length < 2) return fail('missing')
    const target = edit.kind === 'transfer' ? panelFor(view, edit.to) : undefined
    if (edit.kind === 'transfer' && (!target || target === from || target.tabs.some((id) => REQUIRED.includes(id)) ||
      (target.tabs.length === 1 && (!validPanelId(edit.groupId) || WIDGET_IDS.includes(edit.groupId as WidgetId) || view.panels.some((p) => p.id === edit.groupId))))) return fail('invalid')
    from.tabs = from.tabs.filter((id) => id !== edit.widget)
    if (from.tabs.length === 1) {
      preferred[from.tabs[0]] = from.id
      from.id = from.tabs[0]
    }
    if (edit.kind === 'detach') view.panels.push({ id: edit.widget, tabs: [edit.widget] })
    else if (target) {
      if (target.tabs.length === 1) {
        preferred[edit.groupId] = target.id
        target.id = edit.groupId
      }
      target.tabs.push(edit.widget)
    }
    if (!remap(view, name, source, preferred)) return fail('no-space')
  }
  return { ok: true, view }
}
