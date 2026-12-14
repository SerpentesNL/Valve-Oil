import { REQUIRED, WIDGET_IDS, type HomeView, type WidgetId } from './types'

export const SETTINGS_OPTIONS = {
  recent: { rows: [5, 10, 20] },
  console: { timestamps: [false, true], lines: [50, 100, 150] },
} as const
export function widgetSettings(widget: WidgetId) {
  return widget === 'recent' ? SETTINGS_OPTIONS.recent : widget === 'console' ? SETTINGS_OPTIONS.console : null
}
export function homeCatalog(view: HomeView, available: Partial<Record<WidgetId, boolean>> = {}) {
  const present = new Set(view.panels.flatMap((panel) => panel.tabs))
  return WIDGET_IDS.map((id) => ({ id, required: REQUIRED.includes(id), present: present.has(id), available: available[id] ?? true }))
}
