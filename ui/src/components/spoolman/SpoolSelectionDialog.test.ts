// Spool selection's pencil and its Filament left dialog, rendered as markup. The test runs the dialog's own Set
// button, taken from the footer it gives Dialog.
import { afterEach, expect, it, vi } from 'vitest'
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const dialogs = vi.hoisted(() => [] as { title: ReactNode; footer?: ReactNode }[])
vi.mock('../ui', async (original) => {
  const ui = await original<typeof import('../ui')>()
  return { ...ui, Dialog: (p: Parameters<typeof ui.Dialog>[0]) => (dialogs.push(p), createElement(ui.Dialog, p)) }
})

const filament = { id: 1, registered: '2025-01-01T00:00:00Z', density: 1.24, diameter: 1.75, name: 'PLA Basic', material: 'PLA', weight: 1000 }
const spool = (id: number, remaining: number, over: Record<string, unknown> = {}) => ({ id, registered: '2025-01-02T00:00:00Z', filament, initial_weight: 1000, used_weight: 1000 - remaining, remaining_weight: remaining, archived: false, ...over })

async function page({ fail = false, rows }: { fail?: boolean; rows?: ReturnType<typeof spool>[] } = {}) {
  vi.resetModules()
  dialogs.length = 0
  vi.stubGlobal('location', new URL('http://printer.test/valve-oil/'))
  vi.stubGlobal('document', { hidden: false, addEventListener: () => {}, removeEventListener: () => {} })
  // Dialog looks for the element that had focus.
  vi.stubGlobal('HTMLElement', class {})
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
  // The open dialog asks for the whole list, which markup rendering doesn't do.
  store.watchCatalog()
  await vi.advanceTimersByTimeAsync(0)
  const { SpoolSelectionDialog, SpoolWeightDialog } = await import('./SpoolSelectionDialog')
  const { toSpool } = await import('./spoolman')
  const { t } = await import('../../i18n')
  const selection = (spoolId: number | null) => renderToStaticMarkup(createElement(SpoolSelectionDialog, { open: true, onClose: () => {}, target: null, slot: { slot: 1, spool: spoolId, loaded: false } }))
  const slots = (status: Record<string, unknown>) => printer.set((s) => ({ ...s, conn: 'open', status: { ...s.status, vo_spoolman: status } }))
  return { sent, list, store, selection, slots, SpoolWeightDialog, toSpool, t }
}

/** The element in a tree of React elements whose children are this text. */
function findButton(node: ReactNode, text: string): ReactElement<{ onClick: () => Promise<void> | void }> | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const found = findButton(n, text)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined
  if (node.type === 'button' && node.props.children === text) return node as ReactElement<{ onClick: () => void }>
  return findButton(node.props.children, text)
}

const count = (html: string, text: string) => html.split(text).length - 1


afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("puts the pencil only beside the slot's spool, and only when Spoolman knows its initial weight", async () => {
  vi.useFakeTimers()
  const p = await page()
  const pencil = `aria-label="${p.t('spoolman.weight.edit')}"`
  expect(count(p.selection(3), pencil)).toBe(1)
  // The slot's spool has no initial weight, and the active spool (also 8) doesn't count while choosing for a slot.
  expect(count(p.selection(8), pencil)).toBe(0)
  expect(count(p.selection(null), pencil)).toBe(0)
})

it('sets the filament left with Set, and Spool selection shows the new weight', async () => {
  vi.useFakeTimers()
  const p = await page()
  expect(p.selection(3)).toContain('612.40 g')

  const onClose = vi.fn()
  dialogs.length = 0
  const html = renderToStaticMarkup(createElement(p.SpoolWeightDialog, { spool: p.toSpool(p.list[0] as never), onClose }))
  expect(html).toContain(p.t('spoolman.weight.title', { id: 3 }))
  expect(html).toContain('value="612"')
  expect(html).toContain('max="1000"')
  expect(html).toContain(p.t('spoolman.weight.range', { max: 1000 }))

  await findButton(dialogs.at(-1)!.footer, p.t('spoolman.weight.set'))!.props.onClick()
  expect(p.sent).toEqual([{ request_method: 'PATCH', path: '/v1/spool/3', body: { remaining_weight: 612 }, use_v2_response: true }])
  expect(onClose).toHaveBeenCalled()
  const after = p.selection(3)
  expect(after).toContain('612.00 g')
  expect(after).not.toContain('612.40 g')
})

it('clears a slot with a button that says what it clears, only when there is something to clear, and has no Select', async () => {
  vi.useFakeTimers()
  const p = await page()
  p.slots({ loaded_slot: null, spools: { slot1: 3 }, needs_spool: [] })
  const html = p.selection(3)
  expect(html).toContain(p.t('spoolman.select.unassign'))
  expect(html).not.toContain(p.t('common.cancel'))
  // Each spool in a slot is marked with the slot, as on the VO screen.
  expect(html).toContain('>1B</span>')
  p.slots({ loaded_slot: null, spools: {}, needs_spool: [] })
  for (const label of ['spoolman.select.unassign', 'spoolman.select.without_tracking'] as const) expect(p.selection(null)).not.toContain(p.t(label))
  p.slots({ loaded_slot: null, spools: {}, needs_spool: ['slot1'] })
  expect(p.selection(null)).toContain(p.t('spoolman.select.without_tracking'))
})

it("says why Spoolman couldn't be read and offers to try again", async () => {
  vi.useFakeTimers()
  const p = await page({ fail: true })
  const html = p.selection(3)
  expect(html).toContain(p.t('spoolman.unavailable'))
  expect(html).toContain('Spoolman server is not connected')
  expect(html).toContain(p.t('spoolman.select.try_again'))
  expect(html).not.toContain(p.t('spoolman.select.unassign'))
})

it('offers to refresh a list with no spools to choose from, archived ones included, and no search or sort', async () => {
  vi.useFakeTimers()
  for (const rows of [[], [spool(4, 100, { archived: true })]]) {
    const p = await page({ rows })
    const html = p.selection(null)
    expect(html).toContain(p.t('spoolman.select.empty'))
    expect(html).toContain(p.t('spoolman.select.refresh'))
    expect(html).not.toContain(p.t('spoolman.select.search_label'))
    expect(html).not.toContain(p.t('spoolman.select.clear_filters'))
  }
})
