// @vitest-environment happy-dom
// New macro and Organize keep showing as the printer's macro file comes and goes, as on a Klipper restart.
import { afterEach, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { printer } from '../../state/printer'
import { MacrosActions } from './Macros'
import { t } from '../../i18n'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

it('shows New macro only while the macro file is there, without failing as it comes and goes', () => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const objects = (list: string[]) => act(() => printer.set((s) => ({ ...s, objects: list })))
  objects([])
  act(() => root!.render(createElement(MacrosActions)))
  expect(host.textContent).not.toContain(t('control.macros.new'))
  objects(['vo_user_macros'])
  expect(host.textContent).toContain(t('control.macros.new'))
  objects([])
  expect(host.textContent).not.toContain(t('control.macros.new'))
  expect(host.textContent).toContain(t('control.macros.organize'))
})
