import { useState } from 'react'
import { usePrinter } from '../../state/printer'
import { useJobActive } from '../../state/job'
import { useHomedAxes } from '../control/common'
import { useResize } from '../../lib/resize'

/** What the Tune tools need to know before they move the printer, as Fluidd decides it. */
export function usePrinterFlags() {
  const printing = useJobActive()
  const idle = usePrinter((s) => s.status.idle_timeout?.state as string | undefined)
  const homedAxes = useHomedAxes()
  return {
    printing,
    /** A print, or commands still running (idle_timeout reports Printing while G-code executes). */
    busy: printing || idle === 'Printing',
    homed: ['x', 'y', 'z'].every((a) => homedAxes.includes(a)),
  }
}

/** An element's width, following resizes; 600 until measured. `now` measures it at once rather than at the first resize report. */
export function useWidth<T extends HTMLElement>(now = true) {
  const [width, setWidth] = useState(600)
  const ref = useResize<T>((el) => setWidth(el.clientWidth || 600), [now], now)
  return [ref, width] as const
}

/** A measured value in a tile, such as a mesh's range. */
export function Stat({ label, value, unit, hot }: { label: string; value: string; unit?: string; hot?: boolean }) {
  return (
    <div className={`tile ${hot ? 'hot' : ''}`}>
      <span className="section-label">{label}</span>
      <span className="v num">
        {unit == null ? (
          value
        ) : (
          <>
            {value} <small>{unit}</small>
          </>
        )}
      </span>
    </div>
  )
}
