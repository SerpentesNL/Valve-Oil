// Renders React into the test's document, for a test file that starts with `// @vitest-environment happy-dom`. Each
// render is unmounted after its test.
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach } from 'vitest'

declare global {
  // React warns about updates outside act() only where this is set.
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mounted = new Set<() => void>()
afterEach(() => mounted.forEach((unmount) => unmount()))

export function render(node: ReactNode) {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  act(() => root.render(node))
  const unmount = () => {
    mounted.delete(unmount)
    act(() => root.unmount())
    container.remove()
  }
  mounted.add(unmount)
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)), unmount }
}

/** The button whose text is this. */
export function button(container: ParentNode, text: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)
}

/** Clicks the element and lets the promises its handler starts settle. */
export async function click(el: HTMLElement) {
  await act(async () => el.click())
}

export { act }
