import { describe, expect, it, vi } from 'vitest'

const runGcode = vi.fn()
vi.mock('../../state/printer', () => ({ runGcode, printer: { get: () => ({ status: {} }) }, usePrinter: vi.fn() }))

const { homing, sendHome } = await import('./common')

describe('sendHome', () => {
  it('counts a home as running until Klipper finishes or refuses it', async () => {
    let finish!: () => void
    runGcode.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)))
    const first = sendHome('G28')
    runGcode.mockRejectedValueOnce(new Error('Must home axis first'))
    const second = sendHome('G28 Z')
    expect(homing()).toBe(true)
    await second
    expect(homing()).toBe(true)
    finish()
    await first
    expect(homing()).toBe(false)
  })
})
