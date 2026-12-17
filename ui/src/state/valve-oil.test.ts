import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Status } from './printer'
import { fakeStorage } from './test-moonraker'
import { answering, hanging, statusResponse, stubPage } from './test-page'

const UPDATING_KEY = 'vo-status.updating-since'

/**
 * A page that saw an update start, reloaded or left open while the status service stopped answering, with Klipper
 * as `klipper` describes it.
 */
async function pageDuringUpdate(klipper: { klippy: 'ready' | 'startup'; warnings?: readonly string[] }) {
  const session = fakeStorage({ [UPDATING_KEY]: String(Date.now() - 60_000) })
  stubPage(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')), { session })
  const { printer } = await import('./printer')
  const { valveOil, startValveOilStatus, updateRunning, printerReportsUpdateRunning, KLIPPER_QUIET_MS } = await import('./valve-oil')
  const warnings = klipper.warnings?.map((id) => ({ id, level: 'error', title: id, message: '' }))
  const status: Status = warnings ? { vo_printer_warnings: { warnings } } : {}
  printer.set((s) => ({ ...s, conn: 'open', klippy: klipper.klippy, status }))
  startValveOilStatus()
  await vi.advanceTimersByTimeAsync(0)
  return { running: () => updateRunning(valveOil.get()), reported: () => printerReportsUpdateRunning(printer.get()), valveOil, session, quiet: KLIPPER_QUIET_MS }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('stops saying the printer is updating once Klipper has been ready a while without an update running', async () => {
  const page = await pageDuringUpdate({ klippy: 'ready', warnings: ['valve_oil_update_interrupted', 'valve_oil_release_waiting'] })
  expect(page.running()).toBe(true)

  // Update now's installer may not have recorded its run yet.
  await vi.advanceTimersByTimeAsync(page.quiet / 2)
  expect(page.running()).toBe(true)

  await vi.advanceTimersByTimeAsync(page.quiet)
  expect(page.running()).toBe(false)
  expect(page.valveOil.get().unavailable).toBe(true)
  // A reload doesn't bring it back.
  expect(page.session.values.has(UPDATING_KEY)).toBe(false)
})

it.each([
  ['Klipper says an update is running', { klippy: 'ready', warnings: ['valve_oil_update_running'] }],
  ['Klipper is restarting', { klippy: 'startup' }],
  ['Klipper has no Valve Oil warnings to say', { klippy: 'ready' }],
] as const)('keeps saying the printer is updating while %s', async (_, klipper) => {
  const page = await pageDuringUpdate(klipper)
  await vi.advanceTimersByTimeAsync(page.quiet * 5)
  expect(page.running()).toBe(true)
  expect(page.session.values.has(UPDATING_KEY)).toBe(true)
})

it('uses Klipper’s live warning before the status poll sees an automatic update', async () => {
  const page = await pageDuringUpdate({ klippy: 'ready', warnings: ['valve_oil_update_running'] })
  expect(page.reported()).toBe(true)
})

it.each<[string, Response | Error, 'running' | 'idle' | 'unknown']>([
  ['running', statusResponse(true), 'running'],
  ['idle', statusResponse(false), 'idle'],
  ['network failure', new TypeError('Failed to fetch'), 'unknown'],
  ['HTTP failure', new Response(JSON.stringify({ error: 'unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } }), 'unknown'],
  ['timeout', new DOMException('The operation timed out', 'TimeoutError'), 'unknown'],
  ['malformed payload', new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }), 'unknown'],
])('reports a fresh %s state for a consequential action', async (_, response, expected) => {
  stubPage(answering(response))
  const { readLiveUpdateState, updateRunningNow } = await import('./valve-oil')
  expect(updateRunningNow()).toBe(false)
  expect(await readLiveUpdateState()).toBe(expected)
  expect(updateRunningNow()).toBe(expected === 'running')
})

it('bounds the live status read instead of waiting forever', async () => {
  stubPage(answering(statusResponse(false)))
  const { readLiveUpdateState } = await import('./valve-oil')
  expect(await readLiveUpdateState()).toBe('idle')
  const signal = vi.mocked(fetch).mock.calls[0]?.[1]?.signal
  expect(signal).toBeInstanceOf(AbortSignal)
})

it('does not authorize from a stale cached idle state when the live read fails', async () => {
  stubPage(answering(statusResponse(false)))
  const { readLiveUpdateState } = await import('./valve-oil')
  expect(await readLiveUpdateState()).toBe('idle')
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))
  expect(await readLiveUpdateState()).toBe('unknown')
})

it('does not let a delayed idle response overwrite a newly observed update', async () => {
  let answer!: (response: Response) => void
  stubPage(vi.fn().mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve))))

  const { readLiveUpdateState, updateRunningNow, valveOil } = await import('./valve-oil')
  const check = readLiveUpdateState()
  expect(fetch).toHaveBeenCalledOnce()
  valveOil.set((s) => ({ ...s, expectUpdate: true, reconnectingSince: Date.now() }))
  answer(statusResponse(false))

  expect(await check).toBe('running')
  expect(updateRunningNow()).toBe(true)
})

it('counts a status poll that never answers as failed, and polls again', async () => {
  const fetch = hanging()
  stubPage(fetch)
  const { watchValveOil, valveOil, statusReading, POLL_TIMEOUT_MS } = await import('./valve-oil')
  const stop = watchValveOil()
  await vi.advanceTimersByTimeAsync(0)
  expect(fetch).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(POLL_TIMEOUT_MS)
  expect(valveOil.get().failures).toBe(1)
  expect(statusReading()).toBe(false)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(fetch.mock.calls.length).toBeGreaterThan(1)
  stop()
})

it('keeps an auto-update change when a status read sent before it answers after it', async () => {
  const status = async (enabled: boolean) => {
    const body = await statusResponse(false).json()
    body.auto_update.enabled = enabled
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  const reads: ((r: Response) => void)[] = []
  const fetch = vi.fn((_url: string, init: RequestInit) => {
    if (init.method === 'POST') return status(false)
    return new Promise<Response>((resolve, reject) => {
      reads.push(resolve)
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
    })
  })
  stubPage(fetch)
  const { watchValveOil, valveOil, setAutoUpdate } = await import('./valve-oil')
  const stop = watchValveOil()
  await vi.advanceTimersByTimeAsync(0)
  reads[0](await status(true))
  await vi.advanceTimersByTimeAsync(10_000)
  expect(reads).toHaveLength(2)
  await setAutoUpdate(false)
  expect(valveOil.get().status?.auto_update.enabled).toBe(false)
  // The read sent before the change answers with the old setting.
  reads[1](await status(true))
  await vi.advanceTimersByTimeAsync(0)
  expect(valveOil.get().status?.auto_update.enabled).toBe(false)
  stop()
})
