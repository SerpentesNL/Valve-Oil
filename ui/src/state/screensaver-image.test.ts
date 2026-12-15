import { describe, expect, it, vi } from 'vitest'

vi.mock('./files', () => ({ uploadFile: vi.fn(), useDirectory: vi.fn() }))
vi.mock('./printer', () => ({ client: {} }))
import { IMAGE_HEIGHT, IMAGE_WIDTH, MAX_ZOOM, clampCenter, cropRect } from './screensaver-image'

const SCREEN = { width: IMAGE_WIDTH, height: IMAGE_HEIGHT }

// The crop VO UI saves for the VO screen's Custom image: always the screen's shape, always inside the picture.
describe('the Custom image crop', () => {
  it('takes the whole of a picture the screen\'s shape at no zoom', () => {
    expect(cropRect({ width: 1600, height: 960 }, SCREEN, 1, { x: 800, y: 480 })).toEqual({ x: 0, y: 0, width: 1600, height: 960 })
  })

  it('takes the screen\'s shape from a picture of another shape, as large as fits', () => {
    // A tall phone photo: its full width, a band of its height.
    const tall = { width: 3000, height: 4000 }
    const c = cropRect(tall, SCREEN, 1, { x: 1500, y: 2000 })
    expect(c.width).toBe(3000)
    expect(c.height).toBe(1800)
    expect(c.y).toBe(1100)
    // A wide panorama: its full height.
    const wide = cropRect({ width: 4000, height: 1000 }, SCREEN, 1, { x: 2000, y: 500 })
    expect(wide.height).toBe(1000)
    expect(wide.width).toBeCloseTo(1666.67, 1)
  })

  it('stays inside the picture wherever it is dragged', () => {
    const p = { width: 3000, height: 4000 }
    expect(clampCenter(p, SCREEN, 1, { x: -500, y: -500 })).toEqual({ x: 1500, y: 900 })
    expect(clampCenter(p, SCREEN, 1, { x: 9999, y: 9999 })).toEqual({ x: 1500, y: 3100 })
    const c = cropRect(p, SCREEN, 2, { x: 0, y: 4000 })
    expect(c.x).toBe(0)
    expect(c.y + c.height).toBe(4000)
    expect(c.width).toBe(1500)
  })

  it('zooms only between covering the screen and the most offered', () => {
    const p = { width: 1600, height: 960 }
    expect(cropRect(p, SCREEN, 0.2, { x: 800, y: 480 }).width).toBe(1600)
    expect(cropRect(p, SCREEN, 99, { x: 800, y: 480 }).width).toBe(1600 / MAX_ZOOM)
  })
})
