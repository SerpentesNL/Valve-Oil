import { positionFlow } from '../../resolve'
import { MIN_ROWS, MIN_WIDTH, defaultRows, templateRects } from './templates'
import { MAX_PANEL_HEIGHT, MAX_ROWS, HOME_GRID, GRID_GAP, ROW_PITCH, type Grid, type HomeMeasurements, type HomeView, type Panel, type Rect, type ResolvedHome, type ResolvedPanel, type Size, type SizeLayout, type ViewName } from './types'

export const DEFAULT_WIDTH: Record<Size, number> = { desktop: 1600, tablet: 900, phone: 320 }
const columns = (a: Pick<Rect, 'x' | 'width'>, b: Pick<Rect, 'x' | 'width'>) => a.x < b.x + b.width && b.x < a.x + a.width
export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
export const readingOrder = (a: { id: string; rect: Rect }, b: { id: string; rect: Rect }) => a.rect.y - b.rect.y || a.rect.x - b.rect.x || a.id.localeCompare(b.id)
export const copy = <T>(value: T): T => structuredClone(value)

export function minSpan(panel: Panel, grid: Grid, availableWidth: number): number {
  if (grid.tracks === 1) return 1 // Phone controls wrap rather than causing horizontal scrolling.
  const cell = (availableWidth - (grid.tracks - 1) * grid.gap) / grid.tracks
  const minimum = Math.max(...panel.tabs.map((id) => MIN_WIDTH[id])) + (panel.tabs.length > 1 ? 36 : 0)
  return Math.max(1, Math.ceil((minimum + grid.gap) / (cell + grid.gap)))
}
export function minHeight(panel: Panel): number {
  return Math.max(...panel.tabs.map((id) => MIN_ROWS[id])) + (panel.tabs.length > 1 ? 1 : 0)
}
export function validRect(rect: Rect, panel: Panel, grid: Grid, availableWidth: number): boolean {
  return [rect.x, rect.y, rect.width, rect.height].every(Number.isSafeInteger) && rect.x >= 0 && rect.y >= 0 &&
    rect.width >= minSpan(panel, grid, availableWidth) && rect.height >= minHeight(panel) &&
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
  const h = height ?? defaultRows(panel.tabs)
  for (let y = 0; y + h <= MAX_ROWS; y++) {
    for (let x = 0; x + span <= grid.tracks; x++) {
      const rect = { x, y, width: span, height: h }
      if (free(rect, Object.values(placed))) return rect
    }
  }
  return null
}

export function scaleLayout(panels: Panel[], source: SizeLayout, grid: Grid, availableWidth: number): SizeLayout | null {
  const { tracks } = grid
  const rects: Record<string, Rect> = {}
  for (const panel of panels) {
    const old = source.rects[panel.id]
    if (!old) return null
    const x = Math.round(old.x * tracks / source.grid.tracks)
    const right = Math.round((old.x + old.width) * tracks / source.grid.tracks)
    const span = Math.max(right - x, minSpan(panel, grid, availableWidth))
    if (span > tracks) return null
    rects[panel.id] = { ...old, height: Math.max(minHeight(panel), old.height), x: Math.min(x, tracks - span), width: span }
  }
  const placed = settle(panels, grid, rects, [], availableWidth)
  return placed ? { grid, rects: placed } : null
}

export function layout(view: HomeView, name: ViewName, size: Size, width = DEFAULT_WIDTH[size]): SizeLayout {
  if (view.sizes[size]) {
    const saved = copy(view.sizes[size])
    if (view.panels.every((panel) => validRect(saved.rects[panel.id], panel, saved.grid, width))) return saved
    return scaleLayout(view.panels, saved, HOME_GRID[size], width) ?? saved
  }
  const wider = size === 'tablet' ? view.sizes.desktop : size === 'phone' ? view.sizes.tablet ?? view.sizes.desktop : undefined
  if (wider) {
    const derived = scaleLayout(view.panels, wider, HOME_GRID[size], width)
    if (derived) return derived
  }
  const grid = HOME_GRID[size]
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
  return scaleLayout(view.panels, { grid, rects }, grid, width) ?? { grid, rects }
}

export function resolveHome(view: HomeView, name: ViewName, size: Size, width = DEFAULT_WIDTH[size], measured?: HomeMeasurements): ResolvedHome {
  const current = layout(view, name, size, width)
  const saved = view.sizes[size] || (size === 'tablet' && view.sizes.desktop) || (size === 'phone' && (view.sizes.tablet || view.sizes.desktop))
  const panels = view.panels.filter((panel) => current.rects[panel.id]).map((panel) => {
    const rect = { ...current.rects[panel.id] }
    // Only a manual height change or an explicit fit fixes a panel's rows.
    return { ...panel, tabs: [...panel.tabs], rect, heightMode: rect.autoHeight === false ? 'cells' as const : 'intrinsic' as const }
  }).sort(readingOrder)
  // Wide Normal keeps Home's columns ending together. The last open card in each column stretches to the
  // tallest column, and Recent files takes the room between Print and Macros so Macros and Console stay at the bottom.
  const wide = name === 'normal' && size === 'desktop'
  const fills = (id: string) => wide && id === 'recent' && !measured?.[id]?.folded
  const stretches = (id: string, rects: { id: string; rect: Pick<Rect, 'x' | 'y' | 'width'> }[]) => {
    const own = rects.find((r) => r.id === id)
    return wide && !!own && !fills(id) && !measured?.[id]?.folded &&
      !rects.some((r) => r.id !== id && columns(r.rect, own.rect) && r.rect.y > own.rect.y)
  }
  if (saved && measured) {
    const shown = panels.filter((panel) => measured[panel.id])
    // Preserve each gap relative to the preceding cards, including across multiple tracks.
    const before = Array<number>(current.grid.tracks).fill(0)
    const after = [...before]
    for (const panel of panels) {
      const { id, rect } = panel
      const { x, y, width, height } = rect
      const end = x + width
      const live = measured[id]
      const top = rect.y + Math.max(...after.slice(x, end)) - Math.max(...before.slice(x, end))
      before.fill(y + height, x, end)
      // A hidden camera or Spoolman gives its rows to the cards below it.
      if (!live) { after.fill(top, x, end); continue }
      if (panel.heightMode === 'intrinsic') {
        const rows = fitRows(live.height, panel) ?? height
        // A wider first frame fits the reserved camera slot. Don't pull cards up underneath it.
        const reserve = stretches(id, shown) || (panel.tabs.length === 1 && panel.tabs[0] === 'camera')
        // Recent files scrolls in the room it was given rather than growing with the file list.
        rect.height = fills(id) ? height : reserve ? Math.max(height, rows) : rows
      }
      rect.y = top
      after.fill(rect.y + rect.height, x, end)
    }
    place(panels, current.grid, measured, width)
  } else if (measured) {
    // Stack the visible cards in row units. A row already includes its trailing gap.
    const visible = panels.filter((panel) => measured[panel.id])
    const blocks = visible.map(({ id, rect }) => ({ id, ...rect }))
    const rows = Object.fromEntries(visible.map((panel) =>
      [panel.id, fitRows(measured[panel.id].height, panel) ?? panel.rect.height]))
    const flow = () => positionFlow({ blocks, columns: current.grid.tracks, gap: 0 }, rows).positions
    const ends = (list: { top: number; height: number }[]) => Math.max(0, ...list.map(({ top, height }) => top + height))
    let positions = flow()
    const filler = visible.find((panel) => fills(panel.id))
    if (filler) {
      const lane = (id: string) => columns(blocks.find((b) => b.id === id)!, filler.rect)
      const others = positions.filter(({ id }) => !lane(id))
      if (others.length) {
        const room = rows[filler.id] + ends(others) - ends(positions.filter(({ id }) => lane(id)))
        rows[filler.id] = Math.min(MAX_PANEL_HEIGHT, Math.max(3, minHeight(filler), room))
        positions = flow()
      }
    }
    const bottom = ends(positions)
    const placed = positions.map(({ id, top }) => ({ id, rect: { ...blocks.find((b) => b.id === id)!, y: top } }))
    for (const [i, { top, height, id }] of positions.entries()) {
      visible[i].rect.y = top
      visible[i].rect.height = stretches(id, placed) ? Math.min(MAX_PANEL_HEIGHT, Math.max(height, bottom - top)) : height
    }
    place(panels, current.grid, measured, width)
  }
  return { grid: current.grid, panels }
}
// A disconnected camera or Spoolman still owns a slot, never a visible card's slot.
function place(panels: ResolvedPanel[], grid: Grid, measured: HomeMeasurements, width: number) {
  const rects = Object.fromEntries(panels.map(({ id, rect }) => [id, rect]))
  const placed = settle(panels, grid, rects, panels.filter((panel) => measured[panel.id]).map((panel) => panel.id), width)
  if (placed) for (const panel of panels) panel.rect = placed[panel.id]
  panels.sort(readingOrder)
}
export function fitRows(height: number, panel: Panel): number | null {
  if (!Number.isFinite(height) || height <= 0) return null
  return Math.max(minHeight(panel), Math.min(MAX_PANEL_HEIGHT, Math.ceil((height + GRID_GAP) / ROW_PITCH)))
}
