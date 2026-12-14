import { MAX_PANEL_HEIGHT, type Grid, type HomeView, type Panel, type Rect, type Size, type ViewName, type WidgetId } from './types'

// Row spans reserve a stable starting shape. The shared grid may render these as intrinsic until an edit.
export const WIDGET_ROWS: Record<WidgetId, number> = {
  print: 9, temperatures: 9, camera: 8, filament: 10, toolhead: 13,
  outputs: 8, spoolman: 7, recent: 9, macros: 8, console: 10,
}
export const panelRows = (rows: number, gap: Grid['gap']) => gap === 16 ? Math.ceil(rows / 2) : rows
export const MIN_ROWS: Record<WidgetId, number> = {
  print: 6, temperatures: 5, camera: 4, filament: 6, toolhead: 6,
  outputs: 4, spoolman: 4, recent: 4, macros: 4, console: 4,
}
export const MIN_WIDTH: Record<WidgetId, number> = {
  print: 230, temperatures: 230, camera: 260, filament: 230, toolhead: 270,
  outputs: 230, spoolman: 220, recent: 220, macros: 220, console: 240,
}
export const CATALOG = Object.freeze({ ...WIDGET_ROWS })
export const DEFAULT_GRID: Record<ViewName, Record<Size, Grid>> = {
  normal: { desktop: { tracks: 12, gap: 16 }, tablet: { tracks: 6, gap: 16 }, phone: { tracks: 1, gap: 16 } },
  compact: { desktop: { tracks: 12, gap: 8 }, tablet: { tracks: 6, gap: 8 }, phone: { tracks: 1, gap: 8 } },
}
const normal = ['camera', 'filament', 'spoolman', 'outputs', 'toolhead', 'temperatures', 'print', 'recent', 'macros', 'console'] as const
const compact = ['print', 'temperatures', 'camera', 'filament', 'toolhead', 'outputs', 'spoolman', 'recent', 'tools'] as const

export function templatePanels(name: ViewName): Panel[] {
  return (name === 'normal' ? normal : compact).map((id) => id === 'tools'
    ? { id, tabs: ['macros', 'console'] }
    : { id, tabs: [id] })
}

export function templateRects(name: ViewName, size: Size): Record<string, Rect> {
  const rects: Record<string, Rect> = {}
  const put = (id: string, x: number, y: number, width: number, height?: number) => {
    const tabs = id === 'tools' ? ['macros', 'console'] as const : [id as WidgetId]
    rects[id] = { x, y, width, height: height ?? panelRows(Math.min(MAX_PANEL_HEIGHT, Math.max(...tabs.map((tab) => WIDGET_ROWS[tab])) + (tabs.length > 1 ? 2 : 0)), DEFAULT_GRID[name][size].gap) }
    return rects[id].y + rects[id].height
  }
  if (size === 'phone') {
    let y = 0
    const order = name === 'normal'
      ? ['camera', 'filament', 'spoolman', 'outputs', 'toolhead', 'temperatures', 'print', 'recent', 'macros', 'console']
      : ['print', 'temperatures', 'camera', 'filament', 'toolhead', 'outputs', 'spoolman', 'recent', 'tools']
    for (const id of order) y = put(id, 0, y, 1)
  } else if (name === 'normal' && size === 'desktop') {
    let first = put('camera', 0, 0, 6)
    let second = first
    let third = 0
    let fourth = 0
    for (const id of ['filament', 'spoolman']) first = put(id, 0, first, 3)
    second = put('outputs', 3, second, 3)
    for (const id of ['toolhead', 'temperatures']) third = put(id, 6, third, 3)
    for (const id of ['print', 'recent', 'macros', 'console']) fourth = put(id, 9, fourth, 3)
  } else if (name === 'normal') {
    const top = put('camera', 0, 0, 6)
    let left = top
    let right = top
    for (const id of ['filament', 'spoolman', 'toolhead', 'print', 'macros']) left = put(id, 0, left, 3)
    for (const id of ['outputs', 'temperatures', 'recent', 'console']) right = put(id, 3, right, 3)
  } else if (size === 'desktop') {
    let left = put('print', 0, 0, 3)
    let middle = put('temperatures', 3, 0, 3)
    const right = put('camera', 6, 0, 6)
    for (const id of ['filament', 'recent']) left = put(id, 0, left, 3)
    for (const id of ['toolhead', 'tools']) middle = put(id, 3, middle, 3)
    put('outputs', 6, right, 3)
    put('spoolman', 9, right, 3)
  } else {
    put('print', 0, 0, 3)
    const first = put('temperatures', 3, 0, 3)
    const cam = put('camera', 0, first, 6)
    let left = cam
    let right = cam
    for (const id of ['filament', 'toolhead', 'spoolman']) left = put(id, 0, left, 3)
    for (const id of ['outputs', 'recent', 'tools']) right = put(id, 3, right, 3)
  }
  return rects
}

export function builtIn(name: ViewName): HomeView {
  return {
    panels: templatePanels(name),
    settings: { recent: { rows: name === 'compact' ? 5 : 20 }, console: { timestamps: false, lines: 150 } },
    sizes: {},
  }
}
