// The Printer screen: the printer's touchscreen in a window over any page, opened from the top bar. Dragged by its title
// bar and resized from its corner with the screen's shape kept, as the SSH console's pop-out; a sheet along the bottom
// on a phone.
import { useRef } from 'react'
import { Lock, LockOpen, Maximize, MonitorSmartphone, X } from 'lucide-react'
import { useMedia } from '../../lib/browser'
import { useStore } from '../../lib/store'
import { t } from '../../i18n'
import { SCREEN_RATIO, ScreenView, useScreenControl } from './ScreenView'
import { useWindowDrag, WindowButton } from './floating-window'
import { screenWindow, setScreenGeometry, setScreenPopped, type ScreenWindowGeometry } from './screen-window'
import './system.css'

const TOP = 60
const HEAD = 41
const MIN_W = 280

export default function ScreenWindowHost() {
  const popped = useStore(screenWindow, (s) => s.popped)
  return popped ? <ScreenWindow /> : null
}

function ScreenWindow() {
  const g = useStore(screenWindow, (s) => s.geometry)
  const phone = useMedia('(max-width: 767px)')
  const { control, touch, setTouch, toggle } = useScreenControl()
  const view = useRef<HTMLDivElement>(null)
  const handlers = useWindowDrag<'move' | 'size', ScreenWindowGeometry>('.vo-screen-window', phone, {
    start: (_, rect) => ({ x: rect.left, y: rect.top, w: rect.width }),
    // The corner follows whichever of the pointer's moves makes the window bigger, so the shape stays the screen's.
    move: (kind, start, dx, dy) => setScreenGeometry(kind === 'move' ? { x: start.x + dx, y: start.y + dy } : { w: Math.max(MIN_W, start.w + Math.max(dx, dy * SCREEN_RATIO)) }, false),
    end: () => setScreenGeometry({}),
  })

  // Kept on the page: no wider than the page or tall enough to run off the bottom, with its title bar in reach.
  const vw = window.innerWidth
  const vh = window.innerHeight
  const w = Math.max(MIN_W, Math.min(g.w, vw, (vh - TOP - HEAD) * SCREEN_RATIO))
  const style: React.CSSProperties = phone
    ? {}
    : {
        left: Math.min(Math.max(0, g.x), vw - w),
        top: Math.min(Math.max(TOP, g.y), Math.max(TOP, vh - HEAD - w / SCREEN_RATIO)),
        width: w,
      }

  return (
    <div className={`vo-screen-window ${phone ? 'sheet' : ''}`} style={style} role="dialog" aria-label={t('system.screen.title')}>
      <div className="vo-screen-window__head" {...handlers('move')}>
        <MonitorSmartphone size={15} className="flex-none text-accent-ink" />
        <b className="truncate text-[13px]">{t('system.screen.title')}</b>
        <div className="flex-1" />
        <WindowButton label={control ? t('system.screen.control_on') : t('system.screen.view_only')} icon={control ? <LockOpen size={14} /> : <Lock size={14} />} onClick={toggle} on={control} pressed={control} disabled={!touch && !control} />
        <WindowButton label={t('system.screen.full_screen')} icon={<Maximize size={14} />} onClick={() => view.current?.requestFullscreen?.()} />
        <WindowButton label={t('common.close')} icon={<X size={14} />} onClick={() => setScreenPopped(false)} />
      </div>
      <ScreenView ref={view} control={control} onTouch={setTouch} />
      {!phone && <div className="vo-screen-window__resize" {...handlers('size')} />}
    </div>
  )
}
