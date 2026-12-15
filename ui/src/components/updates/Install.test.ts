import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { VoStatusProgress } from '../../qidi/vo-status'
import type { visibleInstall as VisibleInstall } from './Install'

let visibleInstall: typeof VisibleInstall
beforeAll(async () => {
  vi.stubGlobal('location', new URL('http://127.0.0.1:7125/valve-oil/'))
  ;({ visibleInstall } = await import('./Install'))
})

const progress: VoStatusProgress = {
  state: 'failed', origin: 'automatic', steps: ['Checking'], index: 1, detail: null,
  from_version: null, to_version: null, started_at: '2026-01-02T10:00:00Z',
  finished_at: '2026-01-02T10:01:00Z', log: null,
}

describe('install steps placement', () => {
  it('omits dismissed or expired failures, but shows a new run and an interrupted installation', () => {
    const now = Date.parse('2026-01-02T10:02:00Z')
    expect(visibleInstall(progress, null, now)).toBe(true)
    expect(visibleInstall(progress, progress.started_at, now)).toBe(false)
    expect(visibleInstall(progress, null, now + 25 * 60 * 60 * 1000)).toBe(false)
    expect(visibleInstall({ ...progress, state: 'interrupted' }, null, now)).toBe(true)
    expect(visibleInstall({ ...progress, state: 'running', started_at: '2026-01-02T10:03:00Z', finished_at: null }, progress.started_at, now)).toBe(true)
    expect(visibleInstall(null, null, now)).toBe(false)
  })
})
