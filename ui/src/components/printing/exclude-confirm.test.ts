// Excluding an object after its confirm goes to the print that was running when it was asked, and to no other.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const values = new Map<string, string>()
  const storage = { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => void values.set(k, v), removeItem: (k: string) => void values.delete(k) }
  const media = { matches: false, addEventListener: () => {}, removeEventListener: () => {} }
  vi.stubGlobal('location', new URL('http://printer.test/valve-oil/'))
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('window', { matchMedia: () => media, addEventListener: () => {}, removeEventListener: () => {}, localStorage: storage })
})

const sent = vi.hoisted(() => [] as string[])
vi.mock('../control/common', async (original) => ({ ...(await original<typeof import('../control/common')>()), send: (g: string) => void sent.push(g) }))

import { printer } from '../../state/printer'
import { confirmExclude } from './ExcludeObjects'

function print(filename: string, state: string, total_duration: number) {
  printer.set((s) => ({ ...s, status: { ...s.status, print_stats: { filename, state, total_duration } } }))
}

describe('confirmExclude', () => {
  beforeEach(() => {
    sent.splice(0)
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => vi.useRealTimers())

  it('excludes the object from the print it was asked about', async () => {
    print('cube.gcode', 'printing', 600)
    await confirmExclude('part_1', async () => {
      vi.setSystemTime(Date.now() + 40_000)
      print('cube.gcode', 'paused', 640)
      return true
    })
    expect(sent).toEqual(['EXCLUDE_OBJECT NAME=PART_1'])
  })

  it('sends nothing once the same file has been started again', async () => {
    print('cube.gcode', 'printing', 600)
    await confirmExclude('part_1', async () => {
      print('cube.gcode', 'printing', 5)
      return true
    })
    expect(sent).toEqual([])
  })

  it('sends nothing once the print has ended or another file is printing', async () => {
    print('cube.gcode', 'printing', 600)
    await confirmExclude('part_1', async () => {
      print('cube.gcode', 'complete', 700)
      return true
    })
    print('cube.gcode', 'printing', 600)
    await confirmExclude('part_1', async () => {
      print('other.gcode', 'printing', 600)
      return true
    })
    expect(sent).toEqual([])
  })

  it('sends nothing when the confirm is declined', async () => {
    print('cube.gcode', 'printing', 600)
    await confirmExclude('part_1', async () => false)
    expect(sent).toEqual([])
  })
})
