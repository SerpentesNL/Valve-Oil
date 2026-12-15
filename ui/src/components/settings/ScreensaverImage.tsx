import { useEffect, useRef, useState } from 'react'
import { Dialog, Notice, Spinner } from '../ui'
import { errorText } from '../../lib/browser'
import { clampCenter, cropRect, cropScale, IMAGE_HEIGHT, IMAGE_WIDTH, MAX_ZOOM, renderCrop, saveScreensaverImage, type Point } from '../../state/screensaver-image'
import { t } from '../../i18n'

// Cropping a picture for the VO screen's Custom image screensaver: the picture under a frame of the screen's shape,
// dragged to place it and zoomed with the slider or the mouse wheel, then saved at the screen's size
// (state/screensaver-image.ts).

const SCREEN = { width: IMAGE_WIDTH, height: IMAGE_HEIGHT }

type Picture = { img: HTMLImageElement; url: string; width: number; height: number }

/** Reads a file the operator chose as a picture: null while it loads, or an error when the browser can't show it. */
function usePicture(file: File): { picture: Picture | null; error: string | null } {
  const [state, setState] = useState<{ picture: Picture | null; error: string | null }>({ picture: null, error: null })
  useEffect(() => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    let live = true
    img.onload = () => live && setState({ picture: { img, url, width: img.naturalWidth, height: img.naturalHeight }, error: null })
    img.onerror = () => live && setState({ picture: null, error: t('settings.touchscreen.image_crop.not_picture') })
    img.src = url
    return () => {
      live = false
      URL.revokeObjectURL(url)
    }
  }, [file])
  return state
}

function Cropper({ file, onSaved, onClose }: { file: File; onSaved: () => void; onClose: () => void }) {
  const { picture, error } = usePicture(file)
  const [zoom, setZoom] = useState(1)
  const [center, setCenter] = useState<Point | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const drag = useRef<{ id: number; x: number; y: number; from: Point } | null>(null)

  useEffect(() => {
    const el = frame.current
    if (!el) return
    const watch = new ResizeObserver(() => setWidth(el.clientWidth))
    watch.observe(el)
    setWidth(el.clientWidth)
    return () => watch.disconnect()
  }, [picture])

  const at: Point | null = picture && (center ?? { x: picture.width / 2, y: picture.height / 2 })
  const shown = { width, height: (width * IMAGE_HEIGHT) / IMAGE_WIDTH }
  const scale = picture && width ? cropScale(picture, shown, zoom) : 0

  const zoomTo = (z: number) => {
    const next = Math.min(MAX_ZOOM, Math.max(1, z))
    setZoom(next)
    if (picture && at) setCenter(clampCenter(picture, SCREEN, next, at))
  }

  // The wheel zooms. React's wheel handler can't stop the page scrolling, so it's a listener of its own.
  const wheel = useRef(zoomTo)
  wheel.current = zoomTo
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      wheel.current(zoomRef.current * Math.exp(-e.deltaY * 0.0015))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [picture])

  async function save() {
    if (!picture || !at) return
    setSaving(true)
    setFailed(null)
    try {
      await saveScreensaverImage(await renderCrop(picture.img, cropRect(picture, SCREEN, zoom, at)))
      onSaved()
      onClose()
    } catch (e) {
      setFailed(t('settings.touchscreen.image_crop.failed', { error: errorText(e) }))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      size="wide"
      onClose={onClose}
      title={t('settings.touchscreen.image_crop.title')}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" disabled={!picture || saving} onClick={() => void save()}>
            {saving && <Spinner size={13} />}
            {t('common.save')}
          </button>
        </>
      }
    >
      {error ? (
        <Notice tone="bad">{error}</Notice>
      ) : (
        <div className="grid gap-3">
          <div
            ref={frame}
            className="relative aspect-[5/3] w-full cursor-grab touch-none overflow-hidden rounded-lg bg-black select-none active:cursor-grabbing"
            onPointerDown={(e) => {
              if (!at) return
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: at }
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (!d || d.id !== e.pointerId || !picture || !scale) return
              setCenter(clampCenter(picture, SCREEN, zoom, { x: d.from.x - (e.clientX - d.x) / scale, y: d.from.y - (e.clientY - d.y) / scale }))
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            {picture && at && scale > 0 ? (
              <img
                src={picture.url}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none"
                style={{ width: picture.width * scale, height: picture.height * scale, left: shown.width / 2 - at.x * scale, top: shown.height / 2 - at.y * scale }}
              />
            ) : (
              <div className="absolute inset-0 grid place-items-center">
                <Spinner size={18} />
              </div>
            )}
          </div>
          <label className="flex items-center gap-3">
            <span className="text-ink-2">{t('settings.touchscreen.image_crop.zoom')}</span>
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} disabled={!picture} onChange={(e) => zoomTo(Number(e.target.value))} className="h-[34px] flex-1 accent-[var(--accent)]" />
          </label>
          <div className="text-[12.5px] text-ink-3">{t('settings.touchscreen.image_crop.hint')}</div>
          {failed && <Notice tone="bad">{failed}</Notice>}
        </div>
      )}
    </Dialog>
  )
}

/**
 * The button that picks a picture for the Custom image screensaver and the crop that follows. `onSaved` runs once the
 * printer has the picture.
 */
export function useScreensaverImagePicker(onSaved: () => void) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const element = (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          // Cleared so choosing the same file again opens the crop again.
          e.target.value = ''
          if (f) setFile(f)
        }}
      />
      {file && <Cropper key={`${file.name}:${file.lastModified}:${file.size}`} file={file} onSaved={onSaved} onClose={() => setFile(null)} />}
    </>
  )
  return { choose: () => input.current?.click(), element }
}
