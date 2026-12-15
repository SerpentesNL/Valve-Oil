import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const data = vi.hoisted(() => ({ files: null as { path: string; modified: number; size: number }[] | null, saved: '20' }))
vi.mock('../../state/files', () => ({
  useFiles: () => data.files,
  fileHistory: () => () => undefined,
}))
vi.mock('../FileCard', () => ({ FileRow: ({ path }: { path: string }) => createElement('div', { 'data-file': path }) }))
vi.mock('../PrintDialog', () => ({ PrintDialog: () => null }))
vi.mock('./fold', () => ({ usePhoneFold: () => ({ open: true, foldable: false, toggle: () => {} }), PhoneFoldTitle: ({ children }: { children: React.ReactNode }) => createElement('span', null, children) }))
vi.mock('../../lib/browser', () => ({ readLocal: () => data.saved, saveLocal: () => {} }))
vi.mock('../../lib/router', () => ({ href: () => '#/files' }))
vi.mock('../../i18n', () => ({ t: (key: string) => key }))

import { RecentFiles } from './RecentFiles'

const render = (limit?: 5 | 10 | 20, hideTitle?: boolean) => renderToStaticMarkup(createElement(RecentFiles, { jobs: null, limit, hideTitle }))

describe('Recent files card limits', () => {
  it('bounds loaded results without changing the full file list', () => {
    data.files = Array.from({ length: 25 }, (_, i) => ({ path: `file-${i}`, modified: i, size: 1 }))
    const compact = render(5)
    expect((compact.match(/data-file=/g) ?? []).length).toBe(5)
    expect(compact).toContain('file-24')
    expect(compact).not.toContain('file-19')
    expect((render().match(/data-file=/g) ?? []).length).toBe(20)
    expect(data.files).toHaveLength(25)
  })

  it('caps reserved loading space to the requested row count and hides only the group title', () => {
    data.files = null
    expect(render(5, true)).toContain('min-height:260px')
    expect(render(5, true)).not.toContain('home.recent.title')
    expect(render(5, true)).toContain('home.recent.all')
    expect(render(20)).toContain('min-height:340px')
  })
})
