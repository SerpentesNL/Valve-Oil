// What the Spoolman store reads and receives through Moonraker, on a page with fake timers.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const spool = (id: number, archived = false) => ({ id, archived, filament: { material: 'PLA' }, remaining_weight: 500 })

async function page(spools: { list: number[]; extra: number[] }, server = 'http://spoolman.lan:7912',
  listReply?: (read: number) => Promise<{ response: ReturnType<typeof spool>[]; error: null }>) {
  vi.resetModules()
  vi.stubGlobal('location', new URL('http://printer.test/valve-oil/'))
  vi.stubGlobal('document', { hidden: false, addEventListener: () => {}, removeEventListener: () => {} })
  vi.stubGlobal('WebSocket', vi.fn(() => { throw new Error('Spoolman must not open a browser socket') }))
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('no')))
  const { client } = await import('../../state/printer')
  const asked: string[] = []
  let listReads = 0
  vi.spyOn(client, 'call').mockImplementation(async (method: string, params?: Record<string, unknown>) => {
    const path = String(params?.path ?? '')
    asked.push(method === 'server.spoolman.proxy' ? `proxy ${path}` : method)
    if (method === 'server.config') return { config: { spoolman: { server } } } as never
    if (method === 'server.spoolman.get_spool_id') return { spool_id: 7 } as never
    if (path === '/v1/info') return { response: { version: '0.22' }, error: null } as never
    if (path === '/v1/spool') return (listReply ? await listReply(++listReads) :
      { response: spools.list.map((id) => spool(id)), error: null }) as never
    const one = /^\/v1\/spool\/(\d+)$/.exec(path)
    if (one) return (spools.extra.includes(Number(one[1])) ? { response: spool(Number(one[1]), true), error: null } : { response: null, error: 'Not found' }) as never
    return {} as never
  })
  client.state = 'open'
  const store = await import('./store')
  const notify = (method: string, params: unknown[]) => (client as unknown as { onMessage: (raw: string) => void }).onMessage(JSON.stringify({ method, params }))
  const count = (what: string) => asked.filter((a) => a === what).length
  return { store, asked, count, notify }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('reads an archived spool once and stops retrying a missing spool until the next list read', async () => {
  const p = await page({ list: [1, 2], extra: [7] })
  p.store.startSpoolman()
  await vi.advanceTimersByTimeAsync(0)
  p.store.ensureSpool(7)
  p.store.ensureSpool(7)
  await vi.advanceTimersByTimeAsync(0)
  expect(p.count('proxy /v1/spool/7')).toBe(1)
  p.store.ensureSpool(7)
  await vi.advanceTimersByTimeAsync(0)
  expect(p.count('proxy /v1/spool/7')).toBe(1)
  for (let i = 0; i < 5; i++) {
    p.store.ensureSpool(99)
    await vi.advanceTimersByTimeAsync(0)
  }
  expect(p.count('proxy /v1/spool/99')).toBe(1)
})

it('applies Moonraker Spoolman changes immediately without a cross-origin browser request', async () => {
  const p = await page({ list: [1, 2], extra: [7] }, 'https://inventory.example')
  p.store.startSpoolman()
  await vi.advanceTimersByTimeAsync(0)
  p.notify('notify_vo_spoolman_changed', [{ resource: 'spool', type: 'added', payload: spool(3) }])
  expect(p.store.spoolIds()).toEqual([1, 2, 3])
  p.notify('notify_vo_spoolman_changed', [{ resource: 'spool', type: 'deleted', payload: { id: 2 } }])
  expect(p.store.spoolIds()).toEqual([1, 3])
  p.notify('notify_vo_spoolman_changed', [{ resource: 'spool', type: 'added', payload: null }])
  expect(p.store.spoolIds()).toEqual([1, 3])
  expect(WebSocket).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
})

it('replays notifications that arrive before the first list response', async () => {
  let resolveList!: (value: { response: ReturnType<typeof spool>[]; error: null }) => void
  const pending = new Promise<{ response: ReturnType<typeof spool>[]; error: null }>((resolve) => { resolveList = resolve })
  const p = await page({ list: [1, 2], extra: [] }, undefined, () => pending)
  p.store.startSpoolman()
  await vi.advanceTimersByTimeAsync(0)
  expect(p.count('proxy /v1/spool')).toBe(1)
  p.notify('notify_vo_spoolman_changed', [{ resource: 'spool', type: 'added', payload: spool(3) }])
  p.notify('notify_vo_spoolman_changed', [{ resource: 'spool', type: 'deleted', payload: { id: 1 } }])
  resolveList({ response: [spool(1), spool(2)], error: null })
  await vi.advanceTimersByTimeAsync(0)
  expect(p.store.spoolIds()).toEqual([2, 3])
})

it('does not replace a newer notification with a stale periodic list response', async () => {
  let resolveList!: (value: { response: ReturnType<typeof spool>[]; error: null }) => void
  const pending = new Promise<{ response: ReturnType<typeof spool>[]; error: null }>((resolve) => { resolveList = resolve })
  const p = await page({ list: [1, 2], extra: [] }, undefined,
    (read) => read === 1 ? Promise.resolve({ response: [spool(1), spool(2)], error: null }) : pending)
  p.store.startSpoolman()
  await vi.advanceTimersByTimeAsync(30_000)
  expect(p.count('proxy /v1/spool')).toBe(2)
  p.notify('notify_vo_spoolman_changed', [{ resource: 'spool', type: 'deleted', payload: { id: 1 } }])
  p.notify('notify_vo_spoolman_changed', [{ resource: 'spool', type: 'added', payload: spool(3) }])
  resolveList({ response: [spool(1), spool(2)], error: null })
  await vi.advanceTimersByTimeAsync(0)
  expect(p.store.spoolIds()).toEqual([2, 3])
})

it('ignores a list response from before Moonraker disconnected', async () => {
  let resolveOld!: (value: { response: ReturnType<typeof spool>[]; error: null }) => void
  const old = new Promise<{ response: ReturnType<typeof spool>[]; error: null }>((resolve) => { resolveOld = resolve })
  const p = await page({ list: [], extra: [] }, undefined,
    (read) => read === 1 ? old : Promise.resolve({ response: [spool(2)], error: null }))
  p.store.startSpoolman()
  await vi.advanceTimersByTimeAsync(0)
  p.notify('notify_spoolman_status_changed', [{ spoolman_connected: false }])
  p.notify('notify_spoolman_status_changed', [{ spoolman_connected: true }])
  await vi.advanceTimersByTimeAsync(5000)
  expect(p.count('proxy /v1/spool')).toBe(2)
  expect(p.store.spoolIds()).toEqual([2])
  resolveOld({ response: [spool(1)], error: null })
  await vi.advanceTimersByTimeAsync(0)
  expect(p.store.spoolIds()).toEqual([2])
})

it('refreshes list and archived spools for older Moonraker while visible', async () => {
  const p = await page({ list: [1, 2], extra: [7] }, 'https://inventory.example')
  p.store.startSpoolman()
  await vi.advanceTimersByTimeAsync(0)
  p.store.ensureSpool(7)
  await vi.advanceTimersByTimeAsync(0)
  expect(p.count('proxy /v1/spool')).toBe(1)
  expect(p.count('proxy /v1/spool/7')).toBe(1)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(p.count('proxy /v1/spool')).toBe(2)
  expect(p.count('proxy /v1/spool/7')).toBe(2)
  expect(p.store.spoolIds()).toEqual([1, 2, 7])
  expect(WebSocket).not.toHaveBeenCalled()
})

it('reloads inventory when Moonraker relinks and ignores spool changes while disconnected', async () => {
  const p = await page({ list: [1], extra: [] })
  p.store.startSpoolman()
  await vi.advanceTimersByTimeAsync(0)
  p.notify('notify_spoolman_status_changed', [{ spoolman_connected: false }])
  p.notify('notify_vo_spoolman_changed', [{ resource: 'spool', type: 'added', payload: spool(2) }])
  expect(p.store.spoolIds()).toEqual([1])
  p.notify('notify_spoolman_status_changed', [{ spoolman_connected: true }])
  await vi.advanceTimersByTimeAsync(0)
  expect(p.count('proxy /v1/spool')).toBe(1)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(p.count('proxy /v1/spool')).toBe(2)
  expect(p.count('server.config')).toBe(1)
  p.notify('notify_vo_spoolman_changed', [{ resource: 'spool', type: 'added', payload: spool(3) }])
  expect(p.store.spoolIds()).toEqual([1, 3])
})
