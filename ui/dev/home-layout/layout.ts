// Dev-only placement study. These are not persisted layouts or a production resolver.
import { GRID_GAP as gap } from '../../src/dashboard/home/model/types'
import type { Widget } from './fixtures'
export type View = 'normal' | 'compact'
export type Size = 'phone' | 'tablet' | 'desktop'
export type Panel = { id: string; widgets: Widget[] }
export const phoneOrder: Record<View, string[]> = {
  normal: ['camera', 'filament', 'spoolman', 'outputs', 'toolhead', 'temperatures', 'print', 'recent', 'macros', 'console'],
  compact: ['print', 'temperatures', 'camera', 'filament', 'toolhead', 'outputs', 'spoolman', 'recent', 'tools'],
}
export function initialPanels(view: View): Panel[] {
  return phoneOrder[view].map(id => ({ id, widgets: id === 'tools' ? ['macros', 'console'] : [id as Widget] }))
}
export const minimums: Record<Widget, { width: number; height: number }> = {
  camera: { width: 272, height: 209 }, filament: { width: 272, height: 683 },
  spoolman: { width: 272, height: 184 }, outputs: { width: 272, height: 562 },
  toolhead: { width: 272, height: 299 }, temperatures: { width: 272, height: 663 },
  print: { width: 272, height: 573 }, recent: { width: 272, height: 414 },
  macros: { width: 272, height: 294 }, console: { width: 272, height: 399 },
}
// Content dimensions are observed on the single visible fixture tree. Only placement changes.
export function positions(view: View, size: Size, panels: Panel[], heights: Record<string, number>, reordered: boolean, consoleFolded = false) {
  const columns = size === 'desktop' ? 4 : size === 'tablet' ? 2 : 1
  const lanes = Array<number>(columns).fill(1)
  const result: Record<string, { column: string; row: string; minHeight?: number }> = {}
  const lookup = new Map(panels.map(panel => [panel.id, panel]))
  const place = (id: string, lane: number, span = 1) => {
    if (!lookup.has(id)) return
    const top = Math.max(...lanes.slice(lane, lane + span))
    const height = Math.ceil(heights[id] ?? 100)
    result[id] = { column: `${lane + 1} / span ${span}`, row: `${top} / span ${height}` }
    for (let i = lane; i < lane + span; i++) lanes[i] = top + height + gap
  }
  if (columns === 1 || reordered) {
    panels.forEach((panel, i) => place(panel.id, i % columns))
    return result
  }
  if (view === 'normal') {
    place('camera', 0, 2)
    if (columns === 2) {
      ;['filament', 'spoolman', 'toolhead', 'print', 'macros'].forEach(id => place(id, 0))
      ;['outputs', 'temperatures', 'recent', 'console'].forEach(id => place(id, 1))
    } else {
      ;['filament', 'spoolman'].forEach(id => place(id, 0))
      place('outputs', 1)
      ;['toolhead', 'temperatures'].forEach(id => place(id, 2))
      ;['print', 'recent', 'macros', 'console'].forEach(id => place(id, 3))
      const bottom = Math.max(...lanes)
      ;['spoolman', 'outputs', 'temperatures', 'console'].forEach(id => {
        if (id === 'console' && consoleFolded) return
        if (!result[id]) return
        const top = Number(result[id].row.split(' / ')[0])
        result[id].minHeight = bottom - gap - top
        result[id].row = `${top} / span ${bottom - gap - top}`
      })
    }
  } else if (columns === 2) {
    place('print', 0); place('temperatures', 1)
    place('camera', 0, 2)
    ;['filament', 'outputs', 'recent'].forEach(id => place(id, 0))
    ;['toolhead', 'spoolman', 'tools'].forEach(id => place(id, 1))
  } else {
    ;['print', 'filament', 'recent'].forEach(id => place(id, 0))
    ;['temperatures', 'toolhead', 'tools'].forEach(id => place(id, 1))
    place('camera', 2, 2); place('outputs', 2); place('spoolman', 3)
  }
  panels.filter(panel => !result[panel.id]).forEach(panel => {
    const lane = lanes.indexOf(Math.min(...lanes)); place(panel.id, lane)
  })
  return result
}
