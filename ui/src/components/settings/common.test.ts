// @vitest-environment happy-dom
// TextField keeps what's typed until the saved value changes, and a new saved value replaces it at once.
import { afterEach, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { TextField } from './common'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const saved: string[] = []
  const render = (value: string) => act(() => root!.render(createElement(TextField, { value, onSave: (v: string) => saved.push(v) })))
  const input = () => host.querySelector('input')!
  const type = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), text)
      input().dispatchEvent(new Event('input', { bubbles: true }))
    })
  return { render, input, type, saved }
}

it('keeps what is typed while the saved value stays the same', () => {
  const f = mount()
  f.render('printer')
  f.type('printer-2')
  f.render('printer')
  expect(f.input().value).toBe('printer-2')
  expect(f.saved).toEqual([])
})

it('replaces what is typed when the saved value changes', () => {
  const f = mount()
  f.render('printer')
  f.type('printer-2')
  f.render('workshop')
  expect(f.input().value).toBe('workshop')
  // And typing goes on from there.
  f.type('workshop-1')
  f.render('workshop')
  expect(f.input().value).toBe('workshop-1')
})
