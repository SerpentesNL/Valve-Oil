import { rowHeight, type Grid, type Rect, type Size } from '../model'

export type HomeEditorBounds = { size: Size; width: number; grid: Grid; rects: Record<string, Rect> }
export type ContentMeasure = (id: string, frame: HTMLDivElement) => number | null

export function readBounds(size: Size, grid: Grid, frames: ReadonlyMap<string, HTMLDivElement>): HomeEditorBounds | null {
  const root = frames.values().next().value?.closest<HTMLElement>('.dashboard-grid')
  if (!root) return null
  const outer = root.getBoundingClientRect()
  if (outer.width <= 0) return null
  const unit = (outer.width + grid.gap) / grid.tracks
  const rects: Record<string, Rect> = {}
  frames.forEach((element, id) => {
    if (!element.isConnected) return
    const r = element.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return
    rects[id] = {
      x: Math.max(0, Math.round((r.left - outer.left) / unit)),
      y: Math.max(0, Math.round((r.top - outer.top) / (rowHeight(grid.gap) + grid.gap))),
      width: Math.max(1, Math.round((r.width + grid.gap) / unit)),
      height: Math.max(1, Math.ceil((r.height + grid.gap) / (rowHeight(grid.gap) + grid.gap))),
    }
  })
  return { size, width: outer.width, grid, rects }
}

/** Measure only the live body, never the editor rail or an invisible copy. */
export const measureVisibleContent: ContentMeasure = (_id, frame) => {
  const live = frame.querySelector<HTMLElement>('.dashboard-live')
  if (!live || !live.children.length || live.querySelector('[aria-busy="true"], [data-home-loading="true"], .skeleton, .spin')) return null
  const rect = live.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0 || getComputedStyle(live).display === 'none') return null
  // Uncap scroll viewports in this one live body for the synchronous measurement, then restore them before paint.
  // The browser accounts for headings, siblings after a list, padding and borders exactly once.
  const scrollers = [live, ...live.querySelectorAll<HTMLElement>('*')].filter((element) => {
    const style = getComputedStyle(element)
    return /auto|scroll/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1
  })
  const saved = scrollers.map((element) => ({ element, style: element.getAttribute('style') }))
  try {
    for (const element of scrollers) {
      element.style.setProperty('height', 'auto', 'important')
      element.style.setProperty('max-height', 'none', 'important')
      element.style.setProperty('overflow-y', 'visible', 'important')
    }
    const r = live.getBoundingClientRect()
    return Math.ceil(Math.max(r.height, live.scrollHeight + Math.max(0, r.height - live.clientHeight)))
  } finally {
    for (const { element, style } of saved) { if (style === null) element.removeAttribute('style'); else element.setAttribute('style', style) }
  }
}

export function waitForContent(
  ids: string[], frames: ReadonlyMap<string, HTMLDivElement>, measure: ContentMeasure,
  done: (heights: Record<string, number> | null) => void,
  timeout = 1800,
): () => void {
  let stopped = false, raf = 0, previous = '', stableSince = 0
  let deadline: ReturnType<typeof setTimeout> | undefined
  const started = performance.now()
  const targets = ids.map((id) => frames.get(id))
  targets.forEach((frame) => frame?.classList.add('home-fit-measuring'))
  const clean = () => {
    stopped = true
    cancelAnimationFrame(raf)
    clearTimeout(deadline)
    targets.forEach((frame) => frame?.classList.remove('home-fit-measuring'))
    observer?.disconnect()
    mutation?.disconnect()
  }
  const dirty = () => { previous = ''; stableSince = 0 }
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(dirty)
  const mutation = typeof MutationObserver === 'undefined' ? null : new MutationObserver(dirty)
  targets.forEach((frame) => {
    const live = frame?.querySelector<HTMLElement>('.dashboard-live')
    if (live) { observer?.observe(live); mutation?.observe(live, { subtree: true, childList: true, characterData: true, attributes: true }) }
  })
  const tick = () => {
    if (stopped) return
    const heights: Record<string, number> = {}
    for (const id of ids) {
      const frame = frames.get(id)
      const height = frame?.isConnected ? measure(id, frame) : null
      if (height !== null && height !== undefined && Number.isFinite(height) && height > 0) heights[id] = height
    }
    // Ignore temporary style changes performed synchronously by the live-body measuring function.
    mutation?.takeRecords()
    const key = JSON.stringify(heights)
    if (Object.keys(heights).length === ids.length) {
      if (key !== previous) { previous = key; stableSince = performance.now() }
      if (performance.now() - stableSince >= 120) { clean(); done(heights); return }
    } else dirty()
    if (performance.now() - started >= timeout) { clean(); done(null); return }
    raf = requestAnimationFrame(tick)
  }
  deadline = setTimeout(() => { if (!stopped) { clean(); done(null) } }, timeout)
  raf = requestAnimationFrame(tick)
  return clean
}

/** One reveal after geometry settles; never scroll on each telemetry update. */
export function revealWhenSettled(find: () => HTMLElement | null, focus = false): () => void {
  let raf = 0, stopped = false, last = '', stable = 0
  const start = performance.now()
  const tick = () => {
    if (stopped) return
    const element = find()
    if (element) {
      const r = element.getBoundingClientRect()
      const key = `${Math.round(r.top)}:${Math.round(r.height)}:${Math.round(r.width)}`
      stable = key === last ? stable + 1 : 0
      last = key
      if (stable >= 4 || performance.now() - start > 1200) {
        element.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        if (focus) (element.querySelector<HTMLElement>('[data-home-print-actions] button:not(:disabled), [data-home-print-actions] a[href]') ?? element.querySelector<HTMLElement>('[data-home-selector], button:not(:disabled), a[href]') ?? element).focus({ preventScroll: true })
        return
      }
    }
    if (performance.now() - start < 1800) raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  return () => { stopped = true; cancelAnimationFrame(raf) }
}
