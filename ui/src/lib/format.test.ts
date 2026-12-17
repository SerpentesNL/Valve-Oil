import { afterEach, describe, expect, it } from 'vitest'
import { clockStore } from '../i18n'
import { fmtHour } from './format'

afterEach(() => clockStore.set(null))

describe('fmtHour', () => {
  it("shows a whole hour in the printer's clock", () => {
    clockStore.set(12)
    expect([22, 8, 0, 12].map((h) => fmtHour(h).replace(/\s/g, ' '))).toEqual(['10 PM', '8 AM', '12 AM', '12 PM'])
    clockStore.set(24)
    expect([22, 8, 0, 12].map(fmtHour)).toEqual(['22:00', '08:00', '00:00', '12:00'])
  })
})
