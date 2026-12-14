import type { ComponentType, CSSProperties, ReactNode } from 'react'
import type { Route } from '../lib/router'

export type DashboardSize = 'desktop' | 'tablet' | 'phone'
export type Rectangle = { x: number; y: number; width: number; height: number }

export type Block =
  | { id: string; kind: 'widget' | 'region'; widget: string }
  | { id: string; kind: 'group'; widgets: readonly string[]; active: string }

export type Placement = Pick<Rectangle, 'x' | 'y' | 'width'> & {
  id: string
  sizing: 'intrinsic' | 'fill' | 'cells'
  height?: number
  minWidth?: number
  maxWidth?: number
  sticky?: boolean
  stretch?: boolean
}

export type GridDefinition = {
  mode: 'flow' | 'cells'
  columns: number
  gap: number
  placements: readonly Placement[]
}

export type LayoutTemplate = {
  id: string
  sizes: Record<DashboardSize, GridDefinition>
}

export type WidgetRegistry = Record<string, {
  kind: 'widget' | 'region'
  render: (context: { grouped: boolean }) => ReactNode
  label?: string
  available?: boolean
}>

export type ResolvedBlock = Placement & { block: Block }
export type ResolvedLayout = Omit<GridDefinition, 'placements'> & {
  size: DashboardSize
  blocks: readonly ResolvedBlock[]
}

export type DashboardEditor = {
  toolbar: ReactNode
  guides?: ReactNode
  decoratePanel?: (block: ResolvedBlock) => ReactNode
  panelRef?: (id: string, element: HTMLDivElement | null) => void
  panelStyle?: (id: string) => CSSProperties | undefined
  panelOrder?: readonly string[]
}

type PageBase<R extends Route> = {
  route: R
  title?: ReactNode
  actions?: ReactNode
  maxWidth?: number
  allowedKinds: readonly string[]
  blocks: readonly Block[]
  registry: WidgetRegistry
  template: LayoutTemplate
}

export type PageDefinition<R extends Route = Route> = R extends 'home'
  ? PageBase<R> & { editor?: DashboardEditor }
  : PageBase<R> & { editor?: never }

// The route host supplies lazy screen bindings; this type makes a missing route a build error.
export type DashboardRoutes = Record<Route, ComponentType>
