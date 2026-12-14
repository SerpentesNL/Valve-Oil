import type { Block, DashboardSize, PageDefinition, Placement, ResolvedBlock, ResolvedLayout } from './model'

export class DashboardDefinitionError extends Error {
  constructor(readonly code: 'unknown-id' | 'duplicate-id' | 'invalid-group' | 'outside-allowlist' | 'invalid-placement', readonly id: string) {
    super(`Invalid dashboard ${code}: ${id}`)
  }
}

const invalid = (code: DashboardDefinitionError['code'], id: string): never => { throw new DashboardDefinitionError(code, id) }

const positive = (n: number) => Number.isSafeInteger(n) && n > 0
const nonnegative = (n: number) => Number.isSafeInteger(n) && n >= 0
const readingOrder = (a: Placement, b: Placement) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id)

export function resolveLayout(definition: PageDefinition, size: DashboardSize): ResolvedLayout {
  const { blocks, allowedKinds, registry } = definition
  const ids = new Map<string, Block>()
  const allowed = new Set(allowedKinds)
  for (const block of blocks) {
    if (!block.id || ids.has(block.id)) invalid('duplicate-id', block.id)
    ids.set(block.id, block)
    if (block.kind !== 'group') {
      if (!allowed.has(block.widget)) invalid('outside-allowlist', block.id)
      if (!registry[block.widget] || registry[block.widget].kind !== block.kind) invalid('unknown-id', block.widget)
    }
  }

  const members = new Set<string>()
  for (const block of blocks) {
    if (block.kind !== 'group') continue
    if (!block.widgets.length || !block.widgets.includes(block.active)) invalid('invalid-group', block.id)
    for (const id of block.widgets) {
      if (members.has(id) || ids.get(id)?.kind !== 'widget') invalid('invalid-group', block.id)
      members.add(id)
    }
  }

  const grid = definition.template.sizes[size]
  if (!grid || !positive(grid.columns) || grid.columns > 12 || !nonnegative(grid.gap) || grid.gap > 32 || !Array.isArray(grid.placements) || (grid.mode !== 'flow' && grid.mode !== 'cells')) {
    invalid('invalid-placement', size)
  }
  const placed = new Set<string>()
  const groupedHere = new Set(grid.placements.flatMap(({ id }) => {
    const block = ids.get(id)
    return block?.kind === 'group' ? block.widgets : []
  }))
  const occupied = new Set<string>()
  const resolved: ResolvedBlock[] = []
  for (const placement of grid.placements) {
    const block = ids.get(placement.id)
    if (!block) return invalid('unknown-id', placement.id)
    if (placed.has(placement.id) || groupedHere.has(placement.id)) invalid('duplicate-id', placement.id)
    placed.add(placement.id)
    const cell = grid.mode === 'cells'
    const rows = placement.height
    if (!nonnegative(placement.x) || !nonnegative(placement.y) || !positive(placement.width) || placement.x + placement.width > grid.columns ||
      (cell ? placement.sizing !== 'cells' || rows === undefined || !positive(rows) || rows > 40 : (placement.sizing !== 'intrinsic' && placement.sizing !== 'fill') || rows !== undefined) ||
      (placement.minWidth !== undefined && (!positive(placement.minWidth) || placement.minWidth > 2000)) ||
      (placement.maxWidth !== undefined && (!positive(placement.maxWidth) || placement.maxWidth > 2000)) ||
      (placement.minWidth !== undefined && placement.maxWidth !== undefined && placement.minWidth > placement.maxWidth)) {
      invalid('invalid-placement', placement.id)
    }
    if (cell) {
      for (let y = placement.y; y < placement.y + rows!; y++) {
        for (let x = placement.x; x < placement.x + placement.width; x++) {
          const slot = `${x},${y}`
          if (occupied.has(slot)) invalid('invalid-placement', placement.id)
          occupied.add(slot)
        }
      }
    }
    const widgetIds = block.kind === 'group' ? block.widgets : [block.id]
    const visible = widgetIds.some((id) => {
      const member = ids.get(id)
      return member?.kind !== 'group' && member !== undefined && registry[member.widget].available !== false
    })
    if (visible) resolved.push({ ...placement, block })
  }
  return { mode: grid.mode, columns: grid.columns, gap: grid.gap, size, blocks: resolved.sort(readingOrder) }
}

export type FlowPosition = { id: string; top: number; height: number }

// Each track has its own vertical cursor; a camera spanning two tracks advances both.
export function positionFlow<T extends { columns: number; gap: number; blocks: readonly Pick<Placement, 'id' | 'x' | 'width'>[] }>(layout: T, heights: Readonly<Record<string, number>>, fallback = 240): { positions: FlowPosition[]; height: number } {
  const ends = Array(layout.columns).fill(0) as number[]
  const positions = layout.blocks.map((placement) => {
    const top = Math.max(...ends.slice(placement.x, placement.x + placement.width))
    const measured = heights[placement.id]
    const height = Math.max(1, Math.ceil(Number.isFinite(measured) && measured > 0 ? measured : fallback))
    for (let x = placement.x; x < placement.x + placement.width; x++) ends[x] = top + height + layout.gap
    return { id: placement.id, top, height }
  })
  return { positions, height: Math.max(0, ...ends) - (positions.length ? layout.gap : 0) }
}
