import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../control/Macros', () => ({}))
vi.mock('../ui', () => ({}))
vi.mock('../../i18n', () => ({ t: (key: string) => key }))
vi.mock('../../i18n/rich', () => ({ tr: (key: string) => key }))

import { JogWheel } from './Deck'

type Part = ReactElement<{ className?: string; children?: ReactNode; onKeyDown: (e: { key: string; preventDefault: () => void }) => void; 'aria-disabled'?: boolean }>

/** The jog wheel's part with this class, found in the elements JogWheel returns. */
function part(node: ReactNode, cls: string): Part | undefined {
  if (Array.isArray(node)) return node.map((n) => part(n, cls)).find(Boolean)
  if (!isValidElement(node)) return undefined
  const el = node as Part
  if (el.props.className?.split(' ').includes(cls)) return el
  return part(el.props.children, cls)
}

const wheel = (canHome: boolean, onHome: () => void) => JogWheel({ small: 1, big: 10, canX: true, canY: true, canHome, onJog: () => {}, onHome })

const press = (el: Part, key: string) => {
  const preventDefault = vi.fn()
  el.props.onKeyDown({ key, preventDefault })
  return preventDefault
}

describe('jog wheel home button', () => {
  it('homes on Enter and on Space, without Space scrolling the page', () => {
    const onHome = vi.fn()
    const home = part(wheel(true, onHome), 'jw-home')!
    expect(press(home, 'Enter')).toHaveBeenCalled()
    expect(press(home, ' ')).toHaveBeenCalled()
    expect(onHome).toHaveBeenCalledTimes(2)
    expect(press(home, 'a')).not.toHaveBeenCalled()
    expect(onHome).toHaveBeenCalledTimes(2)
  })

  it('does nothing while homing is unavailable, and says so', () => {
    const onHome = vi.fn()
    const home = part(wheel(false, onHome), 'jw-home')!
    press(home, 'Enter')
    press(home, ' ')
    expect(onHome).not.toHaveBeenCalled()
    expect(home.props['aria-disabled']).toBe(true)
  })

  it('jogs from a segment on Space as on Enter', () => {
    const onJog = vi.fn()
    const seg = part(JogWheel({ small: 1, big: 10, canX: true, canY: true, canHome: true, onJog, onHome: () => {} }), 'jw-seg')!
    press(seg, ' ')
    press(seg, 'Enter')
    expect(onJog).toHaveBeenCalledTimes(2)
  })
})
