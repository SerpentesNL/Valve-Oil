// The console's session with a stand-in terminal and socket: xterm.js's chunk failing to load the first time the
// console opens, as when the connection drops just then, and Enter or Paste and run on a line that stops a print.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fake, fakeStorage, resetFake } from '../../state/test-moonraker'

vi.mock('../../state/printer', async () => (await import('../../state/test-moonraker')).printerMock)
vi.mock('../system/service-socket', () => ({ serviceSocketUrl: async () => 'ws://printer.test/vo-ssh-console/ws' }))

// The chunk fails while `offline`, and loads after. The terminal shows `screen`, one row, with the cursor at `cursorX`.
const chunk = vi.hoisted(() => ({
  offline: true,
  loads: 0,
  screen: '',
  cursorX: 0,
  onData: null as null | ((data: string) => void),
  pasted: [] as string[],
  osc: null as null | ((data: string) => boolean),
}))
vi.mock('./xterm', () => {
  if (chunk.offline) throw new Error('Failed to fetch dynamically imported module')
  chunk.loads++
  // Takes every other call and answers nothing.
  const anything: object = new Proxy(() => {}, { get: () => anything, apply: () => undefined })
  const own: Record<PropertyKey, unknown> = {
    cols: 80,
    rows: 24,
    onData: (fn: (data: string) => void) => (chunk.onData = fn),
    parser: { registerOscHandler: (_: number, fn: (data: string) => boolean) => (chunk.osc = fn) },
    paste: (text: string) => chunk.pasted.push(text),
    registerMarker: () => ({ line: 0, isDisposed: false, dispose: () => {} }),
    buffer: {
      active: {
        type: 'normal',
        length: 1,
        baseY: 0,
        cursorY: 0,
        get cursorX() {
          return chunk.cursorX
        },
        getLine: (y: number) => (y === 0 ? { translateToString: () => chunk.screen, isWrapped: false } : undefined),
      },
    },
  }
  const term = new Proxy(own, { get: (t, k) => (k in t ? t[k] : anything) })
  return { createXterm: () => ({ term, fit: anything, search: anything }), themeFromCss: () => ({}) }
})

const sockets: { url: string; sent: string[]; onmessage?: (ev: { data: unknown }) => void }[] = []
beforeEach(() => {
  vi.resetModules()
  resetFake()
  Object.assign(chunk, { offline: true, loads: 0, screen: '', cursorX: 0, onData: null, osc: null, pasted: [] })
  sockets.length = 0
  vi.stubGlobal('localStorage', fakeStorage())
  vi.stubGlobal('document', { hidden: false, addEventListener: () => {}, createElement: () => ({ addEventListener: () => {} }) })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('WebSocket', class {
    url: string
    sent: string[] = []
    constructor(url: string) {
      this.url = url
      sockets.push(this)
    }
    send(data: Uint8Array) {
      this.sent.push(new TextDecoder().decode(data))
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
  await vi.waitFor(() => expect(sockets.map((s) => s.url)).toEqual(['ws://printer.test/vo-ssh-console/ws']))
  expect(chunk.loads).toBe(1)
  expect(session.get()).toMatchObject({ ready: true, console: { phase: 'connecting' } })
})

it('asks before Enter runs a typed line that stops a print, printing or paused, and sends anything else at once', async () => {
  chunk.offline = false
  const { session, start, answerStop } = await import('./session')
  start()
  await vi.waitFor(() => expect(sockets).toHaveLength(1))
  const socket = sockets[0]
  socket.onmessage!({ data: JSON.stringify({ type: 'attached', session: 'k1' }) })
  // The shell marks where its prompt ends.
  chunk.screen = '$ '
  chunk.cursorX = 2
  chunk.osc!('B')
  const type = (data: string) => chunk.onData!(data)

  for (const state of ['printing', 'paused']) {
    fake.printer.status.print_stats = { state }
    chunk.screen = '$ sudo reboot'
    chunk.cursorX = 6
    type('\r')
    expect(session.get().confirmStop).toBe('sudo reboot')
    // Cancel leaves the line at the prompt, unsent.
    answerStop(false)
    expect(socket.sent).toEqual([])
  }
  type('\r')
  answerStop(true)
  expect(socket.sent).toEqual(['\r'])

  socket.sent.length = 0
  chunk.screen = '$ ls'
  chunk.cursorX = 4
  type('x')
  type('\r')
  expect(socket.sent).toEqual(['x', '\r'])
  expect(session.get().confirmStop).toBeNull()

  // Between prints, nothing asks.
  socket.sent.length = 0
  fake.printer.status.print_stats = { state: 'standby' }
  chunk.screen = '$ sudo reboot'
  type('\r')
  expect(socket.sent).toEqual(['\r'])
})

it('asks before Paste and run runs a line that stops a print, and runs any other at once', async () => {
  chunk.offline = false
  const { session, start, answerStop, requestPaste } = await import('./session')
  start()
  await vi.waitFor(() => expect(sockets).toHaveLength(1))
  const socket = sockets[0]
  socket.onmessage!({ data: JSON.stringify({ type: 'attached', session: 'k1' }) })
  chunk.screen = '$ '
  chunk.cursorX = 2
  chunk.osc!('B')
  fake.printer.status.print_stats = { state: 'paused' }

  requestPaste('sudo systemctl restart klipper', true)
  expect(chunk.pasted).toEqual(['sudo systemctl restart klipper'])
  expect(session.get().confirmStop).toBe('sudo systemctl restart klipper')
  expect(socket.sent).toEqual([])
  answerStop(true)
  expect(socket.sent).toEqual(['\r'])

  socket.sent.length = 0
  requestPaste('df -h', true)
  expect(socket.sent).toEqual(['\r'])
  expect(session.get().confirmStop).toBeNull()
})
