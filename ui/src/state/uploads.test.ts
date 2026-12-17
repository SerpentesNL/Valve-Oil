import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('./printer', async () => (await import('./test-moonraker')).printerMock)

// An upload request that sends nothing until the test finishes it.
class FakeXhr {
  static sent: FakeXhr[] = []
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null }
  status = 0
  responseText = ''
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  open() {}
  send() {
    FakeXhr.sent.push(this)
  }
  abort() {
    this.onabort?.()
  }
  finish() {
    this.status = 201
    this.onload?.()
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetModules()
  FakeXhr.sent = []
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('sends the files of a second drop after the first drop has finished', async () => {
  const { uploadFiles } = await import('./files')
  const first = uploadFiles('gcodes', '', [new File(['a'], 'a.gcode'), new File(['b'], 'b.gcode')])
  const second = uploadFiles('gcodes', '', [new File(['c'], 'c.gcode')])
  await vi.advanceTimersByTimeAsync(0)
  expect(FakeXhr.sent).toHaveLength(1)
  FakeXhr.sent[0].finish()
  await vi.advanceTimersByTimeAsync(0)
  expect(FakeXhr.sent).toHaveLength(2)
  FakeXhr.sent[1].finish()
  await vi.advanceTimersByTimeAsync(0)
  expect(FakeXhr.sent).toHaveLength(3)
  FakeXhr.sent[2].finish()
  expect(await first).toBe(2)
  expect(await second).toBe(1)
})

it('goes on to the next drop after a failed upload', async () => {
  const { uploadFiles } = await import('./files')
  const first = uploadFiles('gcodes', '', [new File(['a'], 'a.gcode')])
  const second = uploadFiles('gcodes', '', [new File(['b'], 'b.gcode')])
  await vi.advanceTimersByTimeAsync(0)
  FakeXhr.sent[0].onerror?.()
  expect(await first).toBe(0)
  await vi.advanceTimersByTimeAsync(0)
  expect(FakeXhr.sent).toHaveLength(2)
  FakeXhr.sent[1].finish()
  expect(await second).toBe(1)
})
