import type { CSSProperties } from 'react'
import {
  HomeSession, REQUIRED, ROW_PITCH, minHeight, minSpan, MAX_PANEL_HEIGHT, MAX_ROWS, editHome, homeCatalog, resolveHome,
  type HomeEdit, type HomeMeasurements, type HomeView, type SaveResult, type Size, type ViewName, type WidgetId, type WidgetSettings,
} from '../model'
import { phoneOffset, selectPanel, selectionActions } from './selection'
import { measureVisibleContent, readBounds, revealWhenSettled, waitForContent, type ContentMeasure, type HomeEditorBounds } from './dom'
import { cancelHomeNavigation } from '../../../lib/home-interaction'

export type HomeEditorSafety = { ready: boolean; attention?: string; eventKey?: string; busy?: boolean }
export type HomeEditorOptions = {
  session: HomeSession
  size: Size
  /** The live grid's content width after shell padding, not the viewport width. */
  width: number
  safety: HomeEditorSafety
  capabilities?: { spoolman?: boolean }
  onGuardChange?: (blocked: boolean) => void
  /** Materialize the measured intrinsic grid in the session before a spatial edit, without an undo step. */
  onBeforeSpatialEdit?: (bounds: HomeEditorBounds) => void
  /** Return null while the active body is loading. Do not mount another measurement tree. */
  measureContent?: ContentMeasure
}
export type EditorMessage = 'protected' | 'missing' | 'invalid' | 'no-space' | 'unavailable' | 'refused' | 'blocked' | 'restored' | 'cancelled'
export type EditorSurface = 'catalog' | 'panels' | 'remove' | 'reset' | 'leave' | 'conflict' | 'settings' | null
export type TabDrag = { widget: WidgetId; from: string }
type Gesture = {
  pointerId: number; element: HTMLElement; x: number; y: number; id: string; resize: boolean
  base: HomeView; command: HomeEdit | null; moved: boolean; width: number; size: Size
  order: string[]; ids: string[]; dx: number; dy: number; gridTop: number; rows: number
}

/** Transient interaction state only. HomeSession remains the sole owner of saved data, draft and history. */
export class HomeEditorController {
  options: HomeEditorOptions
  readonly session: HomeSession
  revision = 0
  selection: string[] = []
  anchor: string | null = null
  activeTabs: Record<string, WidgetId> = {}
  preview = false
  surface: EditorSurface = null
  message: EditorMessage | null = null
  interruption: string | null = null
  fitting = false
  settingsWidget: 'recent' | 'console' | null = null
  removeWidgets: WidgetId[] = []
  tabDrag: TabDrag | null = null
  private proposal: HomeView | null = null
  private gesture: Gesture | null = null
  private fitCancel: (() => void) | null = null
  private fitGeneration = 0
  private measuredCommand: HomeEdit | null = null
  private saveAfterFit = false
  private revealCancel: (() => void) | null = null
  private leaveAction: (() => void) | null = null
  private retryAction: ((overwrite?: boolean) => SaveResult | { status: 'needs-decision' }) | null = null
  private listeners = new Set<() => void>()
  private root: HTMLElement | null = null
  private opener: HTMLElement | null = null
  private releaseCleanup: (() => void) | null = null
  readonly frames = new Map<string, HTMLDivElement>()

  constructor(options: HomeEditorOptions) { this.options = options; this.session = options.session }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  snapshot = () => this.revision
  notify = () => { this.revision++; this.listeners.forEach((listener) => listener()) }
  get editing() { return this.session.editing }
  get blocked() { return this.editing }
  get canEdit() { const s = this.options.safety; return s.ready && !s.attention && !s.busy && this.options.width > 0 }
  get pendingCommand() {
    if (typeof document === 'undefined') return false
    if (document.querySelector('.dashboard-grid .hold.holding, .dashboard-grid [data-home-control-pending], [aria-modal="true"]')) return true
    return [...document.querySelectorAll<HTMLInputElement>('.dashboard-grid [data-home-control-target]')]
      .some((input) => input.value !== input.dataset.homeControlTarget)
      || [...document.querySelectorAll<HTMLTextAreaElement>('.dashboard-grid [data-home-console-command]')]
        .some((input) => !!input.value.trim())
  }
  get view() { return this.proposal ?? this.session.view }
  get storageInvalid() { return this.session.unreadable || this.session.invalid.includes(this.session.active) }
  /** Outside Edit, Home's controls live in the top bar. The page shows a row only for something to act on or read. */
  get inPage() {
    return this.session.suspended || this.fitting || this.storageInvalid || this.surface !== null ||
      (this.message !== null && this.message !== 'restored' && this.message !== 'cancelled')
  }
  private measurements?: HomeMeasurements
  setMeasurements = (next: HomeMeasurements) => {
    // Late content must not move the handles while the operator is arranging cards.
    if (this.editing) return
    if (JSON.stringify(this.measurements) === JSON.stringify(next)) return
    this.measurements = next
    this.notify()
  }
  get resolved() { return resolveHome(this.view, this.session.active, this.options.size, this.options.width, this.measurements) }
  get order() { return this.resolved.panels.map((panel) => panel.id) }
  get actions() { return selectionActions(this.view, this.selection) }
  get catalog() { return homeCatalog(this.view, this.options.capabilities) }
  get arranging() { return this.gesture?.moved && this.proposal !== null }
  get destinations() { return this.arranging ? this.resolved.panels.filter((panel) => this.gesture!.ids.includes(panel.id)) : [] }
  panelStyle = (id: string): CSSProperties | undefined => {
    const g = this.gesture
    if (!g?.moved || !g.ids.includes(id)) return
    const source = resolveHome(g.base, this.session.active, g.size, g.width)
    const rect = source.panels.find((panel) => panel.id === id)!.rect
    const unit = (g.width + source.grid.gap) / source.grid.tracks
    const step = ROW_PITCH
    return {
      gridColumn: `${rect.x + 1} / span ${rect.width}`, gridRow: `${rect.y + 1} / span ${rect.height}`,
      transform: g.resize ? undefined : `translate(${g.dx}px, ${g.dy}px)`,
      width: g.resize ? rect.width * unit - source.grid.gap + g.dx : undefined,
      height: g.resize ? rect.height * step - source.grid.gap + g.dy : undefined,
      zIndex: 3,
    }
  }
  get gestureActive() { return this.gesture !== null || this.tabDrag !== null }
  // Keep the captured DOM node in place until release, independently of the proposed reading order.
  get gestureOrder() { return this.gesture?.order }
  get guideRows() {
    // Shrinking the last card must not clamp scrollTop and count that scroll as pointer movement.
    return Math.max(this.gesture?.rows ?? 0, ...this.resolved.panels.map(({ rect }) => rect.y + rect.height))
  }
  get selectionWidgets() { return this.view.panels.filter((panel) => this.selection.includes(panel.id)).flatMap((panel) => panel.tabs) }
  panelName(id: string) { return this.view.panels.find((panel) => panel.id === id)?.tabs ?? [] }

  configure(options: HomeEditorOptions) {
    const old = this.options
    const wasAvailable = old.safety.ready && !old.safety.attention && !old.safety.busy && old.width > 0
    this.options = options
    const sizeChanged = old.size !== options.size || old.width !== options.width
    if (sizeChanged) { this.cancelTransient(); this.notify() }
    if (this.editing && (!this.canEdit || old.safety.eventKey !== options.safety.eventKey)) this.interrupt(options.safety.attention ?? '')
    else if (!sizeChanged && wasAvailable !== this.canEdit) this.notify()
  }
  panelRef = (id: string, element: HTMLDivElement | null) => {
    const previous = this.frames.get(id)
    if (previous && previous !== element) { previous.classList.remove('home-editor-frame'); delete previous.dataset.homeSelected }
    if (element) {
      this.frames.set(id, element)
      this.root = element.closest('.dashboard-grid')
      element.classList.add('home-editor-frame')
      element.dataset.homeSelected = String(this.selection.includes(id))
    } else this.frames.delete(id)
  }
  syncFrames() {
    this.frames.forEach((element, id) => {
      element.classList.toggle('home-editor-frame', this.editing && !this.preview)
      element.dataset.homeSelected = String(this.selection.includes(id) && !this.preview)
    })
    if (this.root) {
      this.root.classList.toggle('home-editor-grid', this.editing && !this.preview)
    }
  }
  begin = () => {
    if (!this.canEdit || this.session.suspended || this.pendingCommand) { this.message = 'blocked'; this.notify(); return false }
    this.opener = typeof document === 'undefined' ? null : document.activeElement as HTMLElement
    // Capture the active normal-use tab before the same grid becomes inert.
    if (typeof document !== 'undefined') {
      document.querySelectorAll<HTMLElement>('.dashboard-grid [data-dashboard-id]').forEach((frame) => {
        const selected = frame.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
        const panel = this.session.view.panels.find((p) => p.id === frame.dataset.dashboardId)
        const id = panel?.tabs.find((tab) => selected?.id.endsWith(`-${tab}`))
        if (panel && id) this.activeTabs[panel.id] = id
      })
    }
    this.session.begin(); this.message = null; this.preview = false; this.notify()
    return true
  }
  resume = () => {
    if (!this.canEdit || this.pendingCommand) { this.message = 'blocked'; this.notify(); return false }
    const resumed = this.session.resume()
    if (resumed) { this.interruption = null; this.message = null; this.notify() }
    return resumed
  }
  interrupt = (reason: string) => {
    if (!this.editing) return
    this.cancelTransient(); this.surface = null; this.preview = false; this.selection = []
    if (this.leaveAction) cancelHomeNavigation()
    this.leaveAction = null; this.retryAction = null; this.message = null
    this.session.suspend(); this.interruption = reason; this.notify()
    this.revealCancel?.()
    if (typeof requestAnimationFrame !== 'undefined') this.revealCancel = revealWhenSettled(() => {
      const frame = this.root?.querySelector<HTMLElement>('[data-dashboard-id="print"]')
      if (!frame) return null
      let scroll: HTMLElement | null = frame.parentElement
      while (scroll && !/auto|scroll/.test(getComputedStyle(scroll).overflowY)) scroll = scroll.parentElement
      // Keep the alert and its actions together when the complete Print card fits in the viewport.
      if (frame.getBoundingClientRect().height <= (scroll?.clientHeight ?? window.innerHeight)) return frame
      return frame.querySelector<HTMLElement>('[data-home-print-priority], [data-home-print-actions]') ?? frame
    }, true)
  }
  setPreview = (preview: boolean) => {
    this.cancelTransient(); this.preview = preview; this.surface = null; this.notify()
  }
  select = (id: string, range = false) => {
    if (!this.editing || this.preview) return
    this.cancelFit()
    this.selection = selectPanel(this.selection, id, this.order, this.anchor, range)
    if (!range) this.anchor = id
    this.message = null; this.notify()
  }
  selectAll = () => { this.cancelFit(); this.selection = this.order; this.notify() }
  clear = () => { this.cancelFit(); this.selection = []; this.anchor = null; this.notify() }
  setActiveTab = (id: string, widget: WidgetId) => {
    if (!this.view.panels.find((panel) => panel.id === id)?.tabs.includes(widget)) return
    this.cancelFit(); this.activeTabs = { ...this.activeTabs, [id]: widget }; this.notify()
  }
  activeTab(id: string): WidgetId | undefined {
    const tabs = this.panelName(id)
    const visible = tabs.filter((tab) => this.catalog.find((item) => item.id === tab)?.available !== false)
    return visible.includes(this.activeTabs[id]) ? this.activeTabs[id] : visible[0] ?? tabs[0]
  }
  open = (surface: EditorSurface) => { this.surface = surface; this.notify() }
  close = () => {
    if (this.surface === 'leave' || this.surface === 'conflict') { this.leaveAction = null; cancelHomeNavigation() }
    this.surface = null; this.notify()
  }

  private prepareSpatial() {
    const bounds = readBounds(this.options.size, this.resolved.grid, this.frames)
    if (bounds) this.options.onBeforeSpatialEdit?.(bounds)
  }
  private accept(command: HomeEdit, clear = false): boolean {
    if (!this.editing || !this.canEdit || this.preview) return false
    const focused = typeof document !== 'undefined' && this.root?.contains(document.activeElement) ? document.activeElement as HTMLElement : null
    const result = this.session.edit(command)
    this.message = result.ok ? null : result.reason
    this.proposal = null
    if (result.ok && clear) { this.selection = []; this.anchor = null }
    if (result.ok) this.selection = this.selection.filter((id) => this.session.view.panels.some((panel) => panel.id === id))
    this.notify()
    if (result.ok && focused) queueMicrotask(() => { if (focused.isConnected) focused.focus({ preventScroll: true }); else this.focusNearest() })
    return result.ok
  }
  edit = (command: HomeEdit, clear = false) => {
    this.cancelTransient()
    if (['move', 'resize', 'fit', 'merge', 'split', 'remove', 'transfer', 'detach', 'add'].includes(command.kind)) this.prepareSpatial()
    return this.accept(command, clear)
  }
  move = (dx: number, dy: number) => {
    if (!this.canEdit) return false
    const ids = [...this.selection]
    if (!ids.length) return false
    this.prepareSpatial()
    if (this.options.size === 'phone') dy = phoneOffset(this.resolved.panels, ids, dy < 0 ? -1 : 1)
    return this.edit({ kind: 'move', size: this.options.size, ids, dx, dy, width: this.options.width })
  }
  resize = (dw: number, dh: number) => {
    if (!this.canEdit || !this.actions.resize) return false
    this.prepareSpatial()
    const panel = this.resolved.panels.find((panel) => panel.id === this.selection[0])
    if (!this.actions.resize || !panel) return false
    return this.edit({ kind: 'resize', size: this.options.size, id: panel.id, width: panel.rect.width + dw, height: panel.rect.height + dh, availableWidth: this.options.width })
  }
  undo = () => { this.cancelTransient(); this.session.undo(); this.selection = []; this.message = null; this.notify() }
  redo = () => { this.cancelTransient(); this.session.redo(); this.selection = []; this.message = null; this.notify() }
  reset = () => { if (this.edit({ kind: 'reset' }, true)) this.close() }
  groupId() { let n = 1; while (this.view.panels.some((panel) => panel.id === `group-${n}`)) n++; return `group-${n}` }
  merge = () => { if (this.actions.merge) this.edit({ kind: 'merge', ids: [...this.selection], groupId: this.groupId(), size: this.options.size }, true) }
  split = () => { if (this.actions.split) this.edit({ kind: 'split', ids: [...this.selection] }, true) }
  askRemove = (widgets = this.selectionWidgets) => {
    if (!widgets.length || widgets.some((widget) => REQUIRED.includes(widget))) return
    this.removeWidgets = [...widgets]; this.open('remove')
  }
  remove = () => { if (this.edit({ kind: 'remove', widgets: this.removeWidgets }, true)) { this.close(); this.focusNearest() } }
  reorderTab = (id: string, widget: WidgetId, delta: number) => {
    const panel = this.view.panels.find((p) => p.id === id)
    if (!panel) return
    const index = panel.tabs.indexOf(widget), next = index + delta
    if (index < 0 || next < 0 || next >= panel.tabs.length) return
    const tabs = [...panel.tabs]; tabs.splice(index, 1); tabs.splice(next, 0, widget)
    this.edit({ kind: 'reorder-tabs', id, tabs })
  }
  transfer = (widget: WidgetId, to: string) => this.edit({ kind: 'transfer', widget, to, groupId: this.groupId() }, true)
  detach = (widget: WidgetId) => { if (this.edit({ kind: 'detach', widget }, true)) this.focusPanel(widget) }

  cancelFit = () => {
    const pending = this.fitting
    this.fitGeneration++; this.fitCancel?.(); this.fitCancel = null
    this.session.invalidateMeasurements(); this.fitting = false; this.proposal = null
    this.saveAfterFit = false
    // Apply is already a deliberate edit. A cancelled measurement keeps that edit, but not a late height.
    const command = this.measuredCommand
    this.measuredCommand = null
    if (command && this.session.editing) this.session.edit(command)
    else if (pending) this.session.abandonMaterialization()
  }
  cancelTransient = () => { this.cancelGesture(); this.cancelFit(); this.tabDrag = null }
  fit = (ids = this.selection) => {
    this.cancelFit()
    if (!this.editing || !this.canEdit || !ids.length) return
    this.prepareSpatial()
    const ticket = this.session.requestFit(this.options.size, ids, this.options.width)
    if (!ticket) { this.session.abandonMaterialization(); this.message = 'unavailable'; this.notify(); return }
    this.fitting = true; this.message = null
    const generation = this.fitGeneration
    this.notify()
    this.fitCancel = waitForContent(ids, this.frames, this.options.measureContent ?? measureVisibleContent, (heights) => {
      if (generation !== this.fitGeneration) return
      this.fitCancel = null; this.fitting = false
      if (!heights) { this.session.abandonMaterialization(); this.message = 'unavailable' }
      else {
        const result = this.session.applyFit(ticket, heights)
        this.message = result.ok ? null : result.reason
        if (!result.ok) this.session.abandonMaterialization()
      }
      this.notify()
      if (this.saveAfterFit) { this.saveAfterFit = false; this.save() }
    })
  }
  /** Provisional display uses the very same grid. Apply plus its resulting fit is one session edit. */
  private measuredEdit(command: HomeEdit, id: string) {
    this.cancelTransient()
    if (!this.editing || !this.canEdit) return
    this.prepareSpatial()
    const result = editHome(this.session.view, this.session.active, command)
    if (!result.ok) { this.session.abandonMaterialization(); this.message = result.reason; this.notify(); return }
    this.proposal = result.view; this.measuredCommand = command; this.fitting = true; this.message = null; this.surface = null
    const size = this.options.size, width = this.options.width, generation = this.fitGeneration
    this.notify()
    // React must first commit the proposed setting/addition to the existing live body.
    const renderCommit = setTimeout(() => {
      if (generation !== this.fitGeneration) return
      const cancel = waitForContent([id], this.frames, this.options.measureContent ?? measureVisibleContent, (heights) => {
        if (generation !== this.fitGeneration) return
        this.fitCancel = null; this.fitting = false; this.proposal = null; this.measuredCommand = null
        let final = command
        if (heights && command.kind === 'settings') final = { ...command, fit: { size, width, height: heights[id] } }
        if (heights && command.kind === 'add') final = { ...command, measurements: { [size]: heights[id] }, widths: { [size]: width } }
        this.accept(final, command.kind === 'add')
        if (!heights) { this.message = 'unavailable'; this.notify() }
        if (command.kind === 'add') this.focusPanel(id)
        if (this.saveAfterFit) { this.saveAfterFit = false; this.save() }
      })
      this.fitCancel = cancel
    }, 0)
    this.fitCancel = () => clearTimeout(renderCommit)
  }
  add = (widget: WidgetId) => {
    const entry = this.catalog.find((item) => item.id === widget)
    if (entry?.available && !entry.present) this.measuredEdit({ kind: 'add', widget }, widget)
  }
  settings = (widget: 'recent' | 'console') => { this.settingsWidget = widget; this.open('settings') }
  applySettings(widget: 'recent', settings: WidgetSettings['recent']): void
  applySettings(widget: 'console', settings: WidgetSettings['console']): void
  applySettings(widget: 'recent' | 'console', settings: WidgetSettings['recent'] | WidgetSettings['console']) {
    const panel = this.view.panels.find((p) => p.tabs.includes(widget))
    if (!panel) return
    const command: HomeEdit = widget === 'recent'
      ? { kind: 'settings', widget, settings: settings as WidgetSettings['recent'] }
      : { kind: 'settings', widget, settings: settings as WidgetSettings['console'] }
    if (this.activeTab(panel.id) !== widget) this.setActiveTab(panel.id, widget)
    this.measuredEdit(command, panel.id)
  }

  startGesture = (id: string, resize: boolean, event: { pointerId: number; clientX: number; clientY: number; currentTarget: HTMLElement; button: number }) => {
    if (!this.editing || !this.canEdit || this.preview || event.button !== 0) return
    this.cancelTransient(); this.releaseCleanup?.()
    this.gesture = { pointerId: event.pointerId, element: event.currentTarget, x: event.clientX, y: event.clientY, id, resize, base: this.session.view, command: null, moved: false, width: this.options.width, size: this.options.size,
      order: this.order, rows: this.guideRows, ids: [], dx: 0, dy: 0, gridTop: this.root?.getBoundingClientRect().top ?? 0 }
    event.currentTarget.setPointerCapture(event.pointerId)
    this.notify()
  }
  moveGesture = (event: { pointerId: number; clientX: number; clientY: number }) => {
    const g = this.gesture
    if (!g || g.pointerId !== event.pointerId) return
    if (!this.canEdit || g.size !== this.options.size || g.width !== this.options.width) { this.cancelTransient(); this.notify(); return }
    if (Math.abs(event.clientX - g.x) + Math.abs(event.clientY - g.y) > 5 && !g.moved) {
      if (g.resize || !this.selection.includes(g.id)) this.selection = [g.id]
      g.ids = [...this.selection]
      g.moved = true; this.prepareSpatial(); g.base = this.session.view
    }
    if (!g.moved) return
    const source = resolveHome(g.base, this.session.active, g.size, g.width)
    const unit = (g.width + source.grid.gap) / source.grid.tracks
    const step = ROW_PITCH
    const panel = source.panels.find((p) => p.id === g.id)!
    const { rect } = panel
    const selected = source.panels.filter((p) => g.ids.includes(p.id))
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
    const rawX = g.size === 'phone' ? 0 : event.clientX - g.x
    const rawY = event.clientY - g.y + g.gridTop - (this.root?.getBoundingClientRect().top ?? 0)
    g.dx = g.resize
      ? clamp(rawX, (minSpan(panel, source.grid, g.width) - rect.width) * unit, (source.grid.tracks - rect.x - rect.width) * unit)
      : clamp(rawX, -Math.min(...selected.map((p) => p.rect.x)) * unit, (source.grid.tracks - Math.max(...selected.map((p) => p.rect.x + p.rect.width))) * unit)
    g.dy = g.resize
      ? clamp(rawY, (minHeight(panel) - rect.height) * step, (Math.min(MAX_PANEL_HEIGHT, MAX_ROWS - rect.y) - rect.height) * step)
      : clamp(rawY, -Math.min(...selected.map((p) => p.rect.y)) * step, (MAX_ROWS - Math.max(...selected.map((p) => p.rect.y + p.rect.height))) * step)
    const dx = Math.round(g.dx / unit), dy = Math.round(g.dy / step)
    const command: HomeEdit = g.resize
      ? { kind: 'resize', size: g.size, id: g.id, availableWidth: g.width,
          width: Math.min(source.grid.tracks - rect.x, Math.max(minSpan(panel, source.grid, g.width), rect.width + dx)),
          height: Math.min(MAX_PANEL_HEIGHT, Math.max(minHeight(panel), rect.height + dy)) }
      : { kind: 'move', size: g.size, ids: g.ids, dx, dy, width: g.width }
    const result = editHome(g.base, this.session.active, command)
    this.proposal = result.ok ? result.view : null
    g.command = result.ok ? command : null
    this.message = result.ok ? null : result.reason
    this.notify()
  }
  endGesture = (pointerId: number) => {
    const g = this.gesture
    if (!g || g.pointerId !== pointerId) return
    const command = g.command
    this.cancelGesture(false, !!command)
    if (command) this.accept(command)
    else this.notify()
  }
  cancelGesture = (waitForRelease = true, commit = false) => {
    const g = this.gesture
    this.gesture = null; this.proposal = null
    if (g && !commit) this.session.abandonMaterialization()
    if (g) {
      if (g.moved || waitForRelease) this.suppressRelease(waitForRelease)
      if (g.element.hasPointerCapture?.(g.pointerId)) g.element.releasePointerCapture(g.pointerId)
    }
  }
  private suppressRelease(waitForRelease: boolean) {
    if (typeof window === 'undefined') return
    this.releaseCleanup?.()
    // This guard outlives the edit-mode hook on a printer interruption. A new deliberate press is not a release.
    const swallow = (event: MouseEvent) => { if (event.detail !== 0) { event.preventDefault(); event.stopImmediatePropagation() } }
    const capture = { capture: true }
    const clean = () => {
      clearTimeout(timer)
      window.removeEventListener('click', swallow, capture)
      window.removeEventListener('pointerup', released, capture)
      window.removeEventListener('pointercancel', released, capture)
      window.removeEventListener('pointerdown', clean, capture)
      if (this.releaseCleanup === clean) this.releaseCleanup = null
    }
    const released = () => { setTimeout(clean, 0) }
    const timer = setTimeout(clean, waitForRelease ? 10_000 : 0)
    window.addEventListener('click', swallow, capture)
    window.addEventListener('pointerdown', clean, capture)
    if (waitForRelease) {
      window.addEventListener('pointerup', released, capture)
      window.addEventListener('pointercancel', released, capture)
    }
    this.releaseCleanup = clean
  }
  startTabDrag = (from: string, widget: WidgetId) => { if (this.editing && this.canEdit) { this.cancelFit(); this.tabDrag = { from, widget }; this.notify() } }
  dropTab = (to: string, target?: WidgetId) => {
    const drag = this.tabDrag
    this.tabDrag = null
    if (!drag || !this.editing || !this.canEdit) return
    if (drag.from !== to) this.transfer(drag.widget, to)
    else if (target && target !== drag.widget) {
      const tabs = this.panelName(to)
      this.reorderTab(to, drag.widget, tabs.indexOf(target) - tabs.indexOf(drag.widget))
    }
    this.notify()
  }
  dropTabOutside = () => { const drag = this.tabDrag; this.tabDrag = null; if (drag) this.detach(drag.widget); this.notify() }

  requestLeave = (proceed: () => void) => {
    this.cancelTransient()
    if (this.session.leave() === 'needs-decision') { this.leaveAction = proceed; this.open('leave'); return false }
    this.session.cancel(); this.preview = false; this.selection = []; this.notify(); proceed(); return true
  }
  cancel = () => this.requestLeave(() => this.restoreFocus())
  discard = () => {
    const action = this.leaveAction
    this.leaveAction = null; this.session.cancel(); this.selection = []; this.preview = false; this.surface = null; this.message = null
    this.notify(); action?.(); this.restoreFocus()
  }
  discardSuspended = () => { this.session.cancel(); this.interruption = null; this.message = null; this.notify() }
  private finishSave(result: SaveResult | { status: 'needs-decision' }) {
    if (result.status === 'saved') {
      const action = this.leaveAction
      this.leaveAction = null; this.retryAction = null; this.surface = null; this.message = null; this.preview = false; this.selection = []
      this.notify(); action?.(); this.restoreFocus()
    } else if (result.status === 'conflict') { this.surface = 'conflict'; this.notify() }
    else { this.message = result.status === 'needs-decision' ? 'invalid' : result.status; this.notify() }
    return result.status === 'saved'
  }
  save = () => {
    if (this.fitting) { this.saveAfterFit = true; return false }
    this.cancelTransient()
    this.retryAction = (overwrite = false) => {
      const suspended = this.session.suspended
      if (suspended) this.session.resume()
      const result = this.session.save(overwrite)
      if (suspended && result.status !== 'saved') this.session.suspend()
      return result
    }
    return this.finishSave(this.retryAction())
  }
  retry = () => { if (this.retryAction) this.finishSave(this.retryAction()) }
  overwrite = () => { if (this.retryAction) this.finishSave(this.retryAction(true)) }
  reload = () => {
    this.cancelTransient(); this.session.reload(); if (this.leaveAction) cancelHomeNavigation(); this.leaveAction = null; this.retryAction = null; this.surface = null; this.selection = []; this.message = 'restored'; this.notify(); this.restoreFocus()
  }
  switchView = (name: ViewName) => {
    if (name === this.session.active) return
    if (!this.editing && this.pendingCommand) { this.message = 'blocked'; this.notify(); return }
    // Switching from the editor's picker opens the other view in the editor.
    const editing = this.editing
    this.requestLeave(() => {
      this.retryAction = (overwrite = false) => this.session.switchView(name, overwrite)
      if (this.finishSave(this.retryAction()) && editing && this.canEdit) this.begin()
    })
  }
  escape = () => {
    if (this.gestureActive || this.fitting) { this.cancelTransient(); this.message = 'cancelled'; this.notify() }
    else if (this.surface) this.close()
    else if (this.preview) this.setPreview(false)
    else if (this.selection.length) this.clear()
    else this.cancel()
  }
  focusPanel(id: string) {
    this.revealCancel?.()
    if (typeof requestAnimationFrame !== 'undefined') this.revealCancel = revealWhenSettled(() => this.frames.get(id) ?? null, true)
  }
  private focusNearest() { const id = this.order.find((id) => this.frames.has(id)); if (id) this.focusPanel(id) }
  private restoreFocus() {
    queueMicrotask(() => {
      if (this.opener?.isConnected) this.opener.focus()
      else if (typeof document !== 'undefined') document.querySelector<HTMLElement>('[data-home-layout-menu] button, [data-home-editor-controls] select, [data-home-editor-controls] button')?.focus()
    })
  }
  dispose = () => {
    this.cancelTransient(); this.revealCancel?.(); this.root?.classList.remove('home-editor-grid')
    this.frames.forEach((frame) => { frame.classList.remove('home-editor-frame'); delete frame.dataset.homeSelected })
  }
}
