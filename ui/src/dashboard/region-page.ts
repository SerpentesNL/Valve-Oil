// The pages other than Home lay out only regions of their own. Each region is allowed, a block, and rendered by its
// entry, with one grid for desktops and tablets and `phone`, when it differs, for phones.
import type { ReactNode } from 'react'
import type { Route } from '../lib/router'
import type { GridDefinition, PageDefinition } from './model'

type Region = (() => ReactNode) | { render: () => ReactNode; available?: boolean }

/** `layout` is the template's id, when it isn't the route. */
export function regionPage({ regions, grid, phone = grid, layout, ...page }: { route: Exclude<Route, 'home'>; title?: ReactNode; actions?: ReactNode; regions: Record<string, Region>; grid: GridDefinition; phone?: GridDefinition; layout?: string }): PageDefinition {
  const ids = Object.keys(regions)
  const registry = Object.fromEntries(ids.map((id) => [id, { kind: 'region' as const, ...(typeof regions[id] === 'function' ? { render: regions[id] } : regions[id]) }]))
  return { ...page, allowedKinds: ids, blocks: ids.map((id) => ({ id, kind: 'region', widget: id })), registry, template: { id: layout ?? page.route, sizes: { desktop: grid, tablet: grid, phone } } }
}

/** One column of regions, one under another, each as tall as it needs. */
export const stack = (ids: string[]): GridDefinition => ({ mode: 'flow', columns: 1, gap: 14, placements: ids.map((id, y) => ({ id, x: 0, y, width: 1, sizing: 'intrinsic' })) })
