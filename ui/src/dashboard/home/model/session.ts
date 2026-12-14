import { copy, minHeight, minSpan, resolveHome, settle, validRect } from './geometry'
import { editHome, type HomeEdit } from './edit'
import { loadHome, saveHome, selectedView, type LoadedHome, type SaveResult } from './storage'
import { MAX_PANEL_HEIGHT, SIZES, type EditResult, type Grid, type HomeView, type Rect, type Size, type ViewName } from './types'

export type FitTicket = { revision: number; size: Size; ids: string[]; width: number }
export class HomeSession {
  private loaded: LoadedHome
  private draft: HomeView | null = null
  private past: HomeView[] = []
  private future: HomeView[] = []
  private revision = 0
  private paused = false
  private fitSerial = 0
  private beforeMaterialize: HomeView | null = null

  constructor() { this.loaded = loadHome() }
  get active(): ViewName { return this.loaded.record.active }
  get invalid(): ViewName[] { return [...this.loaded.invalid] }
  get unreadable(): boolean { return this.loaded.unreadable }
  get editing(): boolean { return this.draft !== null && !this.paused }
  get suspended(): boolean { return this.paused }
  get dirty(): boolean { return !!this.draft && JSON.stringify(this.draft) !== JSON.stringify(selectedView(this.loaded.record)) }
  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.future.length > 0 }
  get view(): HomeView { return copy(this.editing ? this.draft! : selectedView(this.loaded.record)) }
  resolve(size: Size, width?: number) { return resolveHome(this.editing ? this.draft! : selectedView(this.loaded.record), this.active, size, width) }
  begin(): void { if (!this.draft) { this.draft = copy(selectedView(this.loaded.record)); this.past = []; this.future = [] } }
  suspend(): void { if (this.draft) { this.paused = true; this.beforeMaterialize = null; this.revision++; this.fitSerial++ } }
  resume(): boolean { if (!this.draft || !this.paused) return false; this.paused = false; return true }
  invalidateMeasurements(): void { this.revision++; this.fitSerial++ }
  materialize(bounds: { size: Size; width: number; grid: Grid; rects: Record<string, Rect> }): void {
    if (!this.editing || !this.draft || this.beforeMaterialize) return
    const original = copy(this.draft)
    const initial = resolveHome(original, this.active, bounds.size, bounds.width)
    const rects = Object.fromEntries(initial.panels.map((panel) => {
      const observed = bounds.rects[panel.id]
      const candidate = observed && {
        ...observed,
        width: Math.max(observed.width, minSpan(panel, bounds.grid, bounds.width)),
        height: Math.min(MAX_PANEL_HEIGHT, Math.max(observed.height, minHeight(panel))),
      }
      const rect = candidate && validRect(candidate, panel, bounds.grid, bounds.width) ? candidate : panel.rect
      if (panel.heightMode === 'cells') rect.autoHeight = false
      else delete rect.autoHeight
      return [panel.id, rect]
    })) as Record<string, Rect>
    const placed = settle(original.panels, bounds.grid, rects, Object.keys(bounds.rects), bounds.width, false)
    if (!placed) return
    this.beforeMaterialize = original
    this.draft.sizes[bounds.size] = { grid: bounds.grid, rects: placed }
  }
  abandonMaterialization(): void {
    if (this.beforeMaterialize) this.draft = this.beforeMaterialize
    this.beforeMaterialize = null
  }
  leave(): 'ready' | 'needs-decision' { return this.dirty ? 'needs-decision' : 'ready' }
  edit(command: HomeEdit): EditResult {
    if (!this.editing || !this.draft) return { ok: false, reason: 'invalid' }
    const result = editHome(this.draft, this.active, command)
    const changed = result.ok && JSON.stringify(result.view) !== JSON.stringify(this.draft)
    if (changed) {
      this.past.push(this.beforeMaterialize ?? this.draft)
      this.draft = result.view
      this.future = []
      this.revision++
      this.fitSerial++
    }
    if (this.beforeMaterialize && !changed) this.draft = this.beforeMaterialize
    this.beforeMaterialize = null
    return result.ok ? { ok: true, view: copy(result.view) } : result
  }
  undo(): boolean {
    if (!this.editing || !this.draft || !this.past.length) return false
    this.future.push(this.draft)
    this.draft = this.past.pop()!
    this.revision++; this.fitSerial++
    return true
  }
  redo(): boolean {
    if (!this.editing || !this.draft || !this.future.length) return false
    this.past.push(this.draft)
    this.draft = this.future.pop()!
    this.revision++; this.fitSerial++
    return true
  }
  cancel(): void { this.draft = null; this.beforeMaterialize = null; this.paused = false; this.past = []; this.future = []; this.revision++; this.fitSerial++ }
  reload(): void { this.cancel(); this.loaded = loadHome() }
  save(overwrite = false): SaveResult {
    if (!this.editing || !this.draft) return { status: 'invalid' }
    return this.persist(this.active, overwrite, this.draft)
  }
  switchView(name: ViewName, overwrite = false): SaveResult | { status: 'needs-decision' } {
    if (!['normal', 'compact'].includes(name)) return { status: 'invalid' }
    if (this.dirty) return { status: 'needs-decision' }
    return this.persist(name, overwrite)
  }
  private persist(active: ViewName, overwrite: boolean, draft?: HomeView): SaveResult {
    // Replacing a view must not roll back the other tab's edits to its sibling.
    const base = overwrite ? loadHome() : this.loaded
    const record = copy(base.record)
    record.active = active
    if (draft) record.views[active] = draft
    const result = saveHome(record, base.raw)
    if (result.status === 'saved') {
      const invalid = draft ? base.invalid.filter((name) => name !== active) : base.invalid
      this.loaded = { raw: result.raw, record, invalid, unreadable: false }
      this.cancel()
    }
    return result
  }
  // The UI measures the visible panel at its current width. Ignore late or superseded measurements.
  requestFit(size: Size, ids: string[], width: number): FitTicket | null {
    if (!this.editing || !ids.length || new Set(ids).size !== ids.length || !Number.isFinite(width) || width <= 0 ||
      !ids.every((id) => this.draft!.panels.some((panel) => panel.id === id)) || !SIZES.includes(size)) return null
    return { revision: ++this.fitSerial, size, ids: [...ids], width }
  }
  applyFit(ticket: FitTicket, heights: Record<string, number>): EditResult {
    if (ticket.revision !== this.fitSerial || !this.editing ||
      ticket.ids.some((id) => !Object.hasOwn(heights, id)) || Object.keys(heights).length !== ticket.ids.length) return { ok: false, reason: 'unavailable' }
    return this.edit({ kind: 'fit', size: ticket.size, heights, width: ticket.width })
  }
}
