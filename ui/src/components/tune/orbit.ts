// The orbit projection the 3D charts share (the bed mesh's surface and phase correction's vibration landscape): a point
// in a box normalised to about ±0.5, turned by azimuth and tilted by elevation, with a little perspective, and the
// canvas drawing, turning, zooming, and theme redraws both use.
import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react'

export type OrbitView = { az: number; el: number; zoom: number }
export type Projected = { sx: number; sy: number; depth: number }

/** A normalised point (xn, yn across, zn up) on a canvas of the given size. */
export function orbitProject(xn: number, yn: number, zn: number, view: OrbitView, width: number, height: number): Projected {
  const a = (view.az * Math.PI) / 180
  const e = (view.el * Math.PI) / 180
  const x1 = xn * Math.cos(a) - yn * Math.sin(a)
  const y1 = xn * Math.sin(a) + yn * Math.cos(a)
  const up = zn * Math.cos(e) + y1 * Math.sin(e)
  const depth = zn * Math.sin(e) - y1 * Math.cos(e)
  // A little perspective, so the box doesn't look inside out.
  const p = 3.2 / (3.2 - depth)
  // Fits the box's bounding sphere, so it stays the same size as it turns, with room for the axis labels.
  const scale = ((Math.min(width, height * 1.3) - 56) / 2 / 0.86) * view.zoom * p
  return { sx: width / 2 + x1 * scale, sy: height / 2 + 6 - up * scale, depth }
}

type Point = { sx: number; sy: number }

/** A line from a to b in the current stroke style. */
export function seg(ctx: CanvasRenderingContext2D, a: Point, b: Point) {
  ctx.beginPath()
  ctx.moveTo(a.sx, a.sy)
  ctx.lineTo(b.sx, b.sy)
  ctx.stroke()
}

/** A closed path through the points, to fill or stroke. */
export function shape(ctx: CanvasRenderingContext2D, pts: Point[]) {
  ctx.beginPath()
  pts.forEach((p, i) => (i ? ctx.lineTo(p.sx, p.sy) : ctx.moveTo(p.sx, p.sy)))
  ctx.closePath()
}

/** Sizes a canvas's backing store for the device pixel ratio, only when it changes: a reassignment clears and reallocates it. */
export function sizeCanvas(c: HTMLCanvasElement, width: number, height: number, dpr: number) {
  const W = Math.max(1, Math.round(width * dpr))
  const H = Math.max(1, Math.round(height * dpr))
  if (c.width !== W) c.width = W
  if (c.height !== H) c.height = H
}

/** Turns the view by a drag's step from the last point `d` to the pointer, which becomes the last point. */
export function dragTurn(d: { x: number; y: number }, e: { clientX: number; clientY: number }, setView: Dispatch<SetStateAction<OrbitView>>) {
  const dx = e.clientX - d.x
  const dy = e.clientY - d.y
  d.x = e.clientX
  d.y = e.clientY
  setView((v) => ({ ...v, az: v.az + dx * 0.45, el: Math.min(89, Math.max(5, v.el + dy * 0.35)) }))
}

/** Calls `fn`, as first given, whenever the theme's class on the page changes the colours. */
export function useThemeChange(fn: () => void) {
  useEffect(() => {
    const mo = new MutationObserver(fn)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
    // fn as first given, as above. Callers pass a new function each render that does the same thing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/** Zoom with the wheel; React's onWheel is passive, so it can't stop the page scrolling. */
export function useWheelZoom(canvas: RefObject<HTMLCanvasElement | null>, setView: Dispatch<SetStateAction<OrbitView>>) {
  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setView((v) => ({ ...v, zoom: Math.min(3, Math.max(0.5, v.zoom * Math.exp(-e.deltaY * 0.0015))) }))
    }
    c.addEventListener('wheel', onWheel, { passive: false })
    return () => c.removeEventListener('wheel', onWheel)
  }, [canvas, setView])
}
