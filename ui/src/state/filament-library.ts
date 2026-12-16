// Valve Oil's filament library (filament-library-model.ts), from the filament service the printer's nginx serves at
// /vo-filaments/api. Two stores: the Box pickers' filaments, read from the service's QIDI shape, and the whole library
// for the Filaments page. A change saved on the page updates both, so every picker offers it at once.
import { createStore, useStore } from '../lib/store'
import { client, onKlippyReady, printer, usePrinter, type PrinterState } from './printer'
import type { Lists } from './box-model'
import {
  libraryFilaments,
  libraryQidiShape,
  parseQidiShape,
  parseVoLibrary,
  voFilamentsApiBase,
  voFilamentsRequest,
  VoFilamentsError,
  type VoFilament,
  type VoFilamentEntry,
  type VoLibrary,
} from './filament-library-model'

// Valve Oil UI talks only to the web server that served it. In development the dev server proxies /vo-filaments to the
// printer or the fake, so the page's own origin is used there too.
const apiBase = () => voFilamentsApiBase(import.meta.env.DEV ? location.origin : client.httpBase, location)

function request(path: string, body?: Record<string, unknown>) {
  const base = apiBase()
  if (!base) return Promise.reject(new VoFilamentsError(0, 'unreachable', 'no filament service'))
  return voFilamentsRequest(base, path, body ? { method: 'POST', body } : {})
}

// ---- the Box pickers' filaments ----

export const filamentLists = createStore<Lists>({ database: null, databaseError: false })

// Reads that fail are tried again a few times, as the library service can be starting after a boot.
const RETRY_MS = 10_000
const RETRIES = 6
let loading: Promise<void> | null = null
let loaded = false
let retryTimer: ReturnType<typeof setTimeout> | null = null

export async function loadFilamentLists(attempt = 0) {
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = null
  let database = null
  let unread = false
  try {
    const shape = parseQidiShape(await request('/qidi.json'))
    database = shape ? libraryFilaments(shape) : null
  } catch {
    unread = true
  }
  filamentLists.set({ database, databaseError: !database?.length })
  loaded = !unread
  if (unread && attempt < RETRIES) retryTimer = setTimeout(() => void loadFilamentLists(attempt + 1), RETRY_MS)
}

/** Loads the pickers' filaments once if nothing has yet, as when a Box dialog opens after Klipper was ready. */
export function ensureFilamentLists() {
  if (loaded || loading || retryTimer) return
  loading = loadFilamentLists().finally(() => (loading = null))
}

// Read again at every Klipper start, which is when an install that changed them restarts it.
onKlippyReady(() => {
  const st = printer.get().status
  if (Number(st.save_variables?.variables?.box_count ?? 0) > 0 || st.multi_color_controller != null) {
    loaded = false
    loading = loadFilamentLists().finally(() => (loading = null))
  }
})

// ---- the whole library, for the Filaments page ----

export type LibraryState = { library: VoLibrary | null; loading: boolean; unavailable: boolean; busy: boolean }

export const filamentLibrary = createStore<LibraryState>({ library: null, loading: false, unavailable: false, busy: false })
const patch = (changes: Partial<LibraryState>) => filamentLibrary.set((s) => ({ ...s, ...changes }))

export const useFilamentLibrary = () => useStore(filamentLibrary, (s) => s)

function setLibrary(library: VoLibrary) {
  patch({ library, unavailable: false })
  const database = libraryFilaments(libraryQidiShape(library))
  filamentLists.set({ database, databaseError: !database.length })
  loaded = true
}

export async function loadLibrary() {
  patch({ loading: true })
  try {
    const library = parseVoLibrary(await request('/library'))
    if (library) setLibrary(library)
    else patch({ unavailable: true })
  } catch {
    patch({ unavailable: true })
  }
  patch({ loading: false })
}

/** Runs a write, then reads the library again whatever its outcome, as another page may have changed it too. */
async function write<T>(run: () => Promise<T>): Promise<T> {
  patch({ busy: true })
  try {
    return await run()
  } finally {
    await loadLibrary()
    patch({ busy: false })
  }
}

/** Saves a filament: a null ID adds the operator's own, a shipped ID saves an edit, and an own ID updates it. */
export const saveFilament = (id: string | null, name: string, entry: VoFilamentEntry) => write(() => request('/save', { id, name, entry }))

/** Saves several, one after another, stopping at the first refused, which it names. */
export const saveFilaments = (items: { id: string | null; name: string; entry: VoFilamentEntry }[]) =>
  write(async () => {
    for (const item of items) {
      try {
        await request('/save', item)
      } catch (error) {
        return { name: item.name, error }
      }
    }
    return null
  })

/** Deletes an own or retired filament; refused with VoFilamentsError in_use while a slot uses it. */
export const deleteFilament = (f: VoFilament) => write(() => request('/delete', { id: f.id }))

/** Puts Valve Oil's values back for an edited filament. */
export const resetFilament = (f: VoFilament) => write(() => request('/reset', { id: f.id }))

export async function dismissReport() {
  const library = filamentLibrary.get().library
  if (library) patch({ library: { ...library, report: null } })
  await request('/report/dismiss', {}).catch(() => loadLibrary())
}

/** The library in QIDI's shape, as the service serves it to Klipper and the touchscreen. */
export const fetchQidiShape = async () => parseQidiShape(await request('/qidi.json'))

// ---- the printer's nozzle limit ----

/** The printer's [extruder] max_temp, or null while Klipper hasn't said it. */
export function nozzleLimit(s: PrinterState) {
  const v = Number(s.settings.extruder?.max_temp)
  return s.settings.extruder?.max_temp != null && Number.isFinite(v) ? v : null
}

export const useNozzleLimit = () => usePrinter(nozzleLimit)
