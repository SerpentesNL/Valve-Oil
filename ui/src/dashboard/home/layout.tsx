import { useLayoutEffect, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { DashboardPage, type DashboardEditor, type PageDefinition, type Placement } from '..'
import { CameraDeck } from '../../components/home-deck/CameraDeck'
import { MacrosDeck } from '../../components/home-deck/Deck'
import { OutputsDeck } from '../../components/home-deck/OutputsCard'
import { BoxDeck } from '../../components/home-deck/BoxDeck'
import { ExternalSpoolDeck } from '../../components/home-deck/ExternalSpoolDeck'
import { ToolheadCard } from '../../components/home-deck/ToolheadCard'
import { TempsCard } from '../../components/home-deck/TempsCard'
import { RecentFiles } from '../../components/home-deck/RecentFiles'
import { MiniConsole } from '../../components/MiniConsole'
import { SpoolmanCard } from '../../components/spoolman/LazySpoolmanCard'
import { webcamStore, type Webcam } from '../../components/camera/webcams'
import { useBoxPresent } from '../../state/box'
import type { HistoryJob } from '../../state/files'
import { usePrinter, type PrinterState } from '../../state/printer'
import { useJobActive } from '../../state/job'
import { t } from '../../i18n'
import { WIDGET_IDS, ROW_HEIGHT, type Size, type HomeView, type HomeMeasurements, type ResolvedHome, type ViewName, type WidgetId, type WidgetSettings } from './model'
import './layout.css'

const noSubscription = () => () => {}

export type HomeLayoutProps = {
  size: Size
  jobs: HistoryJob[] | null
  revision?: number
  view: HomeView
  resolved: ResolvedHome
  activeView: ViewName
  activeTabs?: Readonly<Record<string, WidgetId>>
  editor?: DashboardEditor
  actions?: ReactNode
  onWidthChange: (width: number) => void
  onMeasure: (measurements: HomeMeasurements) => void
  renderPrint: () => ReactNode
}

/** Moonraker runs its Spoolman component, so the Spoolman card has something to show. */
export const hasSpoolman = (s: PrinterState) => !!s.server?.components.includes('spoolman')

export function HomeLayout({ size, jobs, revision, view, resolved: layout, activeView, activeTabs, editor, actions, onWidthChange, onMeasure, renderPrint }: HomeLayoutProps) {
  const root = useRef<HTMLDivElement>(null)
  const boxPresent = useBoxPresent()
  const jobActive = useJobActive()
  const spoolman = usePrinter(hasSpoolman)
  const cameraPlaced = layout.panels.some((panel) => panel.tabs.includes('camera'))
  const cameras = useSyncExternalStore(cameraPlaced ? webcamStore.subscribe : noSubscription, webcamStore.get, webcamStore.get)
  useLayoutEffect(() => {
    const node = root.current
    if (!node) return
    const measure = () => {
      const next = node.getBoundingClientRect().width
      if (next > 0) onWidthChange(next)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [onWidthChange])
  const automatic = layout.panels.some(panel => panel.heightMode === 'intrinsic')
  const editing = !!editor
  // Until the camera list is known, no camera card: Layers would download and parse the print's file for a camera to replace.
  const camera = cameras != null && (cameras.length > 0 || jobActive)
  useLayoutEffect(() => {
    if (editing || !automatic || !root.current) return
    const frames = [...root.current.querySelectorAll<HTMLElement>('[data-dashboard-id]')]
    const measure = () => {
      const measurements: HomeMeasurements = {}
      // Remove the row stretch for one synchronous read, not the widget's own list limits.
      for (const frame of frames) frame.classList.add('home-fit-measuring')
      for (const frame of frames) {
        const live = frame.querySelector<HTMLElement>('.dashboard-live')!
        const height = Math.ceil(live.getBoundingClientRect().height)
        if (height) measurements[frame.dataset.dashboardId!] = { height, folded: !!live.firstElementChild?.classList.contains('folded') }
      }
      for (const frame of frames) frame.classList.remove('home-fit-measuring')
      onMeasure(measurements)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    const observeContent = () => {
      observer.disconnect()
      for (const frame of frames) {
        for (const child of frame.querySelectorAll('.dashboard-live > *, .dashboard-live > * > *')) observer.observe(child)
      }
    }
    // Lazy cards can mount after their frame. Observe the replacement, not the empty placeholder.
    const content = new MutationObserver((changes) => {
      if (changes.some(change => change.type === 'childList')) observeContent()
      measure()
    })
    observeContent()
    for (const frame of frames) {
      content.observe(frame, { attributes: true, attributeFilter: ['aria-expanded'], subtree: true })
      content.observe(frame.querySelector('.dashboard-live')!, { childList: true })
    }
    return () => { observer.disconnect(); content.disconnect() }
  }, [automatic, editing, size, activeView, camera, spoolman, boxPresent, jobActive, onMeasure])
  const definition = homeDefinition(layout, activeView, view.settings, {
    boxPresent, spoolman, camera,
    cameras, jobs, activeTabs, editor, actions, renderPrint,
  })
  return <div ref={root} className="home-layout" style={{ '--dashboard-row': `${ROW_HEIGHT}px` } as CSSProperties} data-view={activeView} data-tracks={layout.grid.tracks} data-revision={revision}>
    <DashboardPage definition={definition} size={size} />
  </div>
}

type HomeCards = {
  boxPresent: boolean
  spoolman: boolean
  camera: boolean
  cameras: Webcam[] | null
  jobs: HistoryJob[] | null
  activeTabs?: Readonly<Record<string, WidgetId>>
  editor?: DashboardEditor
  actions?: ReactNode
  renderPrint: () => ReactNode
}

export function homeDefinition(resolved: ResolvedHome, view: ViewName, settings: WidgetSettings, cards: HomeCards): PageDefinition<'home'> {
  const blocks: PageDefinition<'home'>['blocks'] = [
    ...WIDGET_IDS.map((id) => ({ id, kind: 'widget' as const, widget: id })),
    ...resolved.panels.filter((panel) => panel.tabs.length > 1).map((panel) => ({
      id: panel.id, kind: 'group' as const, widgets: panel.tabs, active: cards.activeTabs?.[panel.id] && panel.tabs.includes(cards.activeTabs[panel.id]) ? cards.activeTabs[panel.id] : panel.tabs[0],
    })),
  ]
  const placements: Placement[] = resolved.panels.map(({ id, rect }) => ({ id, ...rect, sizing: 'cells' }))
  const grid = { mode: 'cells' as const, columns: resolved.grid.tracks, gap: resolved.grid.gap, placements }
  return {
    route: 'home', allowedKinds: WIDGET_IDS, blocks,
    registry: {
      print: { kind: 'widget', render: cards.renderPrint, label: t('home.editor.widgets.print') },
      filament: { kind: 'widget', render: () => cards.boxPresent ? <BoxDeck /> : <ExternalSpoolDeck />, label: t('home.editor.widgets.filament') },
      camera: { kind: 'widget', available: cards.camera, render: () => <CameraDeck cameras={cards.cameras} />, label: t('home.editor.widgets.camera') },
      spoolman: { kind: 'widget', available: cards.spoolman, render: ({ grouped }) => <SpoolmanCard grouped={grouped} />, label: t('home.editor.widgets.spoolman') },
      outputs: { kind: 'widget', render: ({ grouped }) => <OutputsDeck grouped={grouped} />, label: t('home.editor.widgets.outputs') },
      toolhead: { kind: 'widget', render: ({ grouped }) => <ToolheadCard grouped={grouped} />, label: t('home.editor.widgets.toolhead') },
      temperatures: { kind: 'widget', render: ({ grouped }) => <TempsCard grouped={grouped} />, label: t('home.editor.widgets.temperatures') },
      recent: { kind: 'widget', render: ({ grouped }) => <RecentFiles jobs={cards.jobs} limit={settings.recent.rows} hideTitle={grouped} />,
        label: t('home.recent.title') },
      macros: { kind: 'widget', render: ({ grouped }) => <MacrosDeck hideTitle={grouped} />, label: t('control.screen.tab_macros') },
      console: { kind: 'widget', render: ({ grouped }) => <MiniConsole limit={settings.console.lines} timestamps={settings.console.timestamps} hideTitle={grouped} />,
        label: t('app.mini_console.title') },
    },
    template: { id: view, sizes: { desktop: grid, tablet: grid, phone: grid } },
    ...(cards.editor ? { editor: cards.editor } : {}),
    ...(!cards.editor && cards.actions ? { actions: cards.actions } : {}),
  }
}
