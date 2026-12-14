import { REQUIRED, type HomeView, type ResolvedPanel } from '../model'

export function selectPanel(current: string[], id: string, order: string[], anchor: string | null, range: boolean): string[] {
  if (!order.includes(id)) return current
  if (range && anchor && order.includes(anchor)) {
    const a = order.indexOf(anchor), b = order.indexOf(id)
    return order.slice(Math.min(a, b), Math.max(a, b) + 1)
  }
  return current.includes(id) ? current.filter((value) => value !== id) : order.filter((value) => value === id || current.includes(value))
}

export function selectionActions(view: HomeView, ids: string[]) {
  const panels = ids.map((id) => view.panels.find((panel) => panel.id === id))
  const complete = ids.length > 0 && panels.every((panel) => !!panel)
  const optional = complete && panels.every((panel) => panel!.tabs.every((tab) => !REQUIRED.includes(tab)))
  return { remove: optional, merge: optional && ids.length > 1, split: complete && panels.every((panel) => panel!.tabs.length > 1), resize: complete && ids.length === 1 }
}

// A phone move is an ordered-block reorder, not a one-row nudge inside the next tall card.
export function phoneOffset(panels: ResolvedPanel[], ids: string[], direction: -1 | 1): number {
  const selected = panels.filter((panel) => ids.includes(panel.id))
  if (!selected.length) return 0
  const first = Math.min(...selected.map((panel) => panel.rect.y))
  const firstIndex = panels.findIndex((panel) => ids.includes(panel.id))
  if (direction === -1) {
    const previous = panels.slice(0, firstIndex).filter((panel) => !ids.includes(panel.id)).at(-1)
    return previous ? previous.rect.y - first : 0
  }
  const next = panels.slice(firstIndex + 1).find((panel) => !ids.includes(panel.id))
  return next ? next.rect.y + next.rect.height - first : 0
}
