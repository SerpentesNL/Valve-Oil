import { DEFAULT_GRID, MIN_ROWS, MIN_WIDTH, WIDGET_ROWS, panelRows, templateRects } from './templates'
import { MAX_PANEL_HEIGHT, MAX_ROWS, rowHeight, type Grid, type HomeView, type Panel, type Rect, type ResolvedHome, type Size, type SizeLayout, type ViewName } from './types'

export const DEFAULT_WIDTH: Record<Size, number> = { desktop: 1600, tablet: 900, phone: 320 }
export const TRACKS: Record<Size, number[]> = { desktop: [12, 8], tablet: [6, 4], phone: [1] }
export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
export const readingOrder = (a: { id: string; rect: Rect }, b: { id: string; rect: Rect }) => a.rect.y - b.rect.y || a.rect.x - b.rect.x || a.id.localeCompare(b.id)
export const copy = <T>(value: T): T => structuredClone(value)

export function minSpan(panel: Panel, grid: Grid, availableWidth: number): number {
  if (grid.tracks === 1) return 1 // Phone controls wrap rather than causing horizontal scrolling.
  const cell = (availableWidth - (grid.tracks - 1) * grid.gap) / grid.tracks
  const minimum = Math.max(...panel.tabs.map((id) => MIN_WIDTH[id])) + (panel.tabs.length > 1 ? 36 : 0)
  return Math.max(1, Math.ceil((minimum + grid.gap) / (cell + grid.gap)))
}
export function minHeight(panel: Panel, gap: Grid['gap']): number {
  return panelRows(Math.max(...panel.tabs.map((id) => MIN_ROWS[id])) + (panel.tabs.length > 1 ? 2 : 0), gap)
}
export function validRect(rect: Rect, panel: Panel, grid: Grid, availableWidth: number): boolean {
  return [rect.x, rect.y, rect.width, rect.height].every(Number.isSafeInteger) && rect.x >= 0 && rect.y >= 0 &&
    rect.width >= minSpan(panel, grid, availableWidth) && rect.height >= minHeight(panel, grid.gap) &&
    rect.height <= MAX_PANEL_HEIGHT && rect.x + rect.width <= grid.tracks && rect.y + rect.height <= MAX_ROWS
}
function free(rect: Rect, placed: Rect[]) { return placed.every((other) => !overlaps(rect, other)) }

export function settle(panels: Panel[], grid: Grid, rects: Record<string, Rect>, reserved: string[] = [], width = DEFAULT_WIDTH.desktop, strictGroup = true): Record<string, Rect> | null {
  const fixed = panels.filter((p) => reserved.includes(p.id)).sort((a, b) => readingOrder({ id: a.id, rect: rects[a.id] }, { id: b.id, rect: rects[b.id] }))
  if (strictGroup && fixed.some((panel, index) => fixed.slice(index + 1).some((other) => overlaps(rects[panel.id], rects[other.id])))) return null
  const rest = panels.filter((p) => !reserved.includes(p.id)).sort((a, b) => readingOrder({ id: a.id, rect: rects[a.id] }, { id: b.id, rect: rects[b.id] }))
  const result: Record<string, Rect> = {}
  for (const panel of [...fixed, ...rest]) {
    const rect = { ...rects[panel.id] }
    if (!validRect(rect, panel, grid, width)) return null
    while (!free(rect, Object.values(result)) && rect.y + rect.height < MAX_ROWS) rect.y++
    if (!free(rect, Object.values(result)) || rect.y + rect.height > MAX_ROWS) return null
    result[panel.id] = rect
  }
  return result
}

export function firstFree(panel: Panel, grid: Grid, placed: Record<string, Rect>, width: number, height?: number): Rect | null {
  const span = minSpan(panel, grid, width)
  if (span > grid.tracks) return null
  const h = height ?? panelRows(Math.max(...panel.tabs.map((id) => WIDGET_ROWS[id])) + (panel.tabs.length > 1 ? 2 : 0), grid.gap)
  for (let y = 0; y + h <= MAX_ROWS; y++) {
    for (let x = 0; x + span <= grid.tracks; x++) {
      const rect = { x, y, width: span, height: h }
      if (free(rect, Object.values(placed))) return rect
    }
  }
  return null
}

export function scaleLayout(panels: Panel[], source: SizeLayout, tracks: number, gap: Grid['gap'], availableWidth: number): SizeLayout | null {
  const grid = { tracks, gap }
  const rects: Record<string, Rect> = {}
  for (const panel of panels) {
    const old = source.rects[panel.id]
    if (!old) return null
    const x = Math.round(old.x * tracks / source.grid.tracks)
    const right = Math.round((old.x + old.width) * tracks / source.grid.tracks)
    const span = Math.max(right - x, minSpan(panel, grid, availableWidth))
    if (span > tracks) return null
    const previous = source.grid.gap
    const ratio = (rowHeight(previous) + previous) / (rowHeight(gap) + gap)
    const height = Math.min(MAX_PANEL_HEIGHT, Math.max(minHeight(panel, gap), Math.round(old.height * ratio)))
    rects[panel.id] = { height, y: Math.round(old.y * ratio), x: Math.min(x, tracks - span), width: span }
  }
  const placed = settle(panels, grid, rects, [], availableWidth)
  return placed ? { grid, rects: placed } : null
}

export function layout(view: HomeView, name: ViewName, size: Size, width = DEFAULT_WIDTH[size]): SizeLayout {
  if (view.sizes[size]) {
    const saved = copy(view.sizes[size])
    if (view.panels.every((panel) => validRect(saved.rects[panel.id], panel, saved.grid, width))) return saved
    return scaleLayout(view.panels, saved, saved.grid.tracks, saved.grid.gap, width) ?? saved
  }
  const wider = size === 'tablet' ? view.sizes.desktop : size === 'phone' ? view.sizes.tablet ?? view.sizes.desktop : undefined
  if (wider) {
    const derived = scaleLayout(view.panels, wider, DEFAULT_GRID[name][size].tracks, DEFAULT_GRID[name][size].gap, width)
    if (derived) return derived
  }
  const grid = { ...DEFAULT_GRID[name][size] }
  const defaults = templateRects(name, size)
  const rects: Record<string, Rect> = {}
  const missing: Panel[] = []
  for (const panel of view.panels) {
    if (defaults[panel.id]) rects[panel.id] = defaults[panel.id]
    else missing.push(panel)
  }
  for (const panel of missing) {
    const next = firstFree(panel, grid, rects, width)
    if (next) rects[panel.id] = next
  }
  return scaleLayout(view.panels, { grid, rects }, grid.tracks, grid.gap, width) ?? { grid, rects }
}

export function resolveHome(view: HomeView, name: ViewName, size: Size, width = DEFAULT_WIDTH[size]): ResolvedHome {
  const current = layout(view, name, size, width)
  return {
    grid: current.grid,
    panels: view.panels.filter((panel) => current.rects[panel.id]).map((panel) => ({
      ...panel, tabs: [...panel.tabs], rect: { ...current.rects[panel.id] },
      heightMode: view.sizes[size] || (size === 'tablet' && view.sizes.desktop) || (size === 'phone' && (view.sizes.tablet || view.sizes.desktop)) ? 'cells' as const : 'intrinsic' as const,
      stretch: name === 'normal' && size === 'desktop' && ['outputs', 'temperatures', 'console'].includes(panel.id),
    })).sort(readingOrder),
  }
}
export function fitRows(height: number, gap: Grid['gap'], panel: Panel): number | null {
  if (!Number.isFinite(height) || height <= 0) return null
  return Math.max(minHeight(panel, gap), Math.min(MAX_PANEL_HEIGHT, Math.ceil((height + gap) / (rowHeight(gap) + gap))))
}
