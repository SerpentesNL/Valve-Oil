// The console when xterm.js's chunk fails to load the first time it opens, as when the connection drops just then.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeStorage } from '../../state/test-moonraker'

vi.mock('../../state/printer', async () => (await import('../../state/test-moonraker')).printerMock)
vi.mock('../system/service-socket', () => ({ serviceSocketUrl: async () => 'ws://printer.test/vo-ssh-console/ws' }))

// The chunk fails while `offline`, and loads after.
const chunk = vi.hoisted(() => ({ offline: true, loads: 0 }))
vi.mock('./xterm', () => {
  if (chunk.offline) throw new Error('Failed to fetch dynamically imported module')
  chunk.loads++
  // A terminal that takes every call and answers nothing.
  const anything: object = new Proxy(() => {}, { get: () => anything, apply: () => undefined })
  return { createXterm: () => ({ term: anything, fit: anything, search: anything }), themeFromCss: () => ({}) }
})

const sockets: string[] = []
beforeEach(() => {
  vi.resetModules()
  chunk.offline = true
  chunk.loads = 0
  sockets.length = 0
  vi.stubGlobal('localStorage', fakeStorage())
  vi.stubGlobal('document', { hidden: false, addEventListener: () => {}, createElement: () => ({ addEventListener: () => {} }) })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('WebSocket', class {
    constructor(url: string) {
      sockets.push(url)
    }
  })
})
afterEach(() => vi.unstubAllGlobals())

it('offers Retry when xterm.js fails to load, and loads it again on Retry', async () => {
  const { session, start, reconnect } = await import('./session')
  start()
  await vi.waitFor(() => expect(session.get().console.phase).toBe('unavailable'))
  expect(sockets).toEqual([])

  chunk.offline = false
  reconnect()
  await vi.waitFor(() => expect(sockets).toEqual(['ws://printer.test/vo-ssh-console/ws']))
  expect(chunk.loads).toBe(1)
  expect(session.get()).toMatchObject({ ready: true, console: { phase: 'connecting' } })
})
