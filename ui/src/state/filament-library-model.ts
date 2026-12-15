// Valve Oil's filament library, from the filament service (vo-services filaments) that the printer's nginx serves at
// /vo-filaments/api and authorizes through Moonraker, as it does the add-ons service. Each filament is QIDI's
// filament-0.4.json entry under its display name ("<vendor> <filament>"), with where it comes from: Valve Oil's,
// Valve Oil's edited by the operator, the operator's own, or retired (one a release dropped, kept for a slot). See
// openspec/changes/add-valve-oil-filament-library/design.md, "Contract". Nothing here touches the printer, so tests
// import it directly; src/state/filament-library.ts adds the stores.

import { parseQidiFilamentDatabase, qidiBoxSlotNumber, type QidiFilament } from '../qidi/qidi-box'

export type VoFilamentOrigin = 'valve_oil' | 'edited' | 'own' | 'retired'

export type VoFilamentEntry = Record<string, unknown>

export interface VoFilament {
  id: string;
  name: string;
  origin: VoFilamentOrigin;
  entry: VoFilamentEntry;
  /** Valve Oil's own values for the ID, for an edited filament, or null. */
  shipped: { name: string; entry: VoFilamentEntry } | null;
  /** Valve Oil's values changed in an update since the operator edited the filament. */
  shippedChanged: boolean;
  /** The Box slots (0 to 15) and the external spool (16) set to the filament. */
  inUse: number[];
}

/** What the install that moved QIDI's filament files into the library found. */
export interface VoFilamentReport {
  imported: number;
  edited: number;
  clashes: { id: string; name: string; reason: string }[];
  skipped: { name: string; reason: string }[];
  returned: string[];
  unresolvedSlots: string[];
  backup: string;
}

export interface VoLibrary {
  filaments: VoFilament[];
  report: VoFilamentReport | null;
  /** The ID the next filament the operator adds gets. */
  nextId: string | null;
}

/** QIDI's shape: entries by display name, in list order, as Klipper and QIDI's touchscreen get the library. */
export type VoQidiShape = Record<string, VoFilamentEntry>

/** A filament the Box pickers offer, with its nozzle maximum, which decides whether this printer can print it. */
export interface LibraryFilament extends QidiFilament {
  nozzleMax: number | null;
  /** Drying on the bed: filament_dev_chamber_drying_bed_temperature and filament_dev_chamber_drying_time, in hours. */
  bedDryTemp?: number | null;
  bedDryHours?: number | null;
}

const ORIGINS: readonly string[] = ['valve_oil', 'edited', 'own', 'retired']

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const text = (value: unknown): string => typeof value === 'string' ? value : ''

const texts = (value: unknown): string[] => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []

const count = (value: unknown): number => Array.isArray(value)
  ? value.length
  : typeof value === 'number' && Number.isFinite(value) ? value : 0

const parseReport = (value: unknown): VoFilamentReport | null => {
  if (!isRecord(value)) return null

  return {
    imported: count(value.imported),
    edited: count(value.edited),
    clashes: (Array.isArray(value.clashes) ? value.clashes : []).filter(isRecord).map(c => ({ id: text(c.id), name: text(c.name), reason: text(c.reason) })),
    skipped: (Array.isArray(value.skipped) ? value.skipped : []).filter(isRecord).map(s => ({ name: text(s.name), reason: text(s.reason) })),
    returned: texts(value.returned),
    unresolvedSlots: texts(value.unresolved_slots),
    backup: text(value.backup)
  }
}

const parseFilament = (value: unknown): VoFilament | null => {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' || value.id === '' ||
    typeof value.name !== 'string' || value.name === '' ||
    !isRecord(value.entry)
  ) return null

  const shipped = isRecord(value.shipped) && typeof value.shipped.name === 'string' && isRecord(value.shipped.entry)
    ? { name: value.shipped.name, entry: value.shipped.entry }
    : null

  return {
    id: value.id,
    name: value.name,
    origin: typeof value.origin === 'string' && ORIGINS.includes(value.origin) ? value.origin as VoFilamentOrigin : 'own',
    entry: value.entry,
    shipped,
    shippedChanged: value.shipped_changed === true,
    inUse: texts(value.in_use).map(qidiBoxSlotNumber).filter((n): n is number => n != null)
  }
}

/** Reads GET api/library, or null when the answer isn't one. Malformed filaments are left out. */
export const parseVoLibrary = (value: unknown): VoLibrary | null => {
  if (!isRecord(value) || !Array.isArray(value.filaments)) return null

  return {
    filaments: value.filaments.map(parseFilament).filter((f): f is VoFilament => f != null),
    report: parseReport(value.report),
    nextId: typeof value.next_id === 'string' && value.next_id !== '' ? value.next_id : null
  }
}

/** The library in QIDI's shape. */
export const libraryQidiShape = (library: VoLibrary): VoQidiShape => Object.fromEntries(library.filaments.map(f => [f.name, f.entry]))

/** Null unless the text is QIDI's shape: an object of entries that each carry a filament_id. */
export const parseQidiShape = (value: unknown): VoQidiShape | null => {
  if (!isRecord(value)) return null

  const entries = Object.values(value)

  return entries.length > 0 && entries.every(entry => isRecord(entry) && typeof entry.filament_id === 'string')
    ? value as VoQidiShape
    : null
}

// ---- values ----

/** The number a field holds: a number, a numeric string, or the first of a list of either. */
export const readNumber = (value: unknown): number | null => {
  const raw = Array.isArray(value) ? value[0] : value
  const number = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw

  return typeof number === 'number' && Number.isFinite(number) ? number : null
}

const nozzle = (entry: VoFilamentEntry) => Array.isArray(entry.nozzle_temperature) ? entry.nozzle_temperature : []

export const nozzleMaxOf = (entry: VoFilamentEntry): number | null => readNumber(nozzle(entry)[1])

/**
 * Above this printer's nozzle limit, its [extruder] max_temp, which QIDI's flows would heat to with no limit of their
 * own. Pickers leave such filaments out. Unknown while Klipper hasn't said its limit.
 */
export const beyondNozzle = (entry: VoFilamentEntry, maxTemp: number | null): boolean => {
  const max = nozzleMaxOf(entry)

  return maxTemp != null && max != null && max > maxTemp
}

/** The filaments for the Box pickers, from QIDI's shape. */
export const libraryFilaments = (shape: VoQidiShape): LibraryFilament[] => parseQidiFilamentDatabase(shape)
  .map(f => ({
    ...f,
    nozzleMax: nozzleMaxOf(shape[f.name]),
    bedDryTemp: readNumber(shape[f.name].filament_dev_chamber_drying_bed_temperature),
    bedDryHours: readNumber(shape[f.name].filament_dev_chamber_drying_time)
  }))

/** The filaments this printer's nozzle can print, which the pickers offer. */
export const withinNozzle = <T extends LibraryFilament>(filaments: readonly T[], maxTemp: number | null): T[] => (
  maxTemp == null ? [...filaments] : filaments.filter(f => f.nozzleMax == null || f.nozzleMax <= maxTemp)
)

// ---- editing ----

/** The values the Filaments page edits. Anything else in an entry is kept as it is. */
export interface FilamentDraft {
  vendor: string;
  /** The display name without the vendor. */
  name: string;
  type: string;
  nozzleMin: number | null;
  nozzleMax: number | null;
  /** The Box won't heat above this with the filament loaded; 0 is no heating. */
  boxMax: number | null;
  chamber: number | null;
  support: boolean;
  boxDryTemp: number | null;
  boxDryHours: number | null;
  bedDryTemp: number | null;
  bedDryHours: number | null;
}

export type DraftField = keyof FilamentDraft

export const DRAFT_FIELDS: readonly DraftField[] = [
  'vendor', 'name', 'type', 'nozzleMin', 'nozzleMax', 'boxMax', 'chamber', 'support', 'boxDryTemp', 'boxDryHours', 'bedDryTemp', 'bedDryHours'
]

/** Bed drying's limits, which VO_BED_DRY keeps to. */
export const BED_DRY_TEMP = { min: 40, max: 100 }
export const BED_DRY_HOURS = { min: 1, max: 24 }

const withoutVendor = (name: string, vendor: string) => vendor && name.startsWith(`${vendor} `) ? name.slice(vendor.length + 1) : name

export const fullName = (draft: Pick<FilamentDraft, 'vendor' | 'name'>) => `${draft.vendor.trim()} ${draft.name.trim()}`

export const draftOf = (name: string, entry: VoFilamentEntry): FilamentDraft => {
  const vendor = text(entry.filament_vendor)

  return {
    vendor,
    name: withoutVendor(name, vendor),
    type: text(entry.type),
    nozzleMin: readNumber(nozzle(entry)[0]),
    nozzleMax: readNumber(nozzle(entry)[1]),
    boxMax: readNumber(entry.box_temperature_range_high),
    chamber: readNumber(entry.chamber_temperatures),
    support: readNumber(entry.filament_is_support) === 1,
    boxDryTemp: readNumber(entry.filament_dev_ams_drying_temperature),
    boxDryHours: readNumber(entry.filament_dev_ams_drying_time),
    bedDryTemp: readNumber(entry.filament_dev_chamber_drying_bed_temperature),
    bedDryHours: readNumber(entry.filament_dev_chamber_drying_time)
  }
}

/** The fields whose values differ between two drafts, in the form's order. */
export const draftDifferences = (a: FilamentDraft, b: FilamentDraft): DraftField[] => DRAFT_FIELDS.filter(k => a[k] !== b[k])

// Writes a number as QIDI's lists hold it, a list of number strings, keeping the list's length. `decimal` writes hours
// as QIDI writes them, 12.0, when the field held them so.
const writeList = (previous: unknown, value: number, decimal = false): string[] => {
  const list = Array.isArray(previous) && previous.length ? previous : [previous]
  const asDecimal = decimal && typeof list[0] === 'string' && list[0].includes('.')

  return list.map(() => (asDecimal ? value.toFixed(1) : String(value)))
}

/**
 * The entry a draft saves: `base` with the draft's values written in QIDI's shapes, as the library service requires
 * them. Nozzle temperatures are two numbers, support is "0" or "1", the chamber is a number string, and the Box and
 * drying values are lists of number strings, such as filament_dev_chamber_drying_bed_temperature ["70"] and
 * filament_dev_chamber_drying_time ["12.0"].
 */
export const entryOf = (base: VoFilamentEntry, draft: FilamentDraft, id: string): VoFilamentEntry => {
  const n = (v: number | null) => v ?? 0

  return {
    ...base,
    type: draft.type.trim(),
    filament_id: id,
    nozzle_temperature: [n(draft.nozzleMin), n(draft.nozzleMax)],
    box_temperature_range_high: writeList(base.box_temperature_range_high ?? ['0'], n(draft.boxMax)),
    box_temperature_range_low: Array.isArray(base.box_temperature_range_low) ? base.box_temperature_range_low : writeList(base.box_temperature_range_low ?? '0', readNumber(base.box_temperature_range_low) ?? 0),
    filament_vendor: draft.vendor.trim(),
    filament_is_support: draft.support ? '1' : '0',
    chamber_temperatures: String(n(draft.chamber)),
    filament_dev_ams_drying_temperature: writeList(base.filament_dev_ams_drying_temperature ?? ['0', '0'], n(draft.boxDryTemp)),
    filament_dev_ams_drying_time: writeList(base.filament_dev_ams_drying_time ?? ['0', '0'], n(draft.boxDryHours)),
    filament_dev_chamber_drying_bed_temperature: writeList(base.filament_dev_chamber_drying_bed_temperature ?? ['0'], n(draft.bedDryTemp)),
    filament_dev_chamber_drying_time: writeList(base.filament_dev_chamber_drying_time ?? ['0.0'], n(draft.bedDryHours), true)
  }
}

/** What's wrong with a value: missing, not whole, or outside its limits. */
export type ValueProblem =
  | { kind: 'required' }
  | { kind: 'whole' }
  | { kind: 'at_least', n: number }
  | { kind: 'range', min: number, max: number }
  | { kind: 'taken', name: string }

export type DraftProblems = Partial<Record<DraftField, ValueProblem>>

const wholeIn = (value: number | null, min: number, max?: number): ValueProblem | undefined => {
  if (value == null) return { kind: 'required' }
  if (!Number.isInteger(value)) return { kind: 'whole' }
  if (max != null && (value < min || value > max)) return { kind: 'range', min, max }

  return value < min ? { kind: 'at_least', n: min } : undefined
}

/**
 * What stops a draft from saving. `names` are the library's display names other than the edited filament's. A nozzle
 * maximum beyond the printer's limit isn't one: the filament is kept, and the pickers leave it out.
 */
export const draftProblems = (draft: FilamentDraft, names: ReadonlySet<string>): DraftProblems => {
  const problems: DraftProblems = {}
  const name = fullName(draft)
  const set = (field: DraftField, problem: ValueProblem | undefined) => { if (problem) problems[field] = problem }

  set('vendor', draft.vendor.trim() ? undefined : { kind: 'required' })
  set('name', !draft.name.trim() ? { kind: 'required' } : names.has(name) ? { kind: 'taken', name } : undefined)
  set('type', draft.type.trim() ? undefined : { kind: 'required' })
  set('nozzleMin', wholeIn(draft.nozzleMin, 0))
  set('nozzleMax', wholeIn(draft.nozzleMax, problems.nozzleMin ? 0 : draft.nozzleMin ?? 0))
  set('boxMax', wholeIn(draft.boxMax, 0))
  set('chamber', wholeIn(draft.chamber, 0))
  set('boxDryTemp', wholeIn(draft.boxDryTemp, 0))
  set('boxDryHours', wholeIn(draft.boxDryHours, 1))
  set('bedDryTemp', wholeIn(draft.bedDryTemp, BED_DRY_TEMP.min, BED_DRY_TEMP.max))
  set('bedDryHours', wholeIn(draft.bedDryHours, BED_DRY_HOURS.min, BED_DRY_HOURS.max))

  return problems
}

/** The same values, whatever the key order. */
export const sameValues = (a: unknown, b: unknown): boolean => {
  const canonical = (v: unknown): unknown => Array.isArray(v)
    ? v.map(canonical)
    : isRecord(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v

  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
}

/**
 * The entry a new filament takes the values the page doesn't edit from: Generic's filament of the type, else
 * another of the type, else the first.
 */
export const baseFilament = (filaments: readonly VoFilament[], type: string): VoFilament | undefined => {
  const sameType = filaments.filter(f => text(f.entry.type).toLowerCase() === type.trim().toLowerCase())

  return sameType.find(f => f.entry.filament_vendor === 'Generic') ?? sameType[0] ?? filaments[0]
}

// The IDs the service gives the operator's filaments, in order.
const OWN_FAMILIES = ['J', 'K', 'M']

/**
 * The first own ID after `from` that isn't `used`, as the service picks the next, or null when none is left. Used for
 * the ID a new filament's entry carries when several are added at once; the service sets the ID it gives.
 */
export const followingOwnId = (used: ReadonlySet<string>, from: string): string | null => {
  const ids = OWN_FAMILIES.flatMap(letter => Array.from({ length: 100 }, (_, i) => `QF${letter}${String(i).padStart(2, '0')}`))

  return ids.slice(ids.indexOf(from) + 1).find(id => !used.has(id)) ?? null
}

// ---- importing a file ----

export type FilamentImportStatus = 'new' | 'changed' | 'invalid'

export interface FilamentImportItem {
  name: string;
  status: FilamentImportStatus;
  /** For a changed filament, the library's ID it's saved under. */
  id: string | null;
  entry: VoFilamentEntry;
}

const importable = (entry: VoFilamentEntry) => {
  const draft = draftOf('', entry)

  return Boolean(draft.vendor && draft.type) && draft.nozzleMin != null && draft.nozzleMax != null &&
    Number.isInteger(draft.nozzleMin) && Number.isInteger(draft.nozzleMax) && draft.nozzleMin >= 0 && draft.nozzleMax >= draft.nozzleMin
}

/**
 * The filaments of a file in QIDI's shape that differ from the library, matched by display name. One the library
 * has keeps its library ID; a new one gets the operator's next ID when saved.
 */
export const importItems = (library: VoLibrary, file: VoQidiShape): FilamentImportItem[] => {
  const byName = new Map(library.filaments.map(f => [f.name, f]))

  return Object.entries(file).flatMap(([name, entry]): FilamentImportItem[] => {
    const current = byName.get(name)

    if (current && sameValues({ ...entry, filament_id: current.id }, current.entry)) return []

    return [{ name, status: importable(entry) ? (current ? 'changed' : 'new') : 'invalid', id: current?.id ?? null, entry }]
  })
}

// ---- the service ----

export const VO_FILAMENTS_API = '/vo-filaments/api'

/** The library API on the web server that served the page, when that's the printer whose Moonraker is in use. */
export const voFilamentsApiBase = (apiUrl: string, location: Pick<Location, 'origin' | 'hostname'>): string | null => {
  try {
    return new URL(apiUrl).hostname === location.hostname ? `${location.origin}${VO_FILAMENTS_API}` : null
  } catch {
    return null
  }
}

export class VoFilamentsError extends Error {
  readonly status: number
  /** The service's error, such as name_taken or in_use. */
  readonly code: string
  /** For in_use, the slots that use the filament. */
  readonly slots: number[]

  constructor (status: number, code: string, message: string, slots: number[] = []) {
    super(message)
    this.name = 'VoFilamentsError'
    this.status = status
    this.code = code
    this.slots = slots
  }
}

/**
 * Calls the library API and returns its JSON body. Throws VoFilamentsError with the service's error on an error
 * status, and with status 0 when the printer can't be reached or doesn't answer with JSON. POSTs carry the header the
 * service requires of them.
 */
export const voFilamentsRequest = async (base: string, path: string, options: { method?: 'GET' | 'POST', body?: Record<string, unknown>, signal?: AbortSignal } = {}): Promise<unknown> => {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }

  if (method === 'POST') {
    headers['X-Valve-Oil'] = 'filaments'
    headers['Content-Type'] = 'application/json'
  }

  let response: Response

  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: method === 'POST' ? JSON.stringify(options.body ?? {}) : undefined,
      cache: 'no-store',
      credentials: 'same-origin',
      signal: options.signal
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e

    throw new VoFilamentsError(0, 'unreachable', e instanceof Error ? e.message : String(e))
  }

  let body: unknown = null

  try {
    body = await response.json()
  } catch {
    body = null
  }

  if (!response.ok) {
    const error = isRecord(body) ? text(body.error) : ''
    const detail = isRecord(body) ? text(body.detail) : ''
    const slots = isRecord(body) ? texts(body.slots).map(qidiBoxSlotNumber).filter((n): n is number => n != null) : []

    throw new VoFilamentsError(response.status, error, detail || error || `${response.status} ${response.statusText}`.trim(), slots)
  }
  if (body === null) throw new VoFilamentsError(0, 'invalid_response', `${response.status}`)

  return body
}
