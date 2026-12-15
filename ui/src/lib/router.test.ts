import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => { vi.doUnmock('react'); vi.unstubAllGlobals(); vi.resetModules() })

it.each(['#/home', '#/filaments'])('guards Home mounted at %s across multi-entry Back', async (entry) => {
  vi.resetModules()
  vi.doMock('react', () => ({ useSyncExternalStore: (subscribe: (notify: () => void) => () => void, snapshot: () => unknown) => {
    subscribe(() => {}); return snapshot()
  } }))
  const location = { hash: '#/home', href: 'http://local/#/home' }
  let onHash = () => {}
  vi.stubGlobal('location', location)
  vi.stubGlobal('window', { addEventListener: (_: string, handler: () => void) => { onHash = handler }, removeEventListener: vi.fn() })
  const history = { state: null as Record<string, number> | null,
    replaceState: vi.fn((state: Record<string, number>) => { history.state = state }), go: vi.fn() }
  vi.stubGlobal('history', history)
  const router = await import('./router')
  const interaction = await import('./home-interaction')
  expect(router.useRoute()).toBe('home')
  const home = history.state!
  const visit = (hash: string, state: Record<string, number> | null = null) => {
    location.hash = hash; location.href = `http://local/${hash}`; history.state = state; onHash()
    return history.state!
  }
  const files = visit('#/files')
  expect(router.useRoute()).toBe('files')
  // Without a Box the app displays Home at the Filaments URL.
  visit('#/console'); visit(entry)
  const origin = router.useRoute()
  let proceed = () => {}
  interaction.setHomeInteraction(true, (callback) => { proceed = callback; return false })
  visit('#/files', files)
  expect(router.useRoute()).toBe(origin)
  expect(history.go).not.toHaveBeenCalled()
  interaction.cancelHomeNavigation()
  expect(history.go).toHaveBeenCalledExactlyOnceWith(2)
  visit(entry, { __voRouteIndex: home.__voRouteIndex + 3 })
  expect(router.useRoute()).toBe(origin)
  expect(history.go).toHaveBeenCalledTimes(1)
  visit('#/files', files)
  proceed()
  expect(router.useRoute()).toBe('files')
  interaction.setHomeInteraction(false, null)
})
