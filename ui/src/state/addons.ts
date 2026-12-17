// Valve Oil's add-ons (src/qidi/vo-addons.ts), from the add-ons service the printer's nginx serves at
// /vo-addons/api. The polling, dismissal, and request handling follow the Fluidd fork's VoAddonsSettings.vue; the
// service is polled only while the Add-ons settings are shown: every 30 s, every 10 s while an add-on waits on a
// sign-in, link, or approval, every 2 s while a change runs, and when a print starts or ends, which allows or blocks
// changes.
import { createStore, patcher, useStore } from '../lib/store'
import { readIdList, withId } from '../lib/storage'
import { errorText } from '../lib/browser'
import { printer, serviceOrigin } from './printer'
import { t } from '../i18n'
import {
  parseVoAddonsJob,
  parseVoAddonsList,
  voAddonsApiBase,
  voAddonsPollInterval,
  voAddonsRequest,
  VoAddonsRequestError,
  type VoAddon,
  type VoAddonAction,
  type VoAddonJob,
  type VoAddonsList,
} from '../qidi/vo-addons'

export type AddonsState = {
  list: VoAddonsList | null
  unavailable: boolean
  failures: number
  pendingAction: { addon: string; action: VoAddonAction } | null
  actionErrors: Record<string, string>
  dismissedJobs: string[]
}

// Polls lose the list only after this many failures in a row, so a service restart mid-job keeps it on screen.
const FAILURES_BEFORE_UNAVAILABLE = 3
// A finished job stays on the printer until the next one starts. Its result here clears when dismissed, a success also
// by itself after a few seconds, and stays cleared across reloads. The key is the fork's: both UIs share the origin. Jobs
// closed under the key's old tltg- name stay closed.
const SUCCESS_VISIBLE_MS = 8000
/** How long a poll waits for its answer. */
export const POLL_TIMEOUT_MS = 10_000
const DISMISSED_JOBS_KEY = 'vo-addons.dismissed-jobs'
const OLD_DISMISSED_JOBS_KEY = 'tltg-addons.dismissed-jobs'
const DISMISSED_JOBS_KEPT = 20

export const addons = createStore<AddonsState>({ list: null, unavailable: false, failures: 0, pendingAction: null, actionErrors: {}, dismissedJobs: readIdList(DISMISSED_JOBS_KEY, OLD_DISMISSED_JOBS_KEY) })
const patch = patcher(addons)

export function useAddons() {
  return useStore(addons, (s) => s)
}

const apiBase = () => voAddonsApiBase(serviceOrigin(), location)

/** Calls the add-ons API; panels use it for their own actions, such as a link code or joining a network. */
export function addonsRequest(path: string, method: 'GET' | 'POST' = 'GET', signal?: AbortSignal, body?: Record<string, unknown>): Promise<unknown> {
  const base = apiBase()
  if (!base) return Promise.reject(new VoAddonsRequestError(0, t('settings.addons.not_connected')))
  return voAddonsRequest(base, path, { method, token: null, signal, body })
}

// ---- polling ----
let watchers = 0
let timer: ReturnType<typeof setTimeout> | undefined
let successTimer: ReturnType<typeof setTimeout> | undefined
let abortController: AbortController | null = null
let lastJobState = ''

function stop() {
  clearTimeout(timer)
  timer = undefined
  abortController?.abort()
  abortController = null
}

function schedule() {
  clearTimeout(timer)
  if (watchers > 0 && !document.hidden) timer = setTimeout(poll, voAddonsPollInterval(addons.get().list))
}

function setList(list: VoAddonsList) {
  patch({ list, unavailable: false, failures: 0 })
  onJobState()
}

// A success clears itself after a while; a failure stays until it's dismissed.
function onJobState() {
  const job = addons.get().list?.job
  const key = job ? `${job.id}:${job.state}` : ''
  if (key === lastJobState) return
  lastJobState = key
  clearTimeout(successTimer)
  if (job?.state === 'succeeded' && !addons.get().dismissedJobs.includes(job.id)) successTimer = setTimeout(() => dismissJob(job.id), SUCCESS_VISIBLE_MS)
}

function onPollFailed() {
  const s = addons.get()
  const failures = s.failures + 1
  if (s.list == null || failures >= FAILURES_BEFORE_UNAVAILABLE) patch({ failures, list: null, unavailable: true })
  else patch({ failures })
}

export async function poll() {
  stop()
  if (watchers === 0 || document.hidden) return
  if (!apiBase()) {
    patch({ list: null, unavailable: true })
    return
  }
  const controller = new AbortController()
  abortController = controller
  // A request over a kept-alive connection to a printer that went away may never settle, so it fails after a while.
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, POLL_TIMEOUT_MS)
  try {
    const list = parseVoAddonsList(await addonsRequest('/addons', 'GET', controller.signal))
    if (abortController !== controller) return
    if (list && !timedOut) setList(list)
    else onPollFailed()
  } catch {
    if (abortController !== controller) return
    onPollFailed()
  } finally {
    clearTimeout(timeout)
  }
  if (abortController === controller) abortController = null
  schedule()
}

const onVisibility = () => (document.hidden ? stop() : poll())

let offPrinter: (() => void) | undefined

/** Keeps the list polled while the calling screen is shown. */
export function watchAddons() {
  watchers++
  if (watchers === 1) {
    document.addEventListener('visibilitychange', onVisibility)
    let printState = printer.get().status.print_stats?.state
    offPrinter = printer.subscribe(() => {
      const state = printer.get().status.print_stats?.state
      if (state === printState) return
      printState = state
      if (!abortController) poll()
    })
    poll()
  }
  return () => {
    watchers--
    if (watchers === 0) {
      document.removeEventListener('visibilitychange', onVisibility)
      offPrinter?.()
      offPrinter = undefined
      stop()
    }
  }
}

// ---- actions ----
export function actionsDisabled(s: AddonsState) {
  return s.list == null || s.list.busy || s.list.printer_busy || s.pendingAction != null
}

// Only one remote-access add-on can be installed; the service names the installed one in the way.
export const installBlocked = (addon: VoAddon) => addon.state === 'not_installed' && addon.blocked_by.length > 0

export const hasStatusPanel = (addon: VoAddon) => addon.state !== 'not_installed' && (addon.status != null || addon.service != null)

export function jobFor(s: AddonsState, addon: VoAddon): VoAddonJob | null {
  const job = s.list?.job
  return job && job.addon === addon.id && (job.state === 'running' || !s.dismissedJobs.includes(job.id)) ? job : null
}

export function dismissJob(id: string) {
  const dismissedJobs = withId(addons.get().dismissedJobs, id, DISMISSED_JOBS_KEPT, DISMISSED_JOBS_KEY)
  if (dismissedJobs) patch({ dismissedJobs })
}

/** Starts an install, update, remove, or relink. The caller confirms a remove first. */
export async function runAddonAction(addon: VoAddon, action: VoAddonAction, body?: Record<string, unknown>) {
  const s = addons.get()
  if (actionsDisabled(s) || (action === 'install' && installBlocked(addon))) return
  const actionErrors = { ...s.actionErrors }
  delete actionErrors[addon.id]
  patch({ pendingAction: { addon: addon.id, action }, actionErrors })
  try {
    const job = parseVoAddonsJob(await addonsRequest(`/addons/${encodeURIComponent(addon.id)}/${action}`, 'POST', undefined, body))
    const list = addons.get().list
    if (job && list) setList({ ...list, busy: job.state === 'running' || list.busy, job })
  } catch (e) {
    patch({ actionErrors: { ...addons.get().actionErrors, [addon.id]: errorText(e) } })
  } finally {
    patch({ pendingAction: null })
  }
  poll()
}
