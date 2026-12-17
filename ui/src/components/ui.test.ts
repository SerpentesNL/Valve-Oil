import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../i18n', () => ({ t: (key: string) => key }))

import { Choices } from './ui'

describe('Choices', () => {
  it('marks the picked pill pressed and the rest not', () => {
    const html = renderToStaticMarkup(createElement(Choices<number>, { value: 10, options: [1, 10, 50].map((v) => ({ value: v, label: String(v) })), onChange: () => {} }))
    expect(html.match(/aria-pressed="[a-z]+">\d+/g)).toEqual(['aria-pressed="false">1', 'aria-pressed="true">10', 'aria-pressed="false">50'])
  })

  it('marks none pressed when nothing is picked', () => {
    const html = renderToStaticMarkup(createElement(Choices<string>, { value: null, options: [{ value: 'a', label: 'A' }], onChange: () => {} }))
    expect(html).toContain('aria-pressed="false"')
    expect(html).not.toContain('aria-pressed="true"')
  })
})
