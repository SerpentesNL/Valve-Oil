import { useEffect, useRef, type DependencyList } from 'react'

/**
 * Calls `onSize` with the element and its content box whenever the element changes size. `now` also calls it at once,
 * with no box, rather than waiting for the first report; `deps` observe again, for an element that comes and goes.
 */
export function useResize<T extends Element>(onSize: (el: T, box: DOMRectReadOnly | null) => void, deps: DependencyList = [], now = false) {
  const ref = useRef<T>(null)
  const latest = useRef(onSize)
  latest.current = onSize
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => latest.current(el, e.contentRect))
    ro.observe(el)
    if (now) latest.current(el, null)
    return () => ro.disconnect()
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return ref
}
