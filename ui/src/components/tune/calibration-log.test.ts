import { expect, it, vi } from 'vitest'
import { createStore } from '../../lib/store'

// The printer's console and clock, without the connection behind them.
const fake = vi.hoisted(() => ({ offset: 0 }))
vi.mock('../../state/printer', async () => {
  const { createStore } = await import('../../lib/store')
  return { printer: createStore({ console: [] as unknown[] }), hostClockOffset: () => fake.offset }
})

const { printer } = (await import('../../state/printer')) as unknown as { printer: ReturnType<typeof createStore<{ console: unknown[] }>> }
const { calibrationLog } = await import('./calibration-log')

const RUN = ['PROBE_ACCURACY at X:100.000 Y:100.000 Z:10.000 (samples=2 retract=2.000 speed=5.0 lift_speed=5.0)', 'probe at 100.000,100.000 is z=1.001', 'probe at 100.000,100.000 is z=1.001', 'probe accuracy results: maximum 1.001, minimum 1.001, range 0.000, average 1.001, median 1.001, standard deviation 0.000']

it('keeps a probe accuracy run once when a reconnect replays it on the printer’s clock', () => {
  // The printer's clock is an hour ahead of this browser's.
  fake.offset = 3600
  const browserAt = 1_800_000_000_000
  let id = 0
  const live = RUN.map((text, i) => ({ id: ++id, time: browserAt + i * 300, text: `// ${text}`, kind: 'response', origin: 'live' }))
  printer.set({ console: live })
  expect(calibrationLog.get().map((l) => l.text)).toEqual(RUN)

  // Moonraker stamped each line a moment before the browser got it, in its own time.
  const history = RUN.map((text, i) => ({ id: ++id, time: browserAt + 3_600_000 + i * 300 - 40, text: `// ${text}`, kind: 'response', origin: 'history' }))
  printer.set({ console: history })
  expect(calibrationLog.get().map((l) => l.text)).toEqual(RUN)
})
