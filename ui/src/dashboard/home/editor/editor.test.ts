import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { HomeSession, HOME_KEY, builtIn, type WidgetId } from '../model'
import { HomeEditorController, type HomeEditorOptions } from './controller'
import { selectPanel, selectionActions } from './selection'
import { HomeEditorControls, HomeLayoutMenuButton, HomePanelDecoration, HomePanelInspector, layoutMenuItems } from './components'
import { draftField } from '../../../components/ui'
import { STEP_BURST_MS, stepBurst } from '../../../components/control/step-burst'
import { waitForContent, type ContentMeasure } from './dom'

let data: Map<string, string>
let refused: boolean
beforeEach(() => {
  data = new Map(); refused = false
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { if (refused) throw new Error(); data.set(key, value) }, removeItem: (key: string) => data.delete(key) })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => setTimeout(() => fn(performance.now()), 16))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
function setup(overrides: Partial<HomeEditorOptions> = {}) {
  const session = overrides.session ?? new HomeSession()
  const options: HomeEditorOptions = { session, size: 'phone', width: 320, safety: { ready: true }, ...overrides }
  const c = new HomeEditorController(options)
  return c
}
function frame(height = 240) {
  return {
    isConnected: true, classList: { add: vi.fn(), remove: vi.fn(), toggle: vi.fn() },
    querySelector: () => null, closest: () => null,
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 320, height }),
    setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: vi.fn(),
    scrollIntoView: vi.fn(), focus: vi.fn(),
  } as unknown as HTMLDivElement
}
function addFrames(c: HomeEditorController) { c.view.panels.forEach((p) => c.frames.set(p.id, frame())) }
function addMeasuredFrames(c: HomeEditorController) {
  addFrames(c)
  const root = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 320 }) } as HTMLElement
  c.frames.forEach((element) => { vi.spyOn(element, 'closest').mockReturnValue(root) })
}
function remove(c: HomeEditorController, ids: WidgetId[]) { return c.edit({ kind: 'remove', widgets: ids }) }

it('toggles, ranges, orders and protects the whole mixed selection', () => {
  expect(selectPanel(['b'], 'd', ['a', 'b', 'c', 'd'], 'b', true)).toEqual(['b', 'c', 'd'])
  expect(selectPanel(['b'], 'b', ['a', 'b'], null, false)).toEqual([])
  expect(selectPanel(['b'], 'bad', ['a', 'b'], null, false)).toEqual(['b'])
  expect(selectionActions(builtIn('normal'), ['print', 'recent'])).toMatchObject({ remove: false, merge: false, split: false })
  expect(selectionActions(builtIn('normal'), ['recent', 'console'])).toMatchObject({ remove: true, merge: true })
})
it('notifies subscribers without copying the draft into a second store', () => {
  const c = setup(), listener = vi.fn(); const unsubscribe = c.subscribe(listener)
  c.begin(); c.select('recent'); c.move(0, -1)
  expect(c.view).toEqual(c.session.view); expect(listener).toHaveBeenCalled()
  unsubscribe(); const count = listener.mock.calls.length; c.clear(); expect(listener).toHaveBeenCalledTimes(count)
})
it.each([{ ready: false }, { ready: true, attention: 'paused' }, { ready: true, busy: true }])('refuses entry with unsafe state %o', (safety) => {
  const c = setup({ safety }); expect(c.begin()).toBe(false); expect(c.editing).toBe(false); expect(c.message).toBe('blocked')
})
it.each(['.hold.holding', '[aria-modal="true"]'])('blocks entering and resuming while %s is active', (selector) => {
  const c = setup()
  vi.stubGlobal('document', { querySelector: (query: string) => query.includes(selector) ? {} : null })
  expect(c.begin()).toBe(false)
  c.session.begin(); c.session.suspend()
  expect(c.resume()).toBe(false); expect(c.session.suspended).toBe(true)
})
it('keeps a queued printer step in operating mode until it sends once', () => {
  const c = setup(), send = vi.fn()
  let waiting = false
  const burst = stepBurst({ send: (value) => { waiting = false; send(value) }, show: (value) => { waiting = value !== null } })
  vi.stubGlobal('document', {
    querySelector: (selector: string) => selector.includes('[data-home-control-pending]') && waiting ? {} : null,
    querySelectorAll: () => [],
  })
  burst.click(burst.base(0.02) + 0.001)
  expect(c.begin()).toBe(false)
  expect(c.editing).toBe(false)
  expect(send).not.toHaveBeenCalled()
  vi.advanceTimersByTime(STEP_BURST_MS)
  expect(send).toHaveBeenCalledExactlyOnceWith(0.021)
  expect(c.begin()).toBe(true)
  vi.advanceTimersByTime(STEP_BURST_MS)
  expect(send).toHaveBeenCalledTimes(1)
})
it.each(['heater', 'console'])('keeps an unfinished %s input out of Edit and Resume', (kind) => {
  const c = setup()
  const heater = { value: kind === 'heater' ? '205' : '220', dataset: { homeControlTarget: '220' } }
  const console = { value: kind === 'console' ? 'G28 X Y' : '   ' }
  vi.stubGlobal('document', {
    querySelector: () => null,
    querySelectorAll: (selector: string) => selector.includes('control-target') ? [heater] : [console],
  })
  expect(c.pendingCommand).toBe(true)
  c.switchView('compact')
  expect(c.session.active).toBe('normal')
  expect(c.begin()).toBe(false)
  expect(c.editing).toBe(false)
  c.session.begin(); c.session.suspend()
  expect(c.resume()).toBe(false)
  expect(c.session.suspended).toBe(true)
  heater.value = '220'; console.value = ''
  expect(c.pendingCommand).toBe(false)
  expect(c.resume()).toBe(true)
})
it('does not commit a control draft when focus moves to Home editing, but Enter commits it', () => {
  let draft: string | null = '205'
  const send = vi.fn(), setDraft = vi.fn((next: null) => { draft = next })
  const field = draftField('220', setDraft, () => { if (draft !== null) send(draft) })
  class FocusTarget {
    closest(selector: string) { return selector === '[data-home-edit-entry]' ? this : null }
  }
  vi.stubGlobal('Element', FocusTarget)
  field.onBlur({ relatedTarget: new FocusTarget() } as unknown as React.FocusEvent<HTMLInputElement>)
  expect(send).not.toHaveBeenCalled()
  const blur = vi.fn(() => field.onBlur({ relatedTarget: null } as React.FocusEvent<HTMLInputElement>))
  field.onKeyDown({ key: 'Enter', currentTarget: { blur } } as unknown as React.KeyboardEvent<HTMLInputElement>)
  expect(send).toHaveBeenCalledExactlyOnceWith('205')
  send.mockClear(); draft = '206'
  field.onKeyDown({ key: 'Escape', currentTarget: { blur } } as unknown as React.KeyboardEvent<HTMLInputElement>)
  expect(send).not.toHaveBeenCalled()
  expect(setDraft).toHaveBeenCalledWith(null)
  expect(blur).toHaveBeenCalledTimes(2)
})
it('opens and exits unchanged Normal without persistence or frozen geometry', () => {
  const c = setup(); const before = c.view
  c.begin(); expect(c.view).toEqual(before); expect(c.session.dirty).toBe(false)
  c.cancel(); expect(c.editing).toBe(false); expect(data.size).toBe(0)
})
it('moves a phone selection past its neighbor and undoes the entire command', () => {
  const c = setup(); c.begin(); const before = c.view
  c.select('recent'); c.move(0, -1)
  expect(c.resolved.panels.findIndex((p) => p.id === 'recent')).toBeLessThan(c.resolved.panels.findIndex((p) => p.id === 'print'))
  c.undo(); expect(c.view).toEqual(before); c.redo(); expect(c.session.dirty).toBe(true)
})
it('requires Save, Discard or Keep editing for cancellation and view switching', () => {
  const c = setup(); c.begin(); remove(c, ['recent']); const draft = c.view
  c.cancel(); expect(c.surface).toBe('leave'); c.close(); expect(c.view).toEqual(draft)
  c.switchView('compact'); expect(c.session.active).toBe('normal'); expect(c.surface).toBe('leave')
  c.discard(); expect(c.session.active).toBe('compact'); expect(c.view.settings.recent.rows).toBe(5)
  expect(new HomeSession().active).toBe('compact')
})
it('saves before continuing navigation and keeps each view independent', () => {
  const c = setup(); c.begin(); remove(c, ['recent']); const next = vi.fn()
  c.requestLeave(next); expect(next).not.toHaveBeenCalled(); c.save(); expect(next).toHaveBeenCalledOnce()
  c.switchView('compact'); expect(c.view.panels.some((p) => p.tabs.includes('recent'))).toBe(true)
  c.switchView('normal'); expect(c.view.panels.some((p) => p.tabs.includes('recent'))).toBe(false)
})
it('Keep editing cancels the pending navigation rather than replaying it on a later Save', () => {
  const c = setup(), navigate = vi.fn(); c.begin(); remove(c, ['recent'])
  c.requestLeave(navigate); c.close(); c.save()
  expect(navigate).not.toHaveBeenCalled(); expect(c.editing).toBe(false)
})
it('keeps failed-save draft and retries without claiming success', () => {
  const c = setup(); c.begin(); remove(c, ['recent']); const draft = c.view
  refused = true; expect(c.save()).toBe(false); expect(c.message).toBe('refused'); expect(c.view).toEqual(draft); expect(c.editing).toBe(true)
  refused = false; c.retry(); expect(c.editing).toBe(false); expect(new HomeSession().view).toEqual(draft)
})
it('detects conflict, keeps editing, then explicitly replaces the newer copy', () => {
  const a = setup(), b = setup(); a.begin(); b.begin(); remove(a, ['recent']); remove(b, ['macros'])
  a.save(); b.save(); expect(b.surface).toBe('conflict'); expect(b.editing).toBe(true)
  b.close(); expect(b.editing).toBe(true); b.save(); b.overwrite()
  expect(new HomeSession().view.panels.some((p) => p.tabs.includes('macros'))).toBe(false)
  expect(new HomeSession().view.panels.some((p) => p.tabs.includes('recent'))).toBe(true)
})
it('loads the newer record only on explicit reload', () => {
  const a = setup(), b = setup(); a.begin(); b.begin(); remove(a, ['recent']); remove(b, ['macros']); a.save(); b.save(); b.reload()
  expect(b.editing).toBe(false); expect(b.view).toEqual(a.view); expect(b.message).toBe('restored')
})
it('reports malformed records without writing them on entry', () => {
  data.set(HOME_KEY, '{bad'); const c = setup(); expect(c.session.unreadable).toBe(true)
  c.begin(); c.cancel(); expect(data.get(HOME_KEY)).toBe('{bad')
})
it('reset is undoable and changes only the current view', () => {
  const c = setup(); c.begin(); remove(c, ['recent']); c.save(); c.begin(); const before = c.view
  c.reset(); expect(c.view).toEqual(builtIn('normal')); c.undo(); expect(c.view).toEqual(before)
})
it('catalog deduplicates inactive tabs and retains unavailable membership', () => {
  const c = setup({ capabilities: { spoolman: false } }); c.switchView('compact'); c.begin()
  expect(c.catalog.find((p) => p.id === 'console')).toMatchObject({ present: true })
  expect(c.catalog.find((p) => p.id === 'spoolman')).toMatchObject({ present: true, available: false })
  remove(c, ['spoolman']); expect(c.catalog.find((p) => p.id === 'spoolman')).toMatchObject({ present: false, available: false })
  c.add('spoolman'); expect(c.view.panels.some((p) => p.id === 'spoolman')).toBe(false)
})
it('rejects protected bulk removal without acting on the optional subset', () => {
  const c = setup(); c.begin(); const before = c.view
  c.select('print'); c.select('recent'); c.askRemove(); expect(c.surface).toBe(null)
  expect(remove(c, ['print', 'recent'])).toBe(false); expect(c.view).toEqual(before)
})
it('merges, orders, transfers, detaches and splits through model commands', () => {
  const c = setup(); c.begin(); c.select('recent'); c.select('macros'); c.merge()
  const id = c.view.panels.find((p) => p.tabs.length > 1)!.id
  c.reorderTab(id, 'macros', -1); expect(c.panelName(id)).toEqual(['macros', 'recent'])
  c.transfer('recent', 'console'); expect(c.view.panels.some((p) => p.id === 'macros')).toBe(true)
  const target = c.view.panels.find((p) => p.tabs.includes('recent'))!
  c.select(target.id); c.split(); expect(c.view.panels.every((p) => p.tabs.length === 1)).toBe(true)
  c.select('recent'); c.select('console'); c.merge(); c.detach('recent'); expect(c.view.panels.some((p) => p.id === 'recent')).toBe(true)
})
it('moves a tab to the target position in either direction', () => {
  const c = setup(); c.switchView('compact'); c.begin()
  c.startTabDrag('tools', 'macros'); c.dropTab('tools', 'console')
  expect(c.panelName('tools')).toEqual(['console', 'macros'])
  c.startTabDrag('tools', 'macros'); c.dropTab('tools', 'console')
  expect(c.panelName('tools')).toEqual(['macros', 'console'])
})
it('self-drop leaves tab order and history unchanged', () => {
  const c = setup(); c.switchView('compact'); c.begin(); const p = c.view.panels.find((p) => p.tabs.length > 1)!
  const before = c.view; c.startTabDrag(p.id, 'console'); c.dropTab(p.id, 'console')
  expect(c.view).toEqual(before); expect(c.session.canUndo).toBe(false)
})
it('settings Cancel has no model edit and invalid display values are rejected', () => {
  const c = setup(); c.begin(); const before = c.view; c.settings('recent'); c.close(); expect(c.view).toEqual(before)
  c.applySettings('recent', { rows: 7 as 5 }); expect(c.message).toBe('invalid'); expect(c.view).toEqual(before)
})
it('Apply plus settled fit is a single undo step on the same live panel', () => {
  const c = setup({ measureContent: () => 180 }); c.begin(); addFrames(c); const before = c.view
  c.applySettings('recent', { rows: 5 }); expect(c.view.settings.recent.rows).toBe(5); expect(c.session.view).toEqual(before)
  vi.advanceTimersByTime(400); expect(c.fitting).toBe(false); expect(c.session.view.settings.recent.rows).toBe(5)
  c.undo(); expect(c.view).toEqual(before); expect(c.session.canUndo).toBe(false)
})
it('an early Save waits for the pending display fit rather than dropping the applied setting', () => {
  const c = setup({ measureContent: () => 180 }); c.begin(); addFrames(c)
  c.applySettings('recent', { rows: 5 }); c.save(); expect(c.editing).toBe(true)
  vi.advanceTimersByTime(400); expect(c.editing).toBe(false); expect(new HomeSession().view.settings.recent.rows).toBe(5)
})
it('cancelling fit keeps an applied display choice without applying a stale height', () => {
  const c = setup({ measureContent: () => null }); c.begin(); addFrames(c)
  c.applySettings('recent', { rows: 5 }); c.cancelFit(); vi.advanceTimersByTime(2500)
  expect(c.view.settings.recent.rows).toBe(5); expect(c.view.sizes.phone).toBeUndefined(); c.undo(); expect(c.view.settings.recent.rows).toBe(20)
})
it('shows a grouped widget before measuring its changed display setting', () => {
  const measured: WidgetId[] = []
  const c = setup({ measureContent: () => { measured.push(c.activeTab('tools')!); return 180 } })
  c.switchView('compact'); c.begin(); addFrames(c)
  const before = c.view
  expect(c.activeTab('tools')).toBe('macros')
  c.applySettings('console', { lines: 50, timestamps: true })
  vi.advanceTimersByTime(400)
  expect(measured).toContain('console')
  expect(measured).not.toContain('macros')
  expect(c.view.settings.console).toEqual({ lines: 50, timestamps: true })
  c.undo(); expect(c.view).toEqual(before)
})
it('add plus visible-content fit and undo is atomic', () => {
  const c = setup({ measureContent: () => 300 }); c.begin(); remove(c, ['recent']); const before = c.view; addFrames(c)
  c.add('recent'); expect(c.view.panels.some((p) => p.id === 'recent')).toBe(true)
  c.frames.set('recent', frame()); vi.advanceTimersByTime(400)
  expect(c.fitting).toBe(false); expect(c.selection).toEqual([]); c.undo(); expect(c.view).toEqual(before)
})
it('fits multiple active bodies in one step and repeated fits are stable', () => {
  const c = setup({ measureContent: (id) => id === 'recent' ? 200 : 340 }); c.begin(); addFrames(c); const before = c.view
  c.fit(['recent', 'console']); vi.advanceTimersByTime(400); const fitted = c.view
  expect(fitted.sizes.phone).toBeDefined(); c.fit(['recent', 'console']); vi.advanceTimersByTime(400); expect(c.view).toEqual(fitted)
  c.undo(); expect(c.view).toEqual(before)
})
it('one missing measurement leaves the entire selection unchanged', () => {
  const c = setup({ measureContent: (id) => id === 'recent' ? 200 : null }); c.begin(); addFrames(c); const before = c.view
  c.fit(['recent', 'console']); vi.advanceTimersByTime(2000); expect(c.message).toBe('unavailable'); expect(c.view).toEqual(before)
})
it('failed or cancelled fit leaves measured intrinsic geometry untouched', () => {
  const session = new HomeSession(), c = setup({ session, measureContent: () => null,
    onBeforeSpatialEdit: (bounds) => session.materialize(bounds) })
  c.begin(); addMeasuredFrames(c); const before = c.view
  c.fit(['recent']); expect(session.dirty).toBe(true)
  vi.advanceTimersByTime(2000); expect(c.view).toEqual(before); expect(session.dirty).toBe(false)
  c.fit(['recent']); c.cancelFit(); expect(c.view).toEqual(before); expect(session.dirty).toBe(false)
})
it('manual resize wins over pending measurement and no late fit is applied', () => {
  const c = setup({ measureContent: () => 900 }); c.begin(); addFrames(c); c.select('recent'); c.fit(); c.resize(0, 1); const resized = c.view
  vi.advanceTimersByTime(2500); expect(c.view).toEqual(resized)
})
it('tab/selection/width changes cancel previous fits', () => {
  const c = setup({ measureContent: () => 500 }); c.switchView('compact'); c.begin(); addFrames(c); const group = c.view.panels.find((p) => p.tabs.length > 1)!
  c.fit([group.id]); c.setActiveTab(group.id, 'console'); const before = c.view; vi.advanceTimersByTime(2000); expect(c.view).toEqual(before)
  c.fit(['recent']); c.configure({ ...c.options, width: 390 }); vi.advanceTimersByTime(2000); expect(c.view).toEqual(before)
})
it('pointer preview is transient, previews displacement, and commits one undo step', () => {
  const c = setup(); c.begin(); const before = c.view; const element = frame();
  c.startGesture('recent', false, { pointerId: 1, clientX: 0, clientY: 0, currentTarget: element, button: 0 })
  c.moveGesture({ pointerId: 1, clientX: 0, clientY: -600 }); expect(c.session.view).toEqual(before); expect(c.view).not.toEqual(before)
  c.endGesture(1); expect(c.session.view).not.toEqual(before); c.undo(); expect(c.view).toEqual(before)
})
it('does not materialize or dirty the draft for a pointer press without a drag', () => {
  const session = new HomeSession(), materialize = vi.fn((bounds: Parameters<HomeSession['materialize']>[0]) => session.materialize(bounds))
  const c = setup({ session, onBeforeSpatialEdit: materialize }); c.begin(); addFrames(c)
  c.startGesture('recent', false, { pointerId: 1, clientX: 0, clientY: 0, currentTarget: frame(), button: 0 })
  c.endGesture(1)
  expect(materialize).not.toHaveBeenCalled(); expect(session.dirty).toBe(false); expect(c.view.sizes.phone).toBeUndefined()
})
it('moves the single live frame continuously while its separate destination snaps to cells', () => {
  const c = setup({ size: 'desktop', width: 1600 }); c.begin(); const before = c.view, order = c.order
  c.startGesture('camera', false, { pointerId: 1, clientX: 100, clientY: 100, currentTarget: frame(), button: 0 })
  c.moveGesture({ pointerId: 1, clientX: 100, clientY: 113 })
  expect(c.panelStyle('camera')?.transform).toBe('translate(0px, 13px)')
  const destination = c.destinations.find((p) => p.id === 'camera')!.rect
  c.moveGesture({ pointerId: 1, clientX: 100, clientY: 126 })
  expect(c.panelStyle('camera')?.transform).toBe('translate(0px, 26px)')
  expect(c.destinations.find((p) => p.id === 'camera')!.rect).toEqual(destination)
  c.moveGesture({ pointerId: 1, clientX: 100, clientY: 193 })
  expect(c.destinations.find((p) => p.id === 'camera')!.rect.y).toBe(destination.y + 1)
  expect(c.gestureOrder).toEqual(order)
  expect(c.session.view).toEqual(before); expect(c.panelStyle('print')).toBeUndefined()
  c.endGesture(1)
  expect(c.panelStyle('camera')).toBeUndefined(); expect(c.destinations).toEqual([])
  expect(c.session.canUndo).toBe(true); c.undo(); expect(c.view).toEqual(before); expect(c.session.canUndo).toBe(false)
})
it('resizes continuously between row stops, with one atomic commit and cancellation', () => {
  const c = setup(); c.begin(); const before = c.view
  const height = c.resolved.panels.find((p) => p.id === 'camera')!.rect.height * 80 - 16
  c.startGesture('camera', true, { pointerId: 1, clientX: 0, clientY: 0, currentTarget: frame(), button: 0 })
  c.moveGesture({ pointerId: 1, clientX: 0, clientY: 53 })
  expect(c.panelStyle('camera')?.height).toBe(height + 53)
  expect(c.destinations.find((p) => p.id === 'camera')!.rect.height * 80 - 16).toBe(height + 80)
  c.escape(); expect(c.view).toEqual(before); expect(c.session.canUndo).toBe(false); expect(c.panelStyle('camera')).toBeUndefined()
})
it('keeps the bottom scroll limit while shrinking Console until pointer release', () => {
  const c = setup(); c.begin()
  const rows = c.guideRows
  c.startGesture('console', true, { pointerId: 1, clientX: 0, clientY: 0, currentTarget: frame(), button: 0 })
  c.moveGesture({ pointerId: 1, clientX: 0, clientY: -60 })
  expect(c.guideRows).toBe(rows)
  c.endGesture(1)
  expect(c.guideRows).toBe(rows - 1)
})
it('clamps a whole selection at the grid edges without changing member offsets', () => {
  const c = setup({ size: 'desktop', width: 1600 }); c.begin(); c.select('camera'); c.select('print')
  c.startGesture('camera', false, { pointerId: 1, clientX: 0, clientY: 0, currentTarget: frame(), button: 0 })
  c.moveGesture({ pointerId: 1, clientX: -500, clientY: -500 })
  expect(c.panelStyle('camera')?.transform).toBe('translate(0px, 0px)')
  expect(c.panelStyle('print')?.transform).toBe('translate(0px, 0px)')
  c.moveGesture({ pointerId: 1, clientX: 500, clientY: 53 })
  expect(c.panelStyle('camera')?.transform).toBe('translate(0px, 53px)')
  expect(c.panelStyle('print')?.transform).toBe('translate(0px, 53px)')
  c.cancelTransient(); expect(c.destinations).toEqual([])
})
it('keeps gesture geometry and destinations transient through pause', () => {
  const c = setup(); c.begin(); const before = c.view
  c.startGesture('camera', false, { pointerId: 1, clientX: 0, clientY: 0, currentTarget: frame(), button: 0 })
  c.moveGesture({ pointerId: 1, clientX: 0, clientY: 93 }); expect(c.destinations.length).toBe(1)
  c.interrupt('paused'); expect(c.destinations).toEqual([]); expect(c.gestureOrder).toBeUndefined()
  c.resume(); expect(c.view).toEqual(before); expect(c.session.canUndo).toBe(false)
})
it('holds the initial panel bounds through Edit and Preview when a frame arrives late', () => {
  const c = setup()
  const camera = { height: 290, folded: false }
  c.setMeasurements({ camera })
  const initial = c.resolved
  c.begin()
  c.setMeasurements({ camera: { ...camera, height: 210 } })
  expect(c.resolved).toEqual(initial)
  c.setPreview(true)
  expect(c.resolved).toEqual(initial)
  expect(c.session.dirty).toBe(false)
  c.cancel()
  c.setMeasurements({ camera: { ...camera, height: 210 } })
  expect(c.resolved).not.toEqual(initial)
})
it('does not replace the entry layout when the first measurement arrives in Edit', () => {
  const c = setup()
  const initial = c.resolved
  c.begin()
  c.setMeasurements({ camera: { height: 800, folded: false } })
  expect(c.resolved).toEqual(initial)
})
it('materializes before keyboard geometry and restores intrinsic layout in one undo', () => {
  const session = new HomeSession(), materialize = vi.fn((bounds: Parameters<HomeSession['materialize']>[0]) => session.materialize(bounds))
  const c = setup({ session, onBeforeSpatialEdit: materialize }); c.begin(); addMeasuredFrames(c); c.select('recent')
  const before = c.view
  expect(c.move(0, -1)).toBe(true)
  expect(materialize).toHaveBeenCalled(); expect(c.view.sizes.phone).toBeDefined()
  c.undo(); expect(c.view).toEqual(before)
})
it('rotation cancels pointer capture and unfinished displacement', () => {
  const c = setup(); c.begin(); const before = c.view, element = frame()
  c.startGesture('recent', false, { pointerId: 1, clientX: 0, clientY: 0, currentTarget: element, button: 0 }); c.moveGesture({ pointerId: 1, clientX: 0, clientY: -100 })
  c.configure({ ...c.options, size: 'tablet', width: 900 }); expect(c.gestureActive).toBe(false); expect(element.releasePointerCapture).toHaveBeenCalledWith(1); expect(c.view).toEqual(before)
})
it.each(['pause', 'runout', 'recovery', 'disconnect', 'start'])('suspends on %s and reveals saved operation without losing the draft', (reason) => {
  const c = setup(); const saved = c.view; c.begin(); remove(c, ['recent']); const draft = c.view
  c.configure({ ...c.options, safety: { ready: reason !== 'disconnect', attention: reason, eventKey: reason } })
  expect(c.session.suspended).toBe(true); expect(c.blocked).toBe(false); expect(c.view).toEqual(saved)
  c.configure({ ...c.options, safety: { ready: true, eventKey: 'ready' } }); expect(c.editing).toBe(false); c.resume(); expect(c.view).toEqual(draft)
})
it('a steady print keeps the layout editor open without a print shortcut', () => {
  const c = setup({ safety: { ready: true, eventKey: 'job-1' } }); c.begin(); c.configure({ ...c.options, safety: { ready: true, eventKey: 'job-1' } })
  expect(c.editing).toBe(true)
  expect(renderToStaticMarkup(createElement(HomeEditorControls, { controller: c }))).not.toContain('Print controls')
})
it('refreshes suspended controls when printer attention changes without an editor event', () => {
  const c = setup(); c.begin(); c.interrupt('start')
  let updates = 0
  const off = c.subscribe(() => { updates++ })
  c.configure({ ...c.options, safety: { ready: true, attention: 'paused' } })
  expect(updates).toBe(1)
  expect(renderToStaticMarkup(createElement(HomeEditorControls, { controller: c }))).not.toContain('Resume editing')
  c.configure({ ...c.options, safety: { ready: true } })
  expect(updates).toBe(2)
  expect(renderToStaticMarkup(createElement(HomeEditorControls, { controller: c }))).toContain('Resume editing')
  off()
})
it('Escape resolves the innermost state before selection or leaving', () => {
  const c = setup(); c.begin(); c.select('recent'); c.open('panels'); c.escape(); expect(c.surface).toBe(null); expect(c.selection).toEqual(['recent'])
  c.setPreview(true); c.escape(); expect(c.preview).toBe(false); c.escape(); expect(c.selection).toEqual([]); c.escape(); expect(c.editing).toBe(false)
})
it('preview preserves the live model/draft and guards inputs', () => {
  const c = setup(); c.begin(); const before = c.view; c.setPreview(true)
  expect(c.view).toEqual(before); expect(c.blocked).toBe(true); expect(c.edit({ kind: 'remove', widgets: ['recent'] })).toBe(false)
})
it('keeps the release-click guard after suspension and permits a fresh deliberate press', () => {
  const win = new EventTarget()
  vi.stubGlobal('window', win)
  const c = setup(); c.begin()
  c.startGesture('recent', false, { pointerId: 1, clientX: 0, clientY: 0, currentTarget: frame(), button: 0 })
  c.moveGesture({ pointerId: 1, clientX: 0, clientY: -100 }); c.interrupt('paused')
  const trailing = new Event('click', { cancelable: true }); Object.defineProperty(trailing, 'detail', { value: 1 })
  win.dispatchEvent(trailing); expect(trailing.defaultPrevented).toBe(true)
  win.dispatchEvent(new Event('pointerdown'))
  const next = new Event('click', { cancelable: true }); Object.defineProperty(next, 'detail', { value: 1 })
  win.dispatchEvent(next); expect(next.defaultPrevented).toBe(false)
})
it('commits an applied setting into the suspended draft when attention interrupts its pending fit', () => {
  const c = setup({ measureContent: () => null }); c.begin(); addFrames(c)
  c.applySettings('recent', { rows: 5 }); c.configure({ ...c.options, safety: { ready: false, eventKey: 'offline' } })
  vi.advanceTimersByTime(2500); expect(c.session.suspended).toBe(true)
  c.configure({ ...c.options, safety: { ready: true, eventKey: 'online' } }); c.resume()
  expect(c.view.settings.recent.rows).toBe(5); expect(c.view.sizes.phone).toBeUndefined()
})
it('renders named selectors and only applicable commands for mixed selections', () => {
  const c = setup(); c.begin(); c.select('print'); c.select('recent')
  const html = renderToStaticMarkup(createElement(HomePanelInspector, { controller: c }))
  expect(html).not.toContain('Remove panels'); expect(html).not.toContain('Merge as tabs'); expect(html).toContain('Fit to content')
  const panel = renderToStaticMarkup(createElement(HomePanelDecoration, { controller: c, id: 'print' }))
  expect(panel).toContain('aria-pressed="true"'); expect(panel).toContain('Move Print'); expect(panel).toContain('Required'); expect(panel).not.toContain('inert=')
})
it('keeps settings local when several cards are selected and preserves a tap before click', () => {
  const c = setup(); c.begin(); c.select('console'); c.select('print')
  const before = [...c.selection]
  c.startGesture('recent', false, { pointerId: 1, clientX: 0, clientY: 0, currentTarget: frame(), button: 0 })
  c.endGesture(1)
  expect(c.selection).toEqual(before)
  const panel = renderToStaticMarkup(createElement(HomePanelDecoration, { controller: c, id: 'recent' }))
  expect(panel).toContain('Recent files settings')
  expect(panel).not.toContain('Console settings')
  const actions = renderToStaticMarkup(createElement(HomePanelInspector, { controller: c }))
  expect(actions).not.toContain('Console settings')
  expect(actions).not.toContain('Keyboard controls')
})
it('keeps the view choice and Edit Home in the top bar menu outside Edit', () => {
  const c = setup()
  expect(c.inPage).toBe(false)
  const page = renderToStaticMarkup(createElement(HomeEditorControls, { controller: c }))
  expect(page).not.toContain('<select'); expect(page).not.toContain('Edit Home')
  expect(renderToStaticMarkup(createElement(HomeLayoutMenuButton, { controller: c }))).toContain('aria-label="Home view"')
  const labels = () => layoutMenuItems(c).filter(Boolean).map((item) => item && item.label)
  expect(labels()).toEqual(['Normal', 'Compact', 'Edit Home'])
  c.configure({ ...c.options, safety: { ready: true, attention: 'paused' } })
  expect(labels()).toEqual(['Normal', 'Compact'])
})
it('shows a page row only for an interrupted draft or a message to act on', () => {
  const c = setup(); c.begin(); c.interrupt('paused')
  expect(c.inPage).toBe(true)
  const page = renderToStaticMarkup(createElement(HomeEditorControls, { controller: c }))
  expect(page).toContain('Discard'); expect(page).not.toContain('<select')
  c.discardSuspended()
  expect(c.inPage).toBe(false)
  c.message = 'cancelled'
  expect(c.inPage).toBe(false)
  c.message = 'blocked'
  expect(c.inPage).toBe(true)
})
it('stays in the editor when the view changes there', () => {
  const c = setup(); c.begin()
  c.switchView('compact')
  expect(c.session.active).toBe('compact'); expect(c.editing).toBe(true)
  remove(c, ['recent'])
  c.switchView('normal')
  expect(c.surface).toBe('leave'); expect(c.session.active).toBe('compact')
  c.discard()
  expect(c.session.active).toBe('normal'); expect(c.editing).toBe(true); expect(c.session.dirty).toBe(false)
  const edit = renderToStaticMarkup(createElement(HomeEditorControls, { controller: c }))
  expect(edit).toContain('title="Used when Home is narrower than 600px">Narrow layout<')
})
it('switching views outside the editor leaves Edit closed', () => {
  const c = setup(); c.switchView('compact')
  expect(c.session.active).toBe('compact'); expect(c.editing).toBe(false)
})
it('renders edit controls without importing live widgets', () => {
  const c = setup()
  c.begin(); const edit = renderToStaticMarkup(createElement(HomeEditorControls, { controller: c }))
  expect(edit).not.toContain('Print controls'); expect(edit).toContain('Save'); expect(edit).toContain('Preview')
  expect(edit).not.toContain('Grid')
  expect(edit).toContain('Reset view')
  expect(renderToStaticMarkup(createElement(HomePanelInspector, { controller: c }))).not.toContain('Reset view')
})

describe('settled visible-content measurement', () => {
  it('has a bounded deadline even when animation frames stop in a background tab', () => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    const done = vi.fn()
    waitForContent(['recent'], new Map([['recent', frame()]]), () => 200, done)
    vi.advanceTimersByTime(1801)
    expect(done).toHaveBeenCalledExactlyOnceWith(null)
  })
  it('waits for non-placeholder content, then disconnects and never runs permanently', () => {
    const frames = new Map([['recent', frame()]])
    let loading = true
    const measure: ContentMeasure = () => loading ? null : 180
    const done = vi.fn(); waitForContent(['recent'], frames, measure, done)
    vi.advanceTimersByTime(500); expect(done).not.toHaveBeenCalled(); loading = false
    vi.advanceTimersByTime(300); expect(done).toHaveBeenCalledExactlyOnceWith({ recent: 180 })
    vi.advanceTimersByTime(5000); expect(done).toHaveBeenCalledTimes(1)
  })
  it('cancels the whole batch and removes temporary stretch suppression', () => {
    const element = frame(), done = vi.fn()
    const cancel = waitForContent(['recent'], new Map([['recent', element]]), () => 300, done)
    cancel(); vi.advanceTimersByTime(2500); expect(done).not.toHaveBeenCalled(); expect(element.classList.remove).toHaveBeenCalledWith('home-fit-measuring')
  })
})
