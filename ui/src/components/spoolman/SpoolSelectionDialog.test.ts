// @vitest-environment happy-dom
// Spool selection's pencil and its Filament left dialog.
import { afterEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { act, button, click, render } from '../../test/dom'

const filament = { id: 1, registered: '2025-01-01T00:00:00Z', density: 1.24, diameter: 1.75, name: 'PLA Basic', material: 'PLA', weight: 1000 }
const spool = (id: number, remaining: number, over: Record<string, unknown> = {}) => ({ id, registered: '2025-01-02T00:00:00Z', filament, initial_weight: 1000, used_weight: 1000 - remaining, remaining_weight: remaining, archived: false, ...over })

async function page({ fail = false, rows }: { fail?: boolean; rows?: ReturnType<typeof spool>[] } = {}) {
  vi.resetModules()
  vi.stubGlobal('location', new URL('http://printer.test/valve-oil/'))
  // The dialog asks Valve Oil's filament library for its lists, and it answers as a printer without it does.
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }))
  const { client } = await import('../../state/printer')
  const sent: Record<string, unknown>[] = []
  // Spool 3 is the slot's, 5 another one, and 8 one whose initial weight Spoolman knows neither from it nor its filament.
  const list = rows ?? [spool(3, 612.4), spool(5, 300), spool(8, 0, { initial_weight: null, remaining_weight: null, filament: { ...filament, weight: null } })]
  vi.spyOn(client, 'call').mockImplementation(async (method: string, params?: Record<string, unknown>) => {
    if (method === 'server.config') return { config: {} } as never
    if (method === 'server.spoolman.get_spool_id') return { spool_id: rows ? null : 8 } as never
    if (params?.request_method === 'PATCH') {
      sent.push(params)
      const grams = (params.body as { remaining_weight: number }).remaining_weight
      return { response: spool(3, grams), error: null } as never
    }
    if (params?.path === '/v1/spool') {
      if (fail) throw new Error('Spoolman server is not connected')
      return { response: list, error: null } as never
    }
    return { response: null, error: 'Not found' } as never
  })
  client.state = 'open'
  const { printer } = await import('../../state/printer')
  printer.set((s) => ({ ...s, conn: 'open' }))
  const store = await import('./store')
  store.startSpoolman()
  const { SpoolSelectionDialog, SpoolWeightDialog } = await import('./SpoolSelectionDialog')
  const { toSpool } = await import('./spoolman')
  const { t } = await import('../../i18n')
  // The open dialog asks for the whole list.
  const selection = async (spoolId: number | null) => {
    const { container } = render(createElement(SpoolSelectionDialog, { open: true, onClose: () => {}, target: null, slot: { slot: 1, spool: spoolId, loaded: false } }))
    await act(() => vi.advanceTimersByTimeAsync(0))
    return container
  }
  const slots = (status: Record<string, unknown>) => act(() => printer.set((s) => ({ ...s, conn: 'open', status: { ...s.status, vo_spoolman: status } })))
  return { sent, list, store, selection, slots, SpoolWeightDialog, toSpool, t }
}

const text = (el: Element) => el.textContent ?? ''

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("puts the pencil only beside the slot's spool, and only when Spoolman knows its initial weight", async () => {
  vi.useFakeTimers()
  const p = await page()
  const pencils = async (spoolId: number | null) => (await p.selection(spoolId)).querySelectorAll(`[aria-label="${p.t('spoolman.weight.edit')}"]`).length
  expect(await pencils(3)).toBe(1)
  // The slot's spool has no initial weight, and the active spool (also 8) doesn't count while choosing for a slot.
  expect(await pencils(8)).toBe(0)
  expect(await pencils(null)).toBe(0)
})

it('sets the filament left with Set, and Spool selection shows the new weight', async () => {
  vi.useFakeTimers()
  const p = await page()
  const before = await p.selection(3)
  expect(text(before)).toContain('612.4 g')

  const onClose = vi.fn()
  const dialog = render(createElement(p.SpoolWeightDialog, { spool: p.toSpool(p.list[0] as never), onClose })).container
  const title = p.t('spoolman.weight.title', { id: 3 })
  expect(text(dialog)).toContain(title)
  const field = dialog.querySelector<HTMLInputElement>(`input[aria-label="${title}"]`)!
  expect(field.value).toBe('612')
  expect(field.max).toBe('1000')
  expect(text(dialog)).toContain(p.t('spoolman.weight.range', { max: 1000 }))

  await click(button(dialog, p.t('spoolman.weight.set'))!)
  expect(p.sent).toEqual([{ request_method: 'PATCH', path: '/v1/spool/3', body: { remaining_weight: 612 }, use_v2_response: true }])
  expect(onClose).toHaveBeenCalled()
  expect(text(before)).toContain('612 g')
  expect(text(before)).not.toContain('612.4 g')
})

it('clears a slot with a button that says what it clears, only when there is something to clear, and has no Select', async () => {
  vi.useFakeTimers()
  const p = await page()
  p.slots({ loaded_slot: null, spools: { slot1: 3 }, needs_spool: [] })
  const el = await p.selection(3)
  expect(text(el)).toContain(p.t('spoolman.select.unassign'))
  expect(text(el)).not.toContain(p.t('common.cancel'))
  // Each spool in a slot is marked with the slot, as on the VO screen.
  expect([...el.querySelectorAll('span')].map(text)).toContain('1B')
  p.slots({ loaded_slot: null, spools: {}, needs_spool: [] })
  const none = await p.selection(null)
  for (const label of ['spoolman.select.unassign', 'spoolman.select.without_tracking'] as const) expect(text(none)).not.toContain(p.t(label))
  p.slots({ loaded_slot: null, spools: {}, needs_spool: ['slot1'] })
  expect(text(none)).toContain(p.t('spoolman.select.without_tracking'))
})

it("says why Spoolman couldn't be read and offers to try again", async () => {
  vi.useFakeTimers()
  const p = await page({ fail: true })
  const html = text(await p.selection(3))
  expect(html).toContain(p.t('spoolman.unavailable'))
  expect(html).toContain('Spoolman server is not connected')
  expect(html).toContain(p.t('spoolman.select.try_again'))
  expect(html).not.toContain(p.t('spoolman.select.unassign'))
})

it('offers to refresh a list with no spools to choose from, archived ones included, and no search or sort', async () => {
  vi.useFakeTimers()
  for (const rows of [[], [spool(4, 100, { archived: true })]]) {
    const p = await page({ rows })
    const html = text(await p.selection(null))
    expect(html).toContain(p.t('spoolman.select.empty'))
    expect(html).toContain(p.t('spoolman.select.refresh'))
    expect(html).not.toContain(p.t('spoolman.select.search_label'))
    expect(html).not.toContain(p.t('spoolman.select.clear_filters'))
  }
})
