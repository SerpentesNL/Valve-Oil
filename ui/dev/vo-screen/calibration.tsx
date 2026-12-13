import { Circle, LoaderCircle, SlidersHorizontal } from 'lucide-react'
import { Frame } from './main'

const steps = [
  ['Input shaper', 'Required'],
  ['Full bed leveling', 'Next after input shaper'],
  ['Print Z offset', 'Use Tune during a first-layer print'],
] as const

export function Calibration({ running = false, interrupted = false }: { running?: boolean; interrupted?: boolean } = {}) {
  const detail = interrupted
    ? 'Connection or Klipper restarted before the save was confirmed. Check the printer before manually running this step again.'
    : running
      ? 'Input shaper calibration is running. Keep clear of the printer.'
      : 'Turns off heaters, homes with G28, runs SHAPER_CALIBRATE, then saves without requesting a restart.'
  return (
    <Frame tab="calibration">
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 text-[20px] font-bold"><SlidersHorizontal size={22} /> Full calibration</div>
        <div className="mt-3 flex flex-col gap-2">
          {steps.map(([name, status], i) => (
            <div key={name} className={`card flex h-[58px] items-center gap-3 px-3! ${i === 0 ? 'shadow-[inset_0_0_0_1.5px_var(--accent)]!' : ''}`}>
              {i === 0 && running ? <LoaderCircle size={20} className="text-accent-ink" /> : <Circle size={18} className="text-ink-3" />}
              <div><div className="text-[16px] font-bold">{i + 1}. {name}</div><div className="text-[13px] text-ink-2">{status}</div></div>
            </div>
          ))}
        </div>
        <div className="mt-4 text-[13px] leading-snug text-ink-2">{detail}</div>
        <div className="mt-auto flex items-center justify-between gap-3">
          <span className="text-[12px] text-ink-3">Available only when Klipper is ready, no print or other operation runs, and heater targets are 0°C.</span>
          <button className={`btn btn-primary h-[48px] min-w-[220px] text-[15px]! ${running ? 'opacity-50' : ''}`}>{running ? 'Running…' : 'Run input shaper'}</button>
        </div>
      </div>
    </Frame>
  )
}
