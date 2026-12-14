export const WIDGET_IDS = ['print', 'temperatures', 'camera', 'filament', 'toolhead', 'outputs', 'spoolman', 'recent', 'macros', 'console'] as const
export type WidgetId = typeof WIDGET_IDS[number]
export type ViewName = 'normal' | 'compact'
export type Size = 'desktop' | 'tablet' | 'phone'
export type Rect = { x: number; y: number; width: number; height: number; autoHeight?: boolean }
export type Panel = { id: string; tabs: WidgetId[] }
export type WidgetSettings = { recent: { rows: 5 | 10 | 20 }; console: { timestamps: boolean; lines: 50 | 100 | 150 } }
export const GRID_GAP = 16
export const ROW_HEIGHT = 64
export const ROW_PITCH = ROW_HEIGHT + GRID_GAP
export type Grid = { tracks: number; gap: typeof GRID_GAP }
export const HOME_GRID: Record<Size, Grid> = {
  desktop: { tracks: 12, gap: GRID_GAP }, tablet: { tracks: 6, gap: GRID_GAP }, phone: { tracks: 1, gap: GRID_GAP },
}
export function homeSize(width: number): Size {
  return width >= 1100 ? 'desktop' : width >= 600 ? 'tablet' : 'phone'
}
export type SizeLayout = { grid: Grid; rects: Record<string, Rect> }
export type HomeView = {
  panels: Panel[]
  settings: WidgetSettings
  // Missing sizes use their template or inherit from an edited wider size.
  sizes: Partial<Record<Size, SizeLayout>>
}
export type HomeRecord = { version: 1; active: ViewName; views: Record<ViewName, HomeView | null> }
export type HomeMeasurements = Record<string, { height: number; folded: boolean }>
export type ResolvedPanel = Panel & { rect: Rect; heightMode: 'intrinsic' | 'cells' }
export type ResolvedHome = { grid: Grid; panels: ResolvedPanel[] }
export type EditResult = { ok: true; view: HomeView } | { ok: false; reason: 'protected' | 'missing' | 'invalid' | 'no-space' | 'unavailable' }
export const SIZES: Size[] = ['desktop', 'tablet', 'phone']
export const REQUIRED: WidgetId[] = ['print', 'filament']
export const MAX_ROWS = 400
export const MAX_PANEL_HEIGHT = 40
