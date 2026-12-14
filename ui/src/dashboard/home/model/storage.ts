import { readLocal, saveLocal } from '../../../lib/browser'
import { overlaps, scaleLayout, validRect } from './geometry'
import { builtIn } from './templates'
import { HOME_GRID, ROW_PITCH, REQUIRED, type Size, SIZES, WIDGET_IDS, type HomeRecord, type HomeView, type Panel, type Rect, type ViewName, type WidgetId } from './types'

export const HOME_KEY = 'vo-home-layout-v1'
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const keys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).every((key) => allowed.includes(key))
const widget = (id: unknown): id is WidgetId => typeof id === 'string' && WIDGET_IDS.includes(id as WidgetId)
const viewName = (name: unknown): name is ViewName => name === 'normal' || name === 'compact'
const integer = (n: unknown) => Number.isSafeInteger(n)
const rect = (value: unknown): value is Rect => object(value) && keys(value, ['x', 'y', 'width', 'height', 'autoHeight']) &&
  (value.autoHeight === undefined || typeof value.autoHeight === 'boolean') &&
  integer(value.x) && integer(value.y) && integer(value.width) && integer(value.height)
export const validPanelId = (id: unknown) => typeof id === 'string' && id.length > 0 && id.length <= 80 &&
  !['__proto__', 'constructor', 'prototype'].includes(id) && /^[a-zA-Z0-9_-]+$/.test(id)

// Only the v1 reader accepts the former track counts and 32px rows. Convert the
// parsed copy, never the stored record. Validate the result again before use.
function restoreGrid(entry: Record<string, unknown>, size: Size, panels: Panel[]) {
  if (!object(entry.grid) || !object(entry.rects)) return false
  const { tracks, gap } = entry.grid
  const grid = HOME_GRID[size]
  if (tracks === grid.tracks && gap === grid.gap) return true
  if (tracks !== grid.tracks && !(size === 'desktop' && tracks === 8) && !(size === 'tablet' && tracks === 4)) return false
  if (gap !== 8 && gap !== 14 && gap !== grid.gap) return false
  const ratio = gap === grid.gap ? 1 : (32 + gap) / ROW_PITCH
  const original: Rect[] = []
  const rects: Record<string, Rect> = {}
  for (const panel of panels) {
    const r = entry.rects[panel.id]
    if (!rect(r) || !validRect(r, panel, { ...grid, tracks }, Infinity) || original.some((other) => overlaps(r, other))) return false
    original.push(r)
    rects[panel.id] = { ...r, y: Math.round(r.y * ratio), height: Math.round(r.height * ratio) }
  }
  const converted = scaleLayout(panels, { grid: { ...grid, tracks }, rects }, grid, Infinity)
  if (!converted) return false
  entry.grid = converted.grid
  entry.rects = converted.rects
  return true
}

export function validView(value: unknown): value is HomeView { return checkView(value, false) }

function checkView(value: unknown, restore: boolean): value is HomeView {
  if (!object(value) || !keys(value, ['panels', 'settings', 'sizes']) || !Array.isArray(value.panels) ||
    value.panels.length < 2 || value.panels.length > WIDGET_IDS.length || !object(value.settings) || !object(value.sizes)) return false
  const ids = new Set<string>()
  const widgets = new Set<string>()
  const panels: Panel[] = []
  for (const entry of value.panels) {
    if (!object(entry) || !keys(entry, ['id', 'tabs']) || !validPanelId(entry.id) || ids.has(entry.id as string) ||
      !Array.isArray(entry.tabs) || entry.tabs.length < 1 || entry.tabs.length > WIDGET_IDS.length || !entry.tabs.every(widget)) return false
    const tabs = entry.tabs as WidgetId[]
    if (tabs.length === 1 && entry.id !== tabs[0]) return false
    if (tabs.length > 1 && WIDGET_IDS.includes(entry.id as WidgetId)) return false
    if (tabs.length > 1 && tabs.some((tab) => REQUIRED.includes(tab))) return false
    for (const tab of tabs) {
      if (widgets.has(tab)) return false
      widgets.add(tab)
    }
    ids.add(entry.id as string)
    panels.push({ id: entry.id as string, tabs })
  }
  if (REQUIRED.some((id) => !widgets.has(id))) return false
  const settings = value.settings
  if (!keys(settings, ['recent', 'console']) || !object(settings.recent) || !object(settings.console) ||
    !keys(settings.recent, ['rows']) || ![5, 10, 20].includes(settings.recent.rows as number) ||
    !keys(settings.console, ['timestamps', 'lines']) || typeof settings.console.timestamps !== 'boolean' ||
    ![50, 100, 150].includes(settings.console.lines as number)) return false
  if (!keys(value.sizes, SIZES)) return false
  for (const size of SIZES) {
    const entry = value.sizes[size]
    if (entry === undefined) continue
    if (!object(entry) || !keys(entry, ['grid', 'rects']) || !object(entry.grid) || !object(entry.rects) ||
      !keys(entry.grid, ['tracks', 'gap']) || Object.keys(entry.rects).length !== panels.length || !keys(entry.rects, [...ids])) return false
    if (restore && !restoreGrid(entry, size, panels)) return false
    const grid = HOME_GRID[size]
    if (entry.grid.tracks !== grid.tracks || entry.grid.gap !== grid.gap) return false
    const used: Rect[] = []
    for (const panel of panels) {
      const position = entry.rects[panel.id]
      if (!rect(position) || !validRect(position, panel, grid, Infinity) || used.some((r) => overlaps(position, r))) return false
      used.push(position)
    }
  }
  return true
}

export function emptyRecord(): HomeRecord { return { version: 1, active: 'normal', views: { normal: null, compact: null } } }
export type LoadedHome = { record: HomeRecord; raw: string | null; invalid: ViewName[]; unreadable: boolean }
export function loadHome(): LoadedHome {
  const raw = readLocal(HOME_KEY)
  const record = emptyRecord()
  if (raw === null) return { raw, record, invalid: [], unreadable: false }
  try {
    if (raw.length > 100_000) return { raw, record, invalid: ['normal', 'compact'], unreadable: true }
    const parsed: unknown = JSON.parse(raw)
    if (!object(parsed) || parsed.version !== 1 || !object(parsed.views) ||
      !keys(parsed, ['version', 'active', 'views']) || !keys(parsed.views, ['normal', 'compact'])) return { raw, record, invalid: ['normal', 'compact'], unreadable: true }
    const invalid: ViewName[] = []
    for (const name of ['normal', 'compact'] as const) {
      if (parsed.views[name] === null) continue
      if (!checkView(parsed.views[name], true)) invalid.push(name)
      else record.views[name] = parsed.views[name]
    }
    record.active = viewName(parsed.active) ? parsed.active : 'normal'
    return { raw, record, invalid, unreadable: !viewName(parsed.active) }
  } catch {
    return { raw, record, invalid: ['normal', 'compact'], unreadable: true }
  }
}
export function selectedView(record: HomeRecord, name = record.active): HomeView { return record.views[name] ?? builtIn(name) }
export type SaveResult = { status: 'saved'; raw: string } | { status: 'conflict' | 'invalid' | 'refused' }
export function saveHome(record: HomeRecord, expectedRaw: string | null): SaveResult {
  if (!object(record) || !keys(record, ['version', 'active', 'views']) || record.version !== 1 ||
    !viewName(record.active) || !object(record.views) || !keys(record.views, ['normal', 'compact']) ||
    !(['normal', 'compact'] as const).every((name) => record.views[name] === null || validView(record.views[name]))) return { status: 'invalid' }
  if (readLocal(HOME_KEY) !== expectedRaw) return { status: 'conflict' }
  const raw = JSON.stringify(record)
  if (!saveLocal(HOME_KEY, raw) || readLocal(HOME_KEY) !== raw) return { status: 'refused' }
  return { status: 'saved', raw }
}
