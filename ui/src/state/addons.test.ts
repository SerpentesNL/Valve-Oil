import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hanging, stubPage } from './test-page'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('counts an add-ons poll that never answers as failed, and polls again', async () => {
  const fetch = hanging()
  stubPage(fetch, { document: { hidden: false, addEventListener: () => {}, removeEventListener: () => {} } })
  const { watchAddons, addons, POLL_TIMEOUT_MS } = await import('./addons')
  const stop = watchAddons()
  await vi.advanceTimersByTimeAsync(0)
  expect(fetch).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(POLL_TIMEOUT_MS)
  expect(addons.get().failures).toBe(1)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(fetch.mock.calls.length).toBeGreaterThan(1)
  stop()
})
