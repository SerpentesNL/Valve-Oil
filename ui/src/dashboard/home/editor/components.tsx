import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, CheckSquare, Eye, Grid2X2, Maximize2, Minus, MoreHorizontal, Move, Plus, Printer, Redo2, RotateCcw, Settings, Settings2, Square, Trash2, Undo2, X } from 'lucide-react'
import { t, locale, type MessageKey } from '../../../i18n'
import { Dialog, Field, MenuButton, Segmented, Toggle } from '../../../components/ui'
import { builtIn, SETTINGS_OPTIONS, GAPS, REQUIRED, TRACKS, type Panel, type WidgetId, type WidgetSettings } from '../model'
import type { HomeEditorController } from './controller'

export const widgetLabel = (id: WidgetId) => t(`home.editor.widgets.${id}` as MessageKey)
export const panelLabel = (tabs: WidgetId[]) => new Intl.ListFormat(locale(), { style: 'short', type: 'conjunction' }).format(tabs.map(widgetLabel))
const viewLabel = (c: HomeEditorController) => t(`home.editor.${c.session.active}` as MessageKey)

function Button({ children, onClick, icon, primary = false, danger = false, label, compact = false, className = '' }: { children?: ReactNode; onClick: () => void; icon?: ReactNode; primary?: boolean; danger?: boolean; label?: string; compact?: boolean; className?: string }) {
  return <button type="button" className={`btn ${primary ? 'btn-primary' : danger ? 'btn-danger' : ''} ${compact ? 'home-editor-compact' : ''} ${className}`} onClick={onClick} title={label ?? (compact && typeof children === 'string' ? children : undefined)} aria-label={label ?? (compact && typeof children === 'string' ? children : undefined)}>{icon}{children && <span className="home-editor-button-text">{children}</span>}</button>
}
function Message({ controller: c }: { controller: HomeEditorController }) {
  if (c.message === 'restored' || c.message === 'cancelled') return <span role="status" className="home-editor-sr">{t(`home.editor.errors.${c.message}`)}</span>
  return c.message && <div role="alert" className="home-editor-message">
    <span>{t(`home.editor.errors.${c.message}` as MessageKey)}</span>
    {c.message === 'refused' && <Button onClick={c.retry}>{t('common.retry')}</Button>}
    <Button label={t('common.dismiss')} icon={<X size={17} />} onClick={() => { c.message = null; c.notify() }} />
  </div>
}

export function HomeEditorControls({ controller: c }: { controller: HomeEditorController }) {
  const editing = c.editing
  return <div className={`home-editor-controls ${editing ? 'is-editing' : ''}`} data-home-editor-controls>
    <div className="home-editor-primary" data-home-edit-entry={!editing ? '' : undefined}
      onPointerDownCapture={(event) => {
        // A held printer action must lose focus so its hold is cancelled.
        if (!editing && c.pendingCommand && !document.querySelector('.dashboard-grid .hold.holding')) event.preventDefault()
      }}>
      <div className="home-editor-heading">
        {editing && <strong className="home-editor-sr">{c.preview ? t('home.editor.preview') : t('home.editor.edit_title')}</strong>}
        <label className="home-view-picker"><span className="home-editor-sr">{t('home.editor.view')}</span>
          <select className="field" value={c.session.active} onChange={(e) => c.switchView(e.target.value as 'normal' | 'compact')}>
            <option value="normal">{t('home.editor.normal')}</option><option value="compact">{t('home.editor.compact')}</option>
          </select>
        </label>
        {editing && <span className="home-editor-size">{t(`home.editor.sizes.${c.options.size}` as MessageKey)}</span>}
      </div>
      {editing && c.options.size === 'desktop' && <HomeEditorTools controller={c} />}
      <div className="home-editor-buttons">
        {editing ? <>
          <Button compact onClick={c.returnToPrint} icon={<Printer size={16} />}>{t('home.editor.print_controls')}</Button>
          <Button compact onClick={c.cancel} icon={<X size={16} />}>{t('common.cancel')}</Button>
          <Button primary onClick={c.save} icon={<Check size={16} />}>{t('common.save')}</Button>
        </> : c.session.suspended ? <>
          {c.canEdit && <Button primary onClick={c.resume}>{t('home.editor.resume')}</Button>}
          <Button onClick={() => c.requestLeave(c.discardSuspended)}>{t('home.editor.discard_draft')}</Button>
        </> : c.canEdit && <Button onClick={c.begin} icon={<Settings2 size={16} />}>{t('home.editor.edit')}</Button>}
      </div>
    </div>
    {editing && c.options.size !== 'desktop' && <HomeEditorTools controller={c} />}
    {c.fitting && <div className="home-editor-message"><span role="status">{t('home.editor.fitting')}</span><Button onClick={() => { c.cancelFit(); c.notify() }}>{t('home.editor.cancel_fit')}</Button></div>}
    {c.session.suspended && <p className="home-editor-message" role="status">{t('home.editor.suspended')}{c.interruption && <span>{c.interruption}</span>}</p>}
    {!editing && (c.session.unreadable || c.session.invalid.includes(c.session.active)) && <p className="home-editor-message" role="status">{t('home.editor.invalid_storage')}</p>}
    <Message controller={c} />
    <EditorSurfaces controller={c} />
  </div>
}

function HomeEditorTools({ controller: c }: { controller: HomeEditorController }) {
  return <div className="home-editor-secondary">
      {c.preview ? <>
        <span>{t('home.editor.preview_notice')}</span>
        <Button onClick={() => c.setPreview(false)} icon={<ArrowLeft size={16} />}>{t('home.editor.back_to_edit')}</Button>
      </> : <>
        <Button compact onClick={() => c.open('catalog')} icon={<Plus size={16} />}>{t('home.editor.add')}</Button>
        <Button compact onClick={() => c.open('grid')} icon={<Grid2X2 size={16} />}>{t('home.editor.grid')}</Button>
        <span className="home-editor-history">{c.session.canUndo && <Button onClick={c.undo} label={t('home.editor.undo')} icon={<Undo2 size={17} />} />}</span>
        <span className="home-editor-history">{c.session.canRedo && <Button onClick={c.redo} label={t('home.editor.redo')} icon={<Redo2 size={17} />} />}</span>
        <Button label={t('home.editor.panels')} onClick={() => c.open('panels')} icon={<CheckSquare size={17} />}><span className="home-editor-count">{c.selection.length}</span></Button>
        <span role="status" aria-live="polite" className="home-editor-sr">{t('home.editor.selected', { count: c.selection.length })}</span>
        <Button compact onClick={() => c.setPreview(true)} icon={<Eye size={16} />}>{t('home.editor.preview')}</Button>
      </>}
  </div>
}

export function HomeGridGuides({ controller: c }: { controller: HomeEditorController }) {
  const { grid, panels } = c.resolved
  const rows = Math.max(0, ...panels.map(({ rect }) => rect.y + rect.height)) + 3
  return <><div className="home-grid-guides" aria-hidden="true" style={{ gridRow: `1 / span ${rows}` }}>
    {Array.from({ length: rows * grid.tracks }, (_, i) => <div key={i} />)}
  </div>{c.destinations.map(({ id, rect }) => <div key={id} className="home-editor-destination" data-home-destination={id} aria-hidden="true" style={{ gridColumn: `${rect.x + 1} / span ${rect.width}`, gridRow: `${rect.y + 1} / span ${rect.height}` }} />)}</>
}

export function HomePanelDecoration({ controller: c, id }: { controller: HomeEditorController; id: string }) {
  const tabs = c.panelName(id), name = panelLabel(tabs), selected = c.selection.includes(id)
  const required = tabs.some((tab) => REQUIRED.includes(tab))
  const widget = c.activeTab(id)
  const settings = widget === 'recent' || widget === 'console' ? widget : null
  const select = (event: React.MouseEvent) => c.select(id, event.shiftKey)
  const gestureProps = (resize: boolean) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      // Touch pans the body. Direct manipulation starts only on its grip or corner.
      if (e.pointerType === 'touch' && e.currentTarget.hasAttribute('data-home-selector')) return
      e.preventDefault(); c.startGesture(id, resize, e)
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => c.moveGesture(e),
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => c.endGesture(e.pointerId),
    onPointerCancel: () => { c.cancelTransient(); c.notify() },
    onLostPointerCapture: () => { if (c.gestureActive) { c.cancelTransient(); c.notify() } },
  })
  return <div className="home-panel-controls" data-home-editor-panel={id} data-arranging={selected && c.arranging || undefined}
    onDragOver={(event) => { if (c.tabDrag && !required) { event.preventDefault(); event.dataTransfer.dropEffect = 'move' } }}
    onDrop={(event) => { if (c.tabDrag && !required) { event.preventDefault(); event.stopPropagation(); c.dropTab(id) } }}>
    <button type="button" className="home-panel-selector" data-home-selector aria-pressed={selected}
      aria-label={required ? `${name}, ${t('home.editor.required')}` : name} onClick={select} {...gestureProps(false)} />
    <div className="home-panel-rail">
      <button type="button" className="home-panel-grip" data-home-handle aria-label={t('home.editor.move', { name })} onClick={select} {...gestureProps(false)}>
        {selected ? <CheckSquare size={20} /> : <Square size={20} />}
        {tabs.length === 1 && <span>{name}</span>}
      </button>
      {tabs.length > 1 && <EditorTabs controller={c} panel={{ id, tabs }} />}
      {settings && <button type="button" className="iconbtn" aria-label={t('home.editor.widget_settings', { name: widgetLabel(settings) })} onClick={() => c.settings(settings)}><Settings size={19} /></button>}
      <MenuButton button={<MoreHorizontal size={20} />} label={t('home.editor.panel_actions', { name })} items={[
        { label: t('home.editor.fit'), icon: <Maximize2 size={16} />, onSelect: () => c.fit([id]) },
        tabs.length > 1 && !!widget && { label: t('home.editor.detach', { name: widgetLabel(widget) }), onSelect: () => c.detach(widget) },
        !required && { label: t('common.remove'), danger: true, icon: <Trash2 size={16} />, onSelect: () => c.askRemove(tabs) },
      ]} />
    </div>
    <button type="button" className="home-editor-resize" data-home-handle aria-label={t('home.editor.resize', { name })} {...gestureProps(true)} />
  </div>
}

function EditorTabs({ controller: c, panel }: { controller: HomeEditorController; panel: Panel }) {
  const groupId = useId()
  const active = c.activeTab(panel.id)
  const bodyId = c.frames.get(panel.id)?.querySelector<HTMLElement>('.dashboard-group-body')?.id
  const select = (widget: WidgetId) => c.setActiveTab(panel.id, widget)
  const key = (event: KeyboardEvent, widget: WidgetId) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault(); event.stopPropagation()
    const index = panel.tabs.indexOf(widget)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? panel.tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : panel.tabs.length - 1)) % panel.tabs.length
    select(panel.tabs[next])
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }
  return <div role="tablist" aria-label={panelLabel(panel.tabs)} className="home-editor-tabs">
    {panel.tabs.map((widget) => <button key={widget} type="button" role="tab" id={`${groupId}-${widget}`} aria-controls={bodyId} aria-selected={widget === active} tabIndex={widget === active ? 0 : -1}
      draggable onDragStart={(event) => { c.startTabDrag(panel.id, widget); event.dataTransfer.setData('application/x-vo-home-tab', widget); event.dataTransfer.effectAllowed = 'move' }}
      onDragOver={(event) => { if (c.tabDrag) event.preventDefault() }}
      onDrop={(event) => { if (c.tabDrag) { event.preventDefault(); event.stopPropagation(); c.dropTab(panel.id, widget) } }}
      onDragEnd={() => { c.tabDrag = null; c.notify() }}
      onKeyDown={(event) => key(event, widget)} onClick={() => select(widget)}>{widgetLabel(widget)}</button>)}
  </div>
}

export function HomePanelInspector({ controller: c }: { controller: HomeEditorController }) {
  const single = c.selection.length === 1 ? c.resolved.panels.find((panel) => panel.id === c.selection[0]) : null
  return <div className="home-editor-inspector">
    <div className="home-editor-buttons"><Button onClick={c.selectAll}>{t('home.editor.select_all')}</Button>{!!c.selection.length && <Button onClick={c.clear}>{t('home.editor.clear')}</Button>}</div>

    {!!c.selection.length ? <>
      <div className="home-editor-step-buttons">
        {c.options.size !== 'phone' && <Button label={t('home.editor.left')} onClick={() => c.move(-1, 0)} icon={<ArrowLeft size={18} />} />}
        <Button label={t('home.editor.up')} onClick={() => c.move(0, -1)} icon={<ArrowUp size={18} />} />
        <Button label={t('home.editor.down')} onClick={() => c.move(0, 1)} icon={<ArrowDown size={18} />} />
        {c.options.size !== 'phone' && <Button label={t('home.editor.right')} onClick={() => c.move(1, 0)} icon={<ArrowRight size={18} />} />}
      </div>
      {single && <>
        {c.options.size !== 'phone' && <div className="home-editor-dimension"><span>{t('home.editor.width')}</span><Button onClick={() => c.resize(-1, 0)} label={t('home.editor.narrower')} icon={<Minus size={17} />} /><output>{single.rect.width}</output><Button onClick={() => c.resize(1, 0)} label={t('home.editor.wider')} icon={<Plus size={17} />} /></div>}
        <div className="home-editor-dimension"><span>{t('home.editor.height')}</span><Button onClick={() => c.resize(0, -1)} label={t('home.editor.shorter')} icon={<Minus size={17} />} /><output>{single.rect.height}</output><Button onClick={() => c.resize(0, 1)} label={t('home.editor.taller')} icon={<Plus size={17} />} /></div>
      </>}
      <div className="home-editor-buttons">
        <Button onClick={() => { c.close(); c.fit() }} icon={<Maximize2 size={16} />}>{t('home.editor.fit')}</Button>
        {c.actions.merge && <Button onClick={c.merge}>{t('home.editor.merge')}</Button>}
        {c.actions.split && <Button onClick={c.split}>{t('home.editor.split')}</Button>}
        {c.actions.remove && <Button danger onClick={() => c.askRemove()} icon={<Trash2 size={16} />}>{t('home.editor.remove')}</Button>}
      </div>
      {single && single.tabs.length > 1 && <TabOperations controller={c} panel={single} />}
    </> : <p>{t('home.editor.choose')}</p>}
    <details open={!c.selection.length}><summary>{t('home.editor.panels_short')}</summary><div className="home-editor-panel-list">
      {c.resolved.panels.map((panel) => <button key={panel.id} type="button" className={`choice ${c.selection.includes(panel.id) ? 'on' : ''}`} aria-pressed={c.selection.includes(panel.id)} onClick={(e) => c.select(panel.id, e.shiftKey)}>{panelLabel(panel.tabs)}{panel.tabs.every((tab) => c.catalog.find((item) => item.id === tab)?.available === false) && <small>{t('home.editor.not_available')}</small>}</button>)}
    </div></details>
    <Button onClick={() => c.open('reset')} icon={<RotateCcw size={16} />}>{t('home.editor.reset')}</Button>
    <Message controller={c} />
  </div>
}

function TabOperations({ controller: c, panel }: { controller: HomeEditorController; panel: Panel }) {
  const widget = c.activeTab(panel.id) ?? panel.tabs[0]
  const index = panel.tabs.indexOf(widget)
  const targets = c.view.panels.filter((p) => p.id !== panel.id && p.tabs.every((tab) => !REQUIRED.includes(tab)))
  return <div className="home-editor-tab-operations">
    <EditorTabs controller={c} panel={panel} />
    <div className="home-editor-buttons">
      {index > 0 && <Button onClick={() => c.reorderTab(panel.id, widget, -1)} label={t('home.editor.earlier')} icon={<ArrowLeft size={16} />} />}
      {index < panel.tabs.length - 1 && <Button onClick={() => c.reorderTab(panel.id, widget, 1)} label={t('home.editor.later')} icon={<ArrowRight size={16} />} />}
      <Button onClick={() => c.detach(widget)}>{t('home.editor.detach', { name: widgetLabel(widget) })}</Button>
      <Button danger onClick={() => c.askRemove([widget])}>{t('home.editor.remove_tab', { name: widgetLabel(widget) })}</Button>
    </div>
    {!!targets.length && <Field label={t('home.editor.transfer')}><select className="field" value="" onChange={(event) => { if (event.target.value) c.transfer(widget, event.target.value) }}>
      <option value="">{t('home.editor.transfer')}</option>
      {targets.map((p) => <option key={p.id} value={p.id}>{panelLabel(p.tabs)}</option>)}
    </select></Field>}
  </div>
}

function GridSettings({ controller: c }: { controller: HomeEditorController }) {
  const current = c.resolved.grid
  const [tracks, setTracks] = useState(current.tracks)
  const [gap, setGap] = useState(current.gap)
  return <Dialog open title={t('home.editor.grid')} onClose={c.close} footer={<><Button onClick={c.close}>{t('common.cancel')}</Button><Button primary onClick={() => { if (c.grid(tracks, gap)) c.close() }}>{t('common.apply')}</Button></>}>
    <div className="home-editor-form">
      {c.options.size !== 'phone' && <Field label={t('home.editor.columns')}><select className="field" value={tracks} onChange={(event) => setTracks(Number(event.target.value))}>{TRACKS[c.options.size].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>}
      <Field label={t('home.editor.spacing')}><select className="field" value={gap} onChange={(event) => setGap(Number(event.target.value) as typeof gap)}>{GAPS.map((n) => <option key={n} value={n}>{t('home.editor.gap', { gap: n })}</option>)}</select></Field>
      <Message controller={c} />
    </div>
  </Dialog>
}
function WidgetSettingsForm({ controller: c, widget }: { controller: HomeEditorController; widget: 'recent' | 'console' }) {
  const settings = c.view.settings
  const [rows, setRows] = useState(settings.recent.rows)
  const [timestamps, setTimestamps] = useState(settings.console.timestamps)
  const [lines, setLines] = useState(settings.console.lines)
  const defaults = builtIn(c.session.active).settings
  const reset = () => {
    if (widget === 'recent') setRows(defaults.recent.rows)
    else { setTimestamps(defaults.console.timestamps); setLines(defaults.console.lines) }
  }
  const atDefault = widget === 'recent' ? rows === defaults.recent.rows : timestamps === defaults.console.timestamps && lines === defaults.console.lines
  return <Dialog open title={t('home.editor.widget_settings', { name: widgetLabel(widget) })} onClose={c.close} footer={<>
    <button type="button" className="btn" disabled={atDefault} onClick={reset}><RotateCcw size={16} />{t('home.editor.reset_settings')}</button>
    <Button primary onClick={() => widget === 'recent' ? c.applySettings(widget, { rows }) : c.applySettings(widget, { timestamps, lines })}>{t('common.done')}</Button>
  </>}>
    <div className="home-editor-form home-widget-settings">{widget === 'recent'
      ? <div>{t('home.editor.rows')}<Segmented label={t('home.editor.rows')} value={String(rows)} options={SETTINGS_OPTIONS.recent.rows.map(n => ({ value: String(n), label: n }))} onChange={v => setRows(Number(v) as WidgetSettings['recent']['rows'])} /></div>
      : <><div>{t('home.editor.lines')}<Segmented label={t('home.editor.lines')} value={String(lines)} options={SETTINGS_OPTIONS.console.lines.map(n => ({ value: String(n), label: n }))} onChange={v => setLines(Number(v) as WidgetSettings['console']['lines'])} /></div>
        <div className="home-editor-checkbox">{t('home.editor.timestamps')}<Toggle label={t('home.editor.timestamps')} checked={timestamps} onChange={setTimestamps} /></div></>}
    </div>
  </Dialog>
}
function EditorSurfaces({ controller: c }: { controller: HomeEditorController }) {
  let content: ReactNode = null
  if (c.surface === 'catalog') {
    const missing = c.catalog.filter((item) => !item.present)
    content = <Dialog open title={t('home.editor.add')} onClose={c.close}><div className="home-editor-catalog">
      {!missing.some((item) => item.available) && <p>{t('home.editor.catalog_empty')}</p>}
      {missing.map((item) => <div key={item.id}><span>{widgetLabel(item.id)}</span>{item.available ? <Button onClick={() => c.add(item.id)} label={t('home.editor.add_named', { name: widgetLabel(item.id) })} icon={<Plus size={16} />}>{t('common.add')}</Button> : <span className="home-editor-muted">{t('home.editor.not_available')}</span>}</div>)}
    </div></Dialog>
  }
  if (c.surface === 'grid') content = <GridSettings controller={c} />
  if (c.surface === 'panels') content = <Dialog open title={t('home.editor.panels')} onClose={c.close}><HomePanelInspector controller={c} /></Dialog>
  if (c.surface === 'settings' && c.settingsWidget) content = <WidgetSettingsForm key={c.settingsWidget} controller={c} widget={c.settingsWidget} />
  if (c.surface === 'remove') content = <Dialog open title={t('home.editor.remove_title')} onClose={c.close} footer={<><Button onClick={c.close}>{t('common.cancel')}</Button><Button danger onClick={c.remove}>{t('common.remove')}</Button></>}><ul className="home-editor-names">{c.removeWidgets.map((widget) => <li key={widget}>{widgetLabel(widget)}</li>)}</ul><p>{t('home.editor.remove_body')}</p></Dialog>
  if (c.surface === 'reset') content = <Dialog open title={t('home.editor.reset_title', { name: viewLabel(c) })} onClose={c.close} footer={<><Button onClick={c.close}>{t('common.cancel')}</Button><Button primary onClick={c.reset}>{t('home.editor.reset')}</Button></>}><p>{t('home.editor.reset_body')}</p></Dialog>
  if (c.surface === 'leave') content = <Dialog open title={t('home.editor.leave_title')} onClose={c.close} footer={<><Button onClick={c.close}>{t('home.editor.keep_editing')}</Button><Button danger onClick={c.discard}>{t('home.editor.discard')}</Button><Button primary onClick={c.save}>{t('common.save')}</Button></>}><p>{t('home.editor.leave_body')}</p><Message controller={c} /></Dialog>
  if (c.surface === 'conflict') content = <Dialog open title={t('home.editor.conflict_title')} onClose={c.close} footer={<><Button onClick={c.close}>{t('home.editor.keep_editing')}</Button><Button onClick={c.reload}>{t('home.editor.reload')}</Button><Button primary onClick={c.overwrite}>{t('home.editor.overwrite')}</Button></>}><p>{t('home.editor.conflict_body')}</p><Message controller={c} /></Dialog>
  return typeof document === 'undefined' ? content : createPortal(<div className="home-editor-surfaces">{content}</div>, document.body)
}

export function HomeTabDetachTarget({ controller: c }: { controller: HomeEditorController }) {
  return c.tabDrag && <div className="home-editor-detach" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); c.dropTabOutside() }}><Move size={18} />{t('home.editor.drop_detach')}</div>
}
