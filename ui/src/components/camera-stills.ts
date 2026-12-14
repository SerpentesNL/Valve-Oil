// An adaptive camera's stills (mjpegstreamer-adaptive), as Fluidd shows one: snapshots at the camera's FPS target
// rather than its stream. Home, Tune, and Settings → Cameras show them.
import { useEffect, useState } from 'react'
import { startSnapshots } from './settings/snapshots'
import { usePageVisible } from './visibility'

/** Long enough that the preview shows one still: a day. */
const ONE_STILL_MS = 86_400_000

/** How often stills are asked for at an FPS target, at most 30 a second. Without a target, one still. */
export const stillEveryMs = (fps: number | undefined) => (fps != null && fps > 0 ? Math.max(1000 / Math.min(fps, 30), 33) : ONE_STILL_MS)

/** Stills from a snapshot address (startSnapshots), none while the tab is hidden. A still that doesn't load says so
 * until one does. */
export function useSnapshots(url: string | null, everyMs: number): { src: string | null; failed: boolean } {
  const shown = usePageVisible()
  const [frame, setFrame] = useState<{ url: string | null; src: string | null; failed: boolean }>({ url, src: null, failed: false })
  useEffect(() => {
    if (!url || !shown) return
    return startSnapshots(
      url,
      everyMs,
      (src) => setFrame({ url, src, failed: false }),
      () => setFrame((f) => ({ url, src: f.url === url ? f.src : null, failed: true })),
    )
  }, [url, everyMs, shown])
  return frame.url === url ? { src: frame.src, failed: frame.failed } : { src: null, failed: false }
}
