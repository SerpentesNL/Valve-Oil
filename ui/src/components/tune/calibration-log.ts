import { createStore } from '../../lib/store'
import { hostClockOffset, printer } from '../../state/printer'
import { ACCURACY_START, PROBE_SAMPLE, consoleLines } from './calibrate'

// Probe accuracy results reach the UI only as console lines, and later output pushes them out of the console. So the
// result lines are kept here as they arrive, from page load on, with each run's samples. A bed mesh reports its samples
// the same way, so only as many as the run asked for are kept after its first line.
const RESULT = /probe accuracy results/i
let samplesLeft = 0
function keep(text: string) {
  const start = ACCURACY_START.exec(text)
  if (start) {
    samplesLeft = Number(start[4])
    return true
  }
  if (samplesLeft > 0 && PROBE_SAMPLE.test(text)) {
    samplesLeft--
    return true
  }
  if (!RESULT.test(text)) return false
  samplesLeft = 0
  return true
}

export const calibrationLog = createStore<{ text: string; time: number }[]>([])

let lastId = 0
// Every store update calls this; only a new console list (new lines) is worth reading.
let lastConsole: unknown = null
printer.subscribe(() => {
  const c = printer.get().console
  if (c === lastConsole) return
  lastConsole = c
  const last = c[c.length - 1]
  if (!last || last.id <= lastId) return
  const fresh = c.filter((l) => l.id > lastId && l.kind === 'response')
  lastId = last.id
  // Lines from Moonraker's store carry the printer's time and live ones this browser's, so live ones are kept on the
  // printer's clock too.
  const lines = consoleLines(fresh.map((l) => (l.origin === 'live' ? { text: l.text, time: l.time + hostClockOffset() * 1000 } : l))).filter((l) => keep(l.text))
  if (!lines.length) return
  // A reconnect reloads the console from Moonraker's store, repeating lines already kept. A live line arrives a moment
  // after the store stamps it, so a repeat is the same text within a second. Live lines are new, however alike.
  const replayed = fresh.some((l) => l.origin === 'history')
  calibrationLog.set((prev) => {
    const sec = (l: { time: number }) => Math.round(l.time / 1000)
    const seen = new Set(prev.map((l) => `${sec(l)}|${l.text}`))
    const repeat = (l: { text: string; time: number }) => replayed && [-1, 0, 1].some((d) => seen.has(`${sec(l) + d}|${l.text}`))
    return [...prev, ...lines.filter((l) => !repeat(l))].slice(-400)
  })
})
