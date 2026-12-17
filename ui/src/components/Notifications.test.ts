import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const entry = (entry_id: string, url: unknown) => ({ entry_id, url, title: `Title ${entry_id}`, description: '', priority: 'normal', date: 1, dismissed: false, date_dismissed: null, dismiss_wake: null, source: 'moonraker', feed: 'valve-oil' })

const data = vi.hoisted(() => ({ entries: [] as unknown[] }))
vi.mock('../state/printer', () => ({
  client: { state: 'open', call: async () => ({ entries: data.entries }), on: () => {}, onState: () => {} },
  usePrinter: <S>(pick: (s: unknown) => S) => pick({ status: {}, server: null }),
}))
vi.mock('../lib/browser', () => ({ usePopup: () => ({ open: true, setOpen: () => {}, ref: { current: null } }) }))
vi.mock('./toast', () => ({ attempt: async () => undefined }))
vi.mock('../i18n', () => ({ t: (key: string) => key }))
vi.mock('../lib/format', () => ({ fmtAgo: () => 'ago' }))

data.entries = [
  entry('web', 'https://example.com/news'),
  entry('plain', 'http://example.com/plain'),
  entry('script', 'javascript:alert(1)'),
  entry('script-caps', ' JavaScript:alert(1)'),
  entry('data', 'data:text/html,<script>alert(1)</script>'),
  entry('relative', '/fluidd/'),
  entry('broken', 'not a url'),
  entry('number', 5),
]

const { NotificationsButton, parseAnnouncements } = await import('./Notifications')

describe('announcements', () => {
  it('keeps only http and https addresses as links', () => {
    const urls = Object.fromEntries(parseAnnouncements({ entries: data.entries }).map((a) => [a.entry_id, a.url]))
    expect(urls).toEqual({
      web: 'https://example.com/news',
      plain: 'http://example.com/plain',
      script: null,
      'script-caps': null,
      data: null,
      relative: null,
      broken: null,
      number: null,
    })
  })

  it('shows every announcement, with a More info link only for a web address', async () => {
    await Promise.resolve()
    const html = renderToStaticMarkup(createElement(NotificationsButton))
    for (const id of ['web', 'plain', 'script', 'script-caps', 'data', 'relative', 'broken', 'number']) expect(html).toContain(`Title ${id}`)
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])
    expect(hrefs.sort()).toEqual(['http://example.com/plain', 'https://example.com/news'])
  })

  it('reads a malformed list as empty and skips entries without an ID', () => {
    expect(parseAnnouncements(null)).toEqual([])
    expect(parseAnnouncements({ entries: 'x' })).toEqual([])
    expect(parseAnnouncements({ entries: [null, { url: 'https://example.com' }] })).toEqual([])
  })
})
