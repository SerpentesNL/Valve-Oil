import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useMedia, useWide } from '../lib/browser'
import { PageHeader } from '../components/ui'
import type { Block, DashboardEditor, DashboardSize, PageDefinition, ResolvedBlock, ResolvedLayout, WidgetRegistry } from './model'
import { positionFlow, resolveLayout } from './resolve'
import './grid.css'

/** The tab that an arrow key, Home, or End moves to from tab `index` of `count`, or null for any other key. */
export const tabKeyTarget = (key: string, index: number, count: number) =>
  key === 'Home' ? 0 : key === 'End' ? count - 1 : key === 'ArrowRight' ? (index + 1) % count : key === 'ArrowLeft' ? (index + count - 1) % count : null

export function useDashboardSize(): DashboardSize {
  const desktop = useMedia('(min-width: 100rem)')
  const tablet = useWide()
  return desktop ? 'desktop' : tablet ? 'tablet' : 'phone'
}

export function DashboardPage({ definition, size }: { definition: PageDefinition; size?: DashboardSize }) {
  const viewportSize = useDashboardSize()
  const layout = resolveLayout(definition, size ?? viewportSize)
  return (
    <div className="dashboard-page" data-route={definition.route} style={definition.maxWidth ? { maxWidth: definition.maxWidth } : undefined}>
      {(definition.title != null || definition.actions != null) && <PageHeader title={definition.title}>{definition.actions}</PageHeader>}
      {definition.editor?.toolbar}
      <DashboardGrid layout={layout} blocks={definition.blocks} registry={definition.registry} editor={definition.editor} />
    </div>
  )
}

export function DashboardGrid({ layout, blocks, registry, editor }: { layout: ResolvedLayout; blocks: readonly Block[]; registry: WidgetRegistry; editor?: DashboardEditor }) {
  const root = useRef<HTMLDivElement>(null)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const [fillHeight, setFillHeight] = useState(360)
  const blockIds = layout.blocks.map((placement) => placement.id).join('\u0000')
  const scrollSnapshot = useRef<{ element: HTMLElement; top: number; left: number }[]>([])
  const committedOrder = useRef(blockIds)
  // React preserves a keyed component when reordering, but moving its DOM node resets nested scroll positions.
  if (committedOrder.current !== blockIds && root.current) {
    scrollSnapshot.current = [...root.current.querySelectorAll<HTMLElement>('*')]
      .filter((element) => element.scrollTop || element.scrollLeft)
      .map((element) => ({ element, top: element.scrollTop, left: element.scrollLeft }))
  }
  useLayoutEffect(() => {
    committedOrder.current = blockIds
    for (const { element, top, left } of scrollSnapshot.current) {
      if (root.current?.contains(element)) { element.scrollTop = top; element.scrollLeft = left }
    }
    scrollSnapshot.current = []
  }, [blockIds])
  useLayoutEffect(() => {
    if (layout.mode !== 'flow' || !root.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      setHeights((previous) => {
        let next = previous
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.dashboardId
          if (!id) continue
          const height = Math.ceil(entry.target.getBoundingClientRect().height)
          if (height > 0 && previous[id] !== height) next = { ...next, [id]: height }
        }
        return next
      })
    })
    root.current.querySelectorAll<HTMLElement>('[data-dashboard-id]').forEach((element) => observer.observe(element))
    return () => observer.disconnect()
  }, [blockIds, layout.mode])
  const hasFill = layout.blocks.some((block) => block.sizing === 'fill')
  useLayoutEffect(() => {
    if (!hasFill || !root.current) return
    const grid = root.current
    let scroller: HTMLElement | null = grid.parentElement
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement
    if (!scroller) return
    const scroll = scroller
    const measure = () => {
      const top = grid.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop
      setFillHeight(Math.max(360, Math.ceil(scroll.clientHeight - top - 18)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroll)
    window.addEventListener('resize', measure)
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [blockIds, layout.size, hasFill])

  const measured = { ...heights }
  for (const [index, block] of layout.blocks.entries()) {
    if (block.sizing !== 'fill') continue
    const preceding = positionFlow({ ...layout, blocks: layout.blocks.slice(0, index) }, measured)
    const ends = preceding.positions.filter((position) => {
      const placed = layout.blocks.find((candidate) => candidate.id === position.id)!
      return placed.x < block.x + block.width && block.x < placed.x + placed.width
    })
    const top = ends.length ? Math.max(...ends.map((position) => position.top + position.height + layout.gap)) : 0
    const following = layout.blocks.slice(index + 1).filter((candidate) =>
      candidate.sizing !== 'fill' && candidate.x < block.x + block.width && block.x < candidate.x + candidate.width)
    const trailing = following.reduce((sum, candidate) => sum + (heights[candidate.id] ?? 0) + layout.gap, 0)
    measured[block.id] = Math.max(240, fillHeight - top - trailing)
  }
  const flow = positionFlow(layout, measured)
  const flowPositions = new Map(flow.positions.map(({ id, top, height }) => [id, { top, height }] as const))
  const byId = useMemo(() => new Map(blocks.map((block) => [block.id, block])), [blocks])
  return (
    <div ref={root} className="dashboard-grid" data-mode={layout.mode} data-size={layout.size} style={{ '--dashboard-gap': `${layout.gap}px`, '--dashboard-fill': `${fillHeight}px`, gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`, ...(layout.mode === 'flow' ? { height: flow.height } : {}) } as CSSProperties}>
      {editor?.guides}
      {(editor?.panelOrder ? [...layout.blocks].sort((a, b) => editor.panelOrder!.indexOf(a.id) - editor.panelOrder!.indexOf(b.id)) : layout.blocks).map((placement) => {
        const pos = flowPositions.get(placement.id)
        const style: CSSProperties = {
          gridColumn: `${placement.x + 1} / span ${placement.width}`,
          gridRow: layout.mode === 'cells' ? `${placement.y + 1} / span ${placement.height}` : `${(pos?.top ?? 0) + 1} / span ${pos?.height ?? 240}`,
          minWidth: placement.minWidth ? `min(100%, ${placement.minWidth}px)` : undefined,
          maxWidth: placement.maxWidth ? `min(100%, ${placement.maxWidth}px)` : undefined,
          ...(placement.sizing === 'fill' ? { height: measured[placement.id] } : {}),
        }
        return <DashboardPanel key={placement.id} placement={placement} byId={byId} registry={registry} editor={editor} style={style} />
      })}
    </div>
  )
}

function DashboardPanel({ placement, byId, registry, editor, style }: {
  placement: ResolvedBlock
  byId: ReadonlyMap<string, Block>
  registry: WidgetRegistry
  editor?: DashboardEditor
  style: CSSProperties
}) {
  const ref = useRef<HTMLDivElement>(null)
  const panelRef = editor?.panelRef
  useLayoutEffect(() => {
    panelRef?.(placement.id, ref.current)
    return () => panelRef?.(placement.id, null)
  }, [placement.id, panelRef])
  return (
    <div ref={ref} data-dashboard-id={placement.id} data-sizing={placement.sizing} data-sticky={placement.sticky || undefined} className="dashboard-block" style={{ ...style, ...editor?.panelStyle?.(placement.id) }}>
      <div className="dashboard-live" inert={editor ? true : undefined}>
        {placement.block.kind === 'group'
          ? <DashboardGroup block={placement.block} byId={byId} registry={registry} controlled={!!editor} />
          : registry[placement.block.widget].render({ grouped: false })}
      </div>
      {editor?.decoratePanel?.(placement)}
    </div>
  )
}

function DashboardGroup({ block, byId, registry, controlled }: { block: Extract<Block, { kind: 'group' }>; byId: ReadonlyMap<string, Block>; registry: WidgetRegistry; controlled: boolean }) {
  const tabId = useId()
  const [selected, setSelected] = useState(block.active)
  const available = block.widgets.filter((id) => {
    const member = byId.get(id)
    return member?.kind === 'widget' && registry[member.widget].available !== false
  })
  const choice = controlled ? block.active : selected
  const active = available.includes(choice) ? choice : available.includes(block.active) ? block.active : available[0]
  if (!active) return null
  const current = byId.get(active)
  if (!current || current.kind === 'group') return null
  return (
    <section className="dashboard-group card">
      <div role="tablist" className="seg dashboard-group-tabs">
        {available.map((id) => {
          const item = byId.get(id)
          if (!item || item.kind === 'group') return null
          return <button key={id} id={`${tabId}-${id}`} type="button" role="tab" aria-controls={`${tabId}-panel`} aria-selected={id === active} tabIndex={id === active ? 0 : -1} onClick={() => { if (!controlled) setSelected(id) }} onKeyDown={(event) => {
            const next = tabKeyTarget(event.key, available.indexOf(active), available.length)
            if (next == null) return
            event.preventDefault()
            if (!controlled) setSelected(available[next])
            event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
          }}>{registry[item.widget].label ?? id}</button>
        })}
      </div>
      <div id={`${tabId}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${active}`} className="dashboard-group-body" key={active}>{registry[current.widget].render({ grouped: true })}</div>
    </section>
  )
}
