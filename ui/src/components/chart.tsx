// What the app's charts share: their axis labels, where a readout goes beside the pointer, and the pointer's place.
// The readout itself is ui.tsx's ChartTip.
import type { SVGProps } from 'react'

/** The pointer's x across the chart it moves over. */
export const pointerX = (e: { clientX: number; currentTarget: Element }) => e.clientX - e.currentTarget.getBoundingClientRect().left

/** An axis's tick or title, in the charts' small grey figures. */
export const AxisText = (props: SVGProps<SVGTextElement>) => <text fontSize={10.5} fill="var(--ink-3)" className="num" {...props} />

/** Where a readout beside `x` goes: right of it in the chart's left half, left of it in the right half. */
export const beside = (x: number, width: number) => (x > width / 2 ? { right: width - x + 12 } : { left: x + 12 })
