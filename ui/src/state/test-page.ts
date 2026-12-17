// A Valve Oil page for tests that load the state modules afresh, with the location, browser storage, the page's
// visibility, and fetch stubbed, and the status service's answers.
import { vi } from 'vitest'
import { fakeStorage } from './test-moonraker'

/**
 * Loads modules afresh on a shown page at printer.test/valve-oil/ with empty storage, unless `page` gives the
 * session storage or the document, and `fetch` as the page's fetch.
 */
export function stubPage(fetch: unknown, page: { session?: Storage | ReturnType<typeof fakeStorage>; document?: unknown } = {}) {
  vi.resetModules()
  vi.stubGlobal('location', new URL('http://printer.test/valve-oil/'))
  vi.stubGlobal('localStorage', fakeStorage())
  vi.stubGlobal('sessionStorage', page.session ?? fakeStorage())
  vi.stubGlobal('document', page.document ?? { hidden: false, addEventListener: () => {} })
  vi.stubGlobal('fetch', fetch)
}

/** A fetch that answers every request with `result`, or fails with it. */
export const answering = (result: Response | Error) =>
  vi.fn().mockImplementation(() => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)))

/** A fetch that never answers and fails only when aborted, as over a kept-alive connection to a printer that went away. */
export const hanging = () =>
  vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))))

/** The status service's answer, with an update running when `busy`. */
export function statusResponse(busy: boolean) {
  return new Response(
    JSON.stringify({
      schema: 1,
      updated_at: '2026-11-23T20:00:00Z',
      release: { installed: '26.11.23.1' },
      printer: { id: 'max4', name: 'QIDI Max 4', firmware: '01.01.07.01', target_firmware: '01.01.07.01' },
      auto_update: { enabled: true, scheduled: true },
      check: { at: '2026-11-23T20:00:00Z', result: 'ok', message: '', next_at: null },
      pending: [],
      boards: [],
      run: null,
      job: null,
      busy,
      printer_busy: false,
      // i18n-ignore: the status service's own text
      update_now: { allowed: !busy, blocked_by: busy ? [{ code: 'run_in_progress', message: 'an update is running' }] : [] },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )
}
