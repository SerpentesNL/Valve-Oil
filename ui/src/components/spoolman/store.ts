// Spoolman inventory comes through Moonraker's proxy, and its changes arrive on Moonraker's existing websocket.
// Older Moonraker versions without the change notification still refresh through the proxy while the tab is visible.
import { createStore, useStore } from '../../lib/store'
import { client, runGcode } from '../../state/printer'
import { errorText } from '../../lib/browser'
import { applySpoolmanChange, spoolmanUrl, unwrapProxy, type RawSpool, type SpoolmanChange, type SpoolmanInfo } from './spoolman'

export type SpoolmanState = {
  /** The spool list loaded, so Spoolman is reachable through Moonraker. */
  connected: boolean
  /** Moonraker's proxy error, when the spool list couldn't be loaded. */
  error: string | null
  spools: readonly RawSpool[]
  activeSpool: number | null
  info: SpoolmanInfo | null
  /** Spoolman's address as the browser reaches it, from moonraker.conf. */
  url: string | null
}

const store = createStore<SpoolmanState>({ connected: false, error: null, spools: [], activeSpool: null, info: null, url: null })

export function useSpoolman<S>(selector: (s: SpoolmanState) => S): S {
  return useStore(store, selector)
}

const patch = (p: Partial<SpoolmanState>) => store.set((s) => ({ ...s, ...p }))

function proxyGet<T>(path: string) {
  return client.call<unknown>('server.spoolman.proxy', { request_method: 'GET', path, use_v2_response: true }).then((r) => unwrapProxy<T>(r))
}

async function loadActive() {
  try {
    const r = await client.call<{ spool_id: number | null }>('server.spoolman.get_spool_id')
    patch({ activeSpool: r.spool_id ?? null })
  } catch {}
}

/** The shortest time between two reads of the whole spool list, and while the card says Spoolman is unavailable. */
export const LIST_EVERY_MS = 30_000
const LIST_EVERY_UNAVAILABLE_MS = 5000
let listReadAt = -Infinity
let listTimer: ReturnType<typeof setTimeout> | undefined
let listReading: Promise<void> | null = null
let listChanges: SpoolmanChange[] | null = null
let connectionGeneration = 0

/** Spools read one at a time (archived ones the list leaves out), kept across list reloads. */
const readOne = new Set<number>()
/** Spools being read one at a time, and ones Spoolman didn't give, until the list is read again. */
const oneInFlight = new Set<number>()
const notFound = new Set<number>()

function loadSpools(): Promise<void> {
  clearTimeout(listTimer)
  listTimer = undefined
  if (listReading) return listReading
  const changes: SpoolmanChange[] = []
  const generation = connectionGeneration
  listChanges = changes
  const reading = (async () => {
    listReadAt = Date.now()
    let r: Awaited<ReturnType<typeof proxyGet<RawSpool[]>>>
    try {
      r = await proxyGet<RawSpool[]>('/v1/spool')
    } catch (e) {
      r = { response: null, error: errorText(e) }
    }
    if (generation !== connectionGeneration) return
    if (r.error != null || !Array.isArray(r.response)) {
      patch({ connected: false, error: r.error })
      return
    }
    // A snapshot can arrive after a newer Moonraker notification. Replay changes received during the read.
    const list = changes.reduce<RawSpool[]>((spools, change) => applySpoolmanChange(spools, change), r.response)
    notFound.clear()
    // Archived spools read one at a time are absent from the list, but may be assigned to a Box slot.
    const listed = new Set(list.map((x) => x.id))
    store.set((s) => {
      const kept = s.spools.filter((x) => readOne.has(x.id) && !listed.has(x.id))
      return { ...s, spools: kept.length ? [...list, ...kept] : list, connected: true, error: null }
    })
    for (const id of readOne) if (!listed.has(id)) void refreshSpool(id)
  })().finally(() => {
    if (listReading === reading) listReading = null
    if (listChanges === changes) listChanges = null
  })
  listReading = reading
  return listReading
}

/** Reads the list now, or once LIST_EVERY_MS has passed since the last read (5 s while it isn't loaded). */
function reloadSpools() {
  const wait = listReadAt + (store.get().connected ? LIST_EVERY_MS : LIST_EVERY_UNAVAILABLE_MS) - Date.now()
  if (wait <= 0) return void loadSpools()
  listTimer ??= setTimeout(() => void loadSpools(), wait)
}

async function loadInfo() {
  try {
    const r = await proxyGet<SpoolmanInfo>('/v1/info')
    if (r.response) patch({ info: r.response })
  } catch {}
}

// Spoolman's address comes from Moonraker's whole configuration, which changes only when Moonraker restarts (a new
// connection), so it is read once per connection.
let urlRead = false
async function loadUrl() {
  if (urlRead) return
  try {
    const r = await client.call<{ config: { spoolman?: { server?: string } } }>('server.config')
    patch({ url: spoolmanUrl(r.config.spoolman?.server, client.httpBase) ?? null })
    urlRead = true
  } catch {}
}

/**
 * Refreshes one spool through the proxy when it isn't in the list (archived or newly assigned).
 */
async function refreshSpool(id: number) {
  if (oneInFlight.has(id)) return
  oneInFlight.add(id)
  try {
    const r = await proxyGet<RawSpool>(`/v1/spool/${id}`)
    if (!r.response) return void notFound.add(id)
    const spool = r.response
    readOne.add(spool.id)
    store.set((s) => {
      const i = s.spools.findIndex((x) => x.id === spool.id)
      const spools = [...s.spools]
      if (i >= 0) spools[i] = spool
      else spools.push(spool)
      return { ...s, spools }
    })
  } catch {
  } finally {
    oneInFlight.delete(id)
  }
}

async function init() {
  loadActive()
  loadInfo()
  await loadUrl()
  await loadSpools()
}

/** Moonraker's link to Spoolman came back: the active spool, and the list unless it was read moments ago. */
async function relinked() {
  loadActive()
  loadInfo()
  await loadUrl()
  reloadSpools()
}

// ---- actions ----

/** Sets Moonraker's active spool; with vo_spoolman it also becomes the loaded slot's spool. Null clears it. */
export async function setActiveSpool(id: number | null) {
  const r = await client.call<{ spool_id: number | null }>('server.spoolman.post_spool_id', id == null ? {} : { spool_id: id })
  patch({ activeSpool: r?.spool_id ?? id })
}

/** Gives a QIDI Box slot (16: the external spool) its spool through vo_spoolman; null leaves it without one. */
export async function setSlotSpool(slot: number, id: number | null) {
  await runGcode(`VO_SPOOLMAN_SLOT SLOT=${slot} SPOOL=${id ?? 0}`)
}

/** The ids of the spools the page holds, in order: for tests. */
export const spoolIds = () => store.get().spools.map((s) => s.id)

export function ensureSpool(id: number) {
  if (notFound.has(id) || store.get().spools.some((s) => s.id === id)) return
  refreshSpool(id)
}

// ---- lifecycle: started by the first card, kept for the page ----
let started = false

export function startSpoolman() {
  if (started) return
  started = true
  if (client.state === 'open') init()
  client.onState((st) => {
    if (st === 'open') init()
    else {
      connectionGeneration++
      listReading = null
      listChanges = null
      urlRead = false
      clearTimeout(listTimer)
      listTimer = undefined
      readOne.clear()
      notFound.clear()
      patch({ connected: false, error: null, activeSpool: null, spools: [], info: null, url: null })
    }
  })
  client.on('notify_active_spool_set', (p) => {
    const id = (p[0] as { spool_id?: number | null } | undefined)?.spool_id ?? null
    patch({ activeSpool: id })
    if (id != null) ensureSpool(id)
  })
  client.on('notify_vo_spoolman_changed', (p) => {
    const change = p[0] as SpoolmanChange | undefined
    if (!change || change.resource !== 'spool' ||
      !change.payload || typeof change.payload.id !== 'number') return
    listChanges?.push(change)
    if (!store.get().connected) return
    store.set((s) => ({ ...s, spools: applySpoolmanChange(s.spools, change) }))
  })
  client.on('notify_spoolman_status_changed', (p) => {
    const ok = !!(p[0] as { spoolman_connected?: boolean } | undefined)?.spoolman_connected
    // Connected: reload, and connected is set once the spools arrive. Gone: say so now.
    if (ok) relinked()
    else {
      connectionGeneration++
      listReading = null
      listChanges = null
      patch({ connected: false })
    }
  })
  // Older Moonraker versions don't forward Spoolman's changes.
  setInterval(() => {
    if (!document.hidden && store.get().connected) reloadSpools()
  }, LIST_EVERY_MS)
}
