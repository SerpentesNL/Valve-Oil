import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../i18n', () => ({ t: (key: string) => key }))

import { Toasts, toast } from './toast'

const render = () => renderToStaticMarkup(createElement(Toasts))

describe('toasts', () => {
  afterEach(() => {
    vi.runAllTimers()
    vi.useRealTimers()
  })

  it('keeps one polite live region mounted, with errors in it read as alerts', () => {
    vi.useFakeTimers()
    // Mounted before any toast, so a screen reader is already watching it.
    expect(render()).toMatch(/^<div [^>]*aria-live="polite"[^>]*><\/div>$/)
    toast('Saved')
    toast('Failed', 'error')
    const html = render()
    expect(html.match(/aria-live=/g)).toHaveLength(1)
    expect(html).toMatch(/<div class="[^"]*" style="[^"]*" aria-atomic="true">.*Saved/)
    expect(html).toMatch(/role="alert" aria-atomic="true">.*Failed/)
    expect(html.match(/role=/g)).toHaveLength(1)
  })
})
