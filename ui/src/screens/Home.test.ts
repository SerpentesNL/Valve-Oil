import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { HomeEditorOptions } from '../dashboard/home/editor/controller'

vi.stubGlobal('location', { search: '', origin: 'http://localhost', protocol: 'http:', host: 'localhost' })
const seen = vi.hoisted(() => ({ options: null as HomeEditorOptions | null }))
vi.mock('../dashboard/home/editor/useHomeEditor', () => ({
  useHomeEditor: (options: HomeEditorOptions) => {
    seen.options = options
    return { controller: { setMeasurements: () => {} }, editing: false, requestLeave: null, menu: null, controls: null, editor: undefined, activeTabs: {}, activeView: 'normal', view: null, resolved: null, revision: 0 }
  },
}))
vi.mock('../state/files', async (original) => ({ ...(await original<typeof import('../state/files')>()), useHistory: () => null }))
vi.mock('../dashboard/home/layout', async (original) => ({ ...(await original<typeof import('../dashboard/home/layout')>()), HomeLayout: () => null }))

const { printer } = await import('../state/printer')
const { HomeScreen } = await import('./Home')

const editorOptions = (components: string[]) => {
  printer.set((s) => ({ ...s, server: { ...s.server, components } as NonNullable<typeof s.server> }))
  renderToStaticMarkup(createElement(HomeScreen))
  return seen.options
}

describe('Home editor', () => {
  it("offers Spoolman in the Add list only when Moonraker runs Spoolman", () => {
    expect(editorOptions([])?.capabilities).toEqual({ spoolman: false })
    expect(editorOptions(['spoolman'])?.capabilities).toEqual({ spoolman: true })
  })
})
