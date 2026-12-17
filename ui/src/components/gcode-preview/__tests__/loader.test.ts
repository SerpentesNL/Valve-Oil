import { afterAll, describe, expect, it, vi } from 'vitest'

describe('askedToLoad', () => {
  afterAll(() => vi.unstubAllGlobals())

  it('keeps the answer to load a large file with that file, so the next print asks again', async () => {
    vi.stubGlobal('location', new URL('http://printer.test/valve-oil/'))
    vi.stubGlobal('localStorage', undefined)
    const { askedToLoad } = await import('../loader')
    expect(askedToLoad(null, 'big.gcode')).toBe(false)
    expect(askedToLoad('big.gcode', 'big.gcode')).toBe(true)
    expect(askedToLoad('big.gcode', 'next.gcode')).toBe(false)
    expect(askedToLoad('big.gcode', null)).toBe(false)
  })
})
