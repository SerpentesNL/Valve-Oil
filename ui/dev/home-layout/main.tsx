import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, Eye, Folder, Grid2X2, House, Menu, Move3d, OctagonX, Pencil, Plus, Redo2, RotateCcw, Settings, Terminal, Trash2, TriangleAlert, Undo2, X } from 'lucide-react'
import { Dialog } from '../../src/components/ui'
import { initLanguage } from '../../src/i18n'
import { FixtureBody, FoldGlyph, Icon, names, required, widgets, type DataState, type SampleState, type Widget } from './fixtures'
import { initialPanels, minimums, positions, type Panel, type Size, type View } from './layout'
import './study.css'

const query = new URLSearchParams(location.search)
const initialView: View = query.get('view') === 'compact' ? 'compact' : 'normal'
const initialState: SampleState = ['paused', 'recovery', 'offline'].includes(query.get('state') ?? '') ? query.get('state') as SampleState : 'printing'
type Draft = { panels: Panel[]; gap: number; rows: number; timestamps: boolean; lines: number; extra: Record<string, number>; reordered: boolean }
const baseline = (view: View): Draft => ({ panels: initialPanels(view), gap: view === 'normal' ? 14 : 8, rows: view === 'normal' ? 20 : 5, timestamps: false, lines: 150, extra: {}, reordered: false })
const label = (view: View) => view === 'normal' ? 'Normal' : 'Compact'
function Button({ children, onClick, primary = false, danger = false, title }: { children: ReactNode; onClick: () => void; primary?: boolean; danger?: boolean; title?: string }) {
  return <button type="button" title={title} aria-label={title} className={`btn ${primary ? 'btn-primary' : danger ? 'btn-danger' : ''}`} onClick={onClick}>{children}</button>
}
function useSize(): Size {
  const read = () => matchMedia('(min-width: 100rem)').matches ? 'desktop' : matchMedia('(min-width: 768px)').matches ? 'tablet' : 'phone'
  const [size, setSize] = useState<Size>(read)
  useEffect(() => { const update = () => setSize(read()); window.addEventListener('resize', update); return () => window.removeEventListener('resize', update) }, [])
  return size
}
function App() {
  const size = useSize()
  const [view, setView] = useState<View>(initialView)
  const [saved, setSaved] = useState<Record<View, Draft>>({ normal: baseline('normal'), compact: baseline('compact') })
  const [draft, setDraft] = useState<Draft | null>(() => query.get('edit') === '1' && initialState === 'printing' ? baseline(initialView) : null)
  const [editing, setEditing] = useState(!!draft)
  const [preview, setPreview] = useState(false)
  const [state, setState] = useState<SampleState>(initialState)
  const [long, setLong] = useState(query.get('long') === '1')
  const [data, setData] = useState<DataState>('populated')
  const [measurements, setMeasurements] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [folds, setFolds] = useState<Record<string, boolean>>({ macros: true, console: true })
  const [tab, setTab] = useState<Widget>('macros')
  const [heights, setHeights] = useState<Record<string, number>>({})
  const [history, setHistory] = useState<Draft[]>([])
  const [future, setFuture] = useState<Draft[]>([])
  const [modal, setModal] = useState<'leave' | 'catalog' | 'grid' | 'settings' | 'remove' | 'reset' | 'more' | 'selection' | null>(null)
  const [pendingView, setPendingView] = useState<View | null>(null)
  const [message, setMessage] = useState('')
  const [settingRows, setSettingRows] = useState(5)
  const [settingLines, setSettingLines] = useState(150)
  const [settingTime, setSettingTime] = useState(false)
  const [gapDraft, setGapDraft] = useState(8)
  const gridRef = useRef<HTMLDivElement>(null)
  const editRef = useRef<HTMLButtonElement>(null)
  const attentionPending = useRef(false)
  const [gridWidth, setGridWidth] = useState(0)
  const current = editing && draft ? draft : saved[view]
  const visible = preview && draft ? draft : current
  // Keep the 272px panel floor when an inspector reduces the available content width.
  const effectiveSize: Size = size === 'desktop' && gridWidth > 0 && gridWidth < 4 * 272 + 3 * current.gap ? 'tablet' : size
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved[view])
  const chosen = visible.panels.filter(panel => selected.includes(panel.id))
  const protectedSelection = chosen.some(panel => panel.widgets.some(required))
  const single = chosen.length === 1 ? chosen[0] : null
  const configurable = single?.widgets.find(id => id === 'recent' || id === 'console')
  const activeWidget = single?.widgets.includes(tab) ? tab : single?.widgets[0]
  const canConfigure = activeWidget === 'recent' || activeWidget === 'console'
  const editActive = editing && !preview
  const placement = positions(view, effectiveSize, visible.panels, heights, visible.gap, visible.reordered, !editing && !!folds.console)
  const present = new Set(visible.panels.flatMap(panel => panel.widgets))
  const missing = widgets.filter(id => !present.has(id))

  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    const observer = new ResizeObserver(entries => {
      const updates: Record<string, number> = {}
      for (const entry of entries) {
        const el = entry.target as HTMLElement
        if (el === grid) setGridWidth(entry.contentRect.width)
        else updates[el.dataset.measure!] = Math.ceil(el.getBoundingClientRect().height)
      }
      if (Object.keys(updates).length) setHeights(old => Object.entries(updates).some(([id, value]) => old[id] !== value) ? { ...old, ...updates } : old)
    })
    observer.observe(grid)
    grid.querySelectorAll<HTMLElement>('[data-measure]').forEach(el => observer.observe(el))
    return () => observer.disconnect()
  }, [visible.panels, editing, preview, size, folds])

  useEffect(() => { document.documentElement.lang = 'en'; document.documentElement.classList.add('dark') }, [])
  useEffect(() => {
    if (state !== 'printing') {
      setEditing(false); setPreview(false); setModal(null)
      attentionPending.current = true
    }
  }, [state, size])
  // Reveal the job once after the one visible tree settles, not before its measured lanes reflow.
  useEffect(() => {
    if (!attentionPending.current) return
    const timer = setTimeout(() => {
      const panel = document.getElementById('panel-print')
      panel?.scrollIntoView({ block: 'start' }); panel?.focus({ preventScroll: true })
      attentionPending.current = false
    }, 100)
    return () => clearTimeout(timer)
  }, [state, size, heights, editing])
  function printControls() {
    attentionPending.current = true
    setEditing(false); setPreview(false)
  }
  function update(next: Draft) {
    if (!draft) return
    setHistory(old => [...old, draft]); setFuture([]); setDraft(next)
    setMessage('Draft updated. Nothing has been saved.')
  }
  function begin() {
    setDraft(old => old ?? structuredClone(saved[view])); setEditing(true); setPreview(false); setSelected([])
  }
  function finish(save: boolean) {
    if (save && draft) setSaved(old => ({ ...old, [view]: draft }))
    setDraft(null); setEditing(false); setPreview(false); setSelected([]); setHistory([]); setFuture([]); setModal(null)
    if (pendingView) { setView(pendingView); setPendingView(null) }
    setMessage(save ? 'Sample layout kept until this page is reloaded.' : 'Draft discarded.')
    requestAnimationFrame(() => editRef.current?.focus())
  }
  function leave(nextView?: View) {
    if (nextView) setPendingView(nextView)
    if (dirty) setModal('leave')
    else { finish(false); if (nextView) setView(nextView) }
  }
  function toggle(id: string, range = false) {
    if (range && selected.length) {
      const ids = visible.panels.map(panel => panel.id)
      const from = ids.indexOf(selected[selected.length - 1]); const to = ids.indexOf(id)
      setSelected(ids.slice(Math.min(from, to), Math.max(from, to) + 1))
    } else setSelected(old => old.includes(id) ? old.filter(item => item !== id) : [...old, id])
  }
  function move(direction: -1 | 1) {
    if (!draft || !selected.length) return
    const panels = [...draft.panels]
    const indices = panels.map((panel, i) => selected.includes(panel.id) ? i : -1).filter(i => i >= 0)
    if (direction === -1) { for (const i of indices) if (i > 0 && !selected.includes(panels[i - 1].id)) [panels[i - 1], panels[i]] = [panels[i], panels[i - 1]] }
    else { for (const i of indices.reverse()) if (i < panels.length - 1 && !selected.includes(panels[i + 1].id)) [panels[i + 1], panels[i]] = [panels[i], panels[i + 1]] }
    update({ ...draft, panels, reordered: true })
  }
  function resize(delta: number) {
    if (!draft || !single) return
    update({ ...draft, extra: { ...draft.extra, [single.id]: Math.max(0, (draft.extra[single.id] ?? 0) + delta) } })
  }
  function focusPanel(id: string) { requestAnimationFrame(() => { const el = document.getElementById(`select-${id}`); el?.scrollIntoView({ block: 'nearest' }); el?.focus() }) }
  const selectionControls = <aside className="study-inspector" aria-label="Selected panels">
    <div className="study-selection-head"><strong>{selected.length} selected</strong><Button onClick={() => setSelected(visible.panels.map(panel => panel.id))}>Select all</Button>{selected.length > 0 && <Button onClick={() => setSelected([])}>Clear</Button>}</div>
    {!selected.length ? <p className="study-hint">Select a named panel to try the layout controls.</p> : <>
      <p className="study-hint">{chosen.map(panel => panel.widgets.map(id => names[id]).join(' + ')).join(', ')}</p>
      {protectedSelection && <p className="sample-warning">Print and Filament stay in their own panels.</p>}
      <div className="study-control-pair"><Button onClick={() => move(-1)}><ArrowUp size={16} />Move up</Button><Button onClick={() => move(1)}><ArrowDown size={16} />Move down</Button></div>
      {single && <div className="study-height"><span>Extra height</span><Button title="Reduce panel height by 32 pixels" onClick={() => resize(-32)}>−</Button><b>{draft?.extra[single.id] ?? 0} px</b><Button title="Increase panel height by 32 pixels" onClick={() => resize(32)}>+</Button></div>}
      <Button onClick={() => { if (!draft) return; const extra = { ...draft.extra }; selected.forEach(id => delete extra[id]); update({ ...draft, extra }) }}>Fit to content</Button>
      {single && single.widgets.length > 1 && <div className="seg">{single.widgets.map(id => <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id} className={tab === id ? 'on' : ''}>{names[id]}</button>)}</div>}
      {(canConfigure || configurable && single?.widgets.length === 1) && <Button onClick={() => { setSettingRows(visible.rows); setSettingLines(visible.lines); setSettingTime(visible.timestamps); setModal('settings') }}><Settings size={16} />Settings</Button>}
      {!protectedSelection && <Button danger onClick={() => setModal('remove')}><Trash2 size={16} />Remove panel{selected.length > 1 ? 's' : ''}</Button>}
    </>}
  </aside>

  return <>
    <a className="study-skip" href="#study-home">Skip to Home</a>
    <details className="study-lab"><summary>Home layout study <span>Fixtures only · no printer connection</span></summary><div className="study-lab-controls">
      <label>Sample state<select className="field" value={state} onChange={e => setState(e.target.value as SampleState)}>{['printing', 'paused', 'recovery', 'offline'].map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Sample data<select className="field" value={data} onChange={e => setData(e.target.value as DataState)}>{['populated', 'loading', 'empty'].map(value => <option key={value}>{value}</option>)}</select></label>
      <label><input type="checkbox" checked={long} onChange={e => setLong(e.target.checked)} />Long labels</label><label><input type="checkbox" checked={measurements} onChange={e => setMeasurements(e.target.checked)} />Panel measurements</label><a href="./README.md">Developer notes</a>
    </div></details>
    <div className="study-shell">
      <nav className="study-rail" aria-label="Main navigation"><img src="/favicon.svg" width="25" height="42" alt="Valve Oil" />{[['Home', House], ['Files', Folder], ['Control', Move3d], ['Console', Terminal], ['Tune', Grid2X2], ['History', RotateCcw], ['System', Grid2X2], ['Settings', Settings]].map(([text, Component]) => { const NavIcon = Component as typeof House; return <button key={text as string} className={`rail-item ${text === 'Home' ? 'on' : ''}`} onClick={() => text === 'Home' ? leave() : setMessage(`${text} is outside this Home layout study.`)} aria-current={text === 'Home' ? 'page' : undefined}><NavIcon size={20} /><span>{text as string}</span></button> })}</nav>
      <div className="study-app">
        <header className="study-topbar"><span className="wordmark">VALVE OIL</span><strong className="study-printer">{long ? 'Workshop QIDI Max 4 — reinforced enclosure' : 'QIDI Max 4'}</strong><span className={`pill ${state === 'offline' ? 'tone-bad' : state === 'printing' ? 'tone-accent' : 'tone-warn'}`}>{state === 'printing' ? 'Printing · 64%' : state === 'paused' ? 'Paused' : state === 'offline' ? 'Offline' : 'Recovery'}</span><button className="estop" onClick={() => setMessage('Emergency stop sample only. No command was sent.')}><OctagonX size={16} /><span className="study-estop-long">Emergency stop</span><span className="study-estop-short">Stop</span></button></header>
        <div className="study-scroll" id="study-scroll">
          {state !== 'printing' && <div className={`study-global-alert ${state === 'offline' ? 'tone-bad' : 'tone-warn'}`} role="status"><TriangleAlert size={18} /><span>{state === 'paused' ? 'Print paused. Editing is suspended.' : state === 'recovery' ? 'Print interrupted by power loss.' : 'Connection lost. Last known values.'}</span><button className="btn" onClick={() => document.getElementById('panel-print')?.scrollIntoView({ block: 'start' })}>Print controls</button></div>}
          {draft && !editing && <div className="study-draft"><span>Layout draft kept in memory</span>{state === 'printing' && <Button onClick={begin}>Resume editing</Button>}<Button onClick={() => finish(false)}>Discard draft</Button></div>}
          <main id="study-home" className={`study-home ${editActive ? 'is-editing' : ''}`}>
            <div className="study-page-head"><h1>{editing ? preview ? 'Preview Home' : 'Edit Home' : 'Home'}</h1>{editing ? <><span>{label(view)} / {size}{effectiveSize !== size ? ' · two lanes' : ''}</span><Button onClick={printControls}>Print controls</Button></> : <><div className="seg" aria-label="Home view">{(['normal', 'compact'] as View[]).map(value => <button className={view === value ? 'on' : ''} aria-pressed={view === value} onClick={() => draft ? leave(value) : setView(value)} key={value}>{label(value)}</button>)}</div>{state === 'printing' && <button className="btn" ref={editRef} onClick={begin}><Pencil size={16} />Edit</button>}</>}</div>
            {editActive && <div className="study-edit-tools"><Button onClick={() => setModal('catalog')}><Plus size={16} />Add widget</Button><Button onClick={() => { setGapDraft(current.gap); setModal('grid') }}><Grid2X2 size={16} />Grid</Button>{history.length > 0 && <Button title="Undo layout change" onClick={() => { if (!draft) return; setFuture(old => [...old, draft]); setDraft(history[history.length - 1]); setHistory(old => old.slice(0, -1)) }}><Undo2 size={16} /></Button>}{future.length > 0 && <Button title="Redo layout change" onClick={() => { if (!draft) return; setHistory(old => [...old, draft]); setDraft(future[future.length - 1]); setFuture(old => old.slice(0, -1)) }}><Redo2 size={16} /></Button>}<Button onClick={() => setModal('reset')}><RotateCcw size={16} />Reset</Button></div>}
            {preview && <p className="study-hint">Printer controls are inactive in this preview.</p>}
            <div className="study-workspace">
              <div ref={gridRef} className={`study-grid ${view} ${effectiveSize}`} style={{ '--study-gap': `${visible.gap}px` } as CSSProperties} aria-label={`${label(view)} Home panels`}>
                {visible.panels.map(panel => {
                  const id = panel.widgets.length > 1 ? tab : panel.widgets[0]
                  const actualId = panel.widgets.includes(id) ? id : panel.widgets[0]
                  const foldable = !['camera', 'print'].includes(panel.id) && (size === 'phone' || ['macros', 'console'].includes(panel.id))
                  const folded = !editing && foldable && !!folds[panel.id]
                  const title = panel.widgets.length > 1 ? 'Macros + Console' : names[actualId]
                  return <section key={panel.id} id={`panel-${panel.id}`} tabIndex={-1} data-panel={panel.id} className={`card study-panel ${selected.includes(panel.id) && editActive ? 'selected' : ''}`} style={{ gridColumn: placement[panel.id]?.column, gridRow: placement[panel.id]?.row, minHeight: placement[panel.id]?.minHeight }} aria-label={title}>
                    <div data-measure={panel.id} className="study-panel-measure" style={{ paddingBottom: (panel.id === 'camera' && !editActive ? 10 : 16) + (visible.extra[panel.id] ?? 0) }}>
                      {editActive ? <button id={`select-${panel.id}`} className="study-panel-selector" aria-pressed={selected.includes(panel.id)} onClick={e => toggle(panel.id, e.shiftKey)} onKeyDown={e => { if (['ArrowUp', 'ArrowDown'].includes(e.key) && selected.includes(panel.id)) { e.preventDefault(); e.shiftKey ? resize(e.key === 'ArrowUp' ? -32 : 32) : move(e.key === 'ArrowUp' ? -1 : 1) } }}><span className="study-checkbox">{selected.includes(panel.id) && <Check size={14} />}</span><Icon id={actualId} /><strong>{title}</strong>{panel.widgets.some(required) && <span className="lbl">Required</span>}</button> : <h2 className="card-title">{foldable ? <button className="study-fold-title" aria-expanded={!folded} onClick={() => setFolds(old => ({ ...old, [panel.id]: !old[panel.id] }))}><FoldGlyph open={!folded} /><Icon id={actualId} />{title}</button> : <span className="study-fold-title"><Icon id={actualId} />{title}</span>}</h2>}
                      {measurements && <p className="study-measure">{Math.round(gridRef.current?.querySelector(`[data-panel="${panel.id}"]`)?.getBoundingClientRect().width ?? 0)} × {heights[panel.id] ?? '…'} px · study minimum {Math.max(...panel.widgets.map(widget => minimums[widget].width))} × {Math.max(...panel.widgets.map(widget => minimums[widget].height)) + (panel.widgets.length > 1 ? 51 : 0)} px</p>}
                      {!folded && <>{panel.widgets.length > 1 && <div className="seg study-tabs" aria-label="Panel tabs">{panel.widgets.map(widget => <button key={widget} aria-pressed={actualId === widget} className={actualId === widget ? 'on' : ''} onClick={() => setTab(widget)}>{names[widget]}</button>)}</div>}<div className="study-fixture-body" inert={editActive || preview ? true : undefined} onClickCapture={e => { const target = e.target as HTMLElement; if (target.closest('button,input') && !target.closest('.seg')) { e.preventDefault(); e.stopPropagation(); setMessage('Presentation sample only. No printer command was sent.') } }}><FixtureBody id={actualId} state={state} long={long} compact={view === 'compact'} rows={visible.rows} timestamps={visible.timestamps} lines={visible.lines} data={data} /></div></>}
                    </div>
                  </section>
                })}
              </div>
              {editActive && <div className="study-inline-inspector">{selectionControls}</div>}
            </div>
          </main>
        </div>
        {editing && <footer className="study-editor-footer">{editActive && <div className="study-selection-shortcut"><Button onClick={() => setModal('selection')}>{selected.length} selected · Panel controls</Button></div>}<Button onClick={printControls}>Print controls</Button><Button onClick={() => leave()}>Cancel</Button><Button onClick={() => setPreview(!preview)}><Eye size={16} />{preview ? 'Back to editor' : 'Preview'}</Button><Button primary onClick={() => finish(true)}><Check size={16} />Save</Button></footer>}
        <nav className="study-bottom" aria-label="Mobile navigation">{[['Home', House], ['Files', Folder], ['Control', Move3d], ['More', Menu]].map(([text, Component]) => { const NavIcon = Component as typeof House; return <button key={text as string} className={text === 'Home' ? 'on' : ''} onClick={() => text === 'More' ? setModal('more') : text === 'Home' ? leave() : setMessage(`${text} is outside this Home layout study.`)}><NavIcon size={21} /><span>{text as string}</span></button> })}</nav>
      </div>
    </div>
    <div className="study-live" role="status" aria-live="polite">{message || `${selected.length} panels selected`}{message && <button aria-label="Dismiss message" onClick={() => setMessage('')}><X size={14} /></button>}</div>
    <Dialog key={modal ?? 'closed'} open={modal !== null} onClose={() => { setModal(null); setPendingView(null) }} title={modal === 'leave' ? `Leave ${label(view)}?` : modal === 'catalog' ? 'Add widget' : modal === 'grid' ? `Grid / ${size}` : modal === 'settings' ? `${names[(activeWidget ?? configurable) as Widget]} settings` : modal === 'remove' ? 'Remove selected panels?' : modal === 'reset' ? `Reset ${label(view)}?` : modal === 'selection' ? 'Panel controls' : 'More'}>
      {modal === 'leave' && <div className="study-dialog-stack"><p>Your layout has unsaved changes.</p><Button primary onClick={() => finish(true)}>Save</Button><Button danger onClick={() => finish(false)}>Discard changes</Button><Button onClick={() => { setModal(null); setPendingView(null) }}>Keep editing</Button></div>}
      {modal === 'catalog' && <div className="study-dialog-stack">{missing.length === 0 ? <p>All widgets are already on Home.</p> : missing.map(id => <div className="study-catalog-row" key={id}><Icon id={id} /><strong>{names[id]}</strong><Button primary onClick={() => { if (!draft) return; update({ ...draft, panels: [...draft.panels, { id, widgets: [id] }], reordered: true }); setModal(null); setSelected([id]); focusPanel(id) }}>Add</Button></div>)}</div>}
      {modal === 'grid' && <div className="study-dialog-stack"><p>{size === 'phone' ? 'One column' : size === 'tablet' ? '6 tracks · two panel lanes' : '12 tracks · four panel lanes'}</p><label>Gap<select className="field" value={gapDraft} onChange={e => setGapDraft(Number(e.target.value))}><option value={8}>8 px</option><option value={14}>14 px</option></select></label><div className="study-control-pair"><Button onClick={() => setModal(null)}>Cancel</Button><Button primary onClick={() => { if (draft) update({ ...draft, gap: gapDraft }); setModal(null) }}>Apply</Button></div></div>}
      {modal === 'settings' && <div className="study-dialog-stack">{(activeWidget ?? configurable) === 'recent' ? <label>Recent files<select className="field" value={settingRows} onChange={e => setSettingRows(Number(e.target.value))}>{[5, 10, 20].map(rows => <option key={rows}>{rows}</option>)}</select></label> : <><label><input type="checkbox" checked={settingTime} onChange={e => setSettingTime(e.target.checked)} />Show timestamps</label><details><summary>Advanced</summary><label>Visible lines<select className="field" value={settingLines} onChange={e => setSettingLines(Number(e.target.value))}>{[50, 100, 150].map(lines => <option key={lines}>{lines}</option>)}</select></label></details></>}<div className="study-control-pair"><Button onClick={() => setModal(null)}>Cancel</Button><Button primary onClick={() => { if (draft) update({ ...draft, rows: settingRows, lines: settingLines, timestamps: settingTime }); setModal(null) }}>Apply</Button></div></div>}
      {modal === 'remove' && <div className="study-dialog-stack"><p>{chosen.map(panel => panel.widgets.map(id => names[id]).join(' + ')).join(', ')}</p><p>Display options are kept. Printer data is not changed.</p><div className="study-control-pair"><Button onClick={() => setModal(null)}>Cancel</Button><Button danger onClick={() => { if (draft && !protectedSelection) update({ ...draft, panels: draft.panels.filter(panel => !selected.includes(panel.id)) }); setSelected([]); setModal(null) }}>Remove panels</Button></div></div>}
      {modal === 'reset' && <div className="study-dialog-stack"><p>Restore the original widgets, positions and display settings for this view. The other view stays as it is.</p><div className="study-control-pair"><Button onClick={() => setModal(null)}>Cancel</Button><Button primary onClick={() => { update(baseline(view)); setSelected([]); setModal(null) }}>Reset view</Button></div></div>}
      {modal === 'selection' && selectionControls}
      {modal === 'more' && <div className="study-dialog-stack">{['Console', 'Tune', 'History', 'System', 'Settings', 'Updates', 'Fluidd'].map(name => <Button key={name} onClick={() => { setMessage(`${name} is outside this Home layout study.`); setModal(null) }}>{name}</Button>)}</div>}
    </Dialog>
  </>
}
void initLanguage().then(() => createRoot(document.getElementById('root')!).render(<App />))
