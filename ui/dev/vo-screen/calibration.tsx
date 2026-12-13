import { Check, Layers, Move } from 'lucide-react'
import { SettingsFrame } from './system'

const examples = {
  ready: ['Full calibration', 'Fit a clean build plate and remove any prints or tools.', 'Start calibration'],
  shaper: ['Measuring vibrations', 'Keep clear of the toolhead.'],
  bed: ['Leveling the bed', 'Keep clear of the hot nozzle and moving parts.'],
  interrupted: ['Result unconfirmed', 'Check the saved mesh in the browser under Tune → Bed.', 'Start calibration'],
  done: ['Calibration complete', 'The printer saved the input shaper settings and bed mesh.', 'Done'],
} as const

// Still frames for the two running examples in the touchscreen gallery.
function Measurement({ bed }: { bed: boolean }) {
  const project = (x: number, y: number) => ({ x: 318 + (x - 0.5) * (460 - 120 * y), y: 220 - 162 * y })
  const point = (n: number) => {
    const row = Math.floor(n / 9)
    const col = row % 2 ? 8 - n % 9 : n % 9
    return project(col / 8, row / 8)
  }
  const { x, y } = bed ? point(40) : { x: 329, y: 184 }
  return <>
    <svg viewBox="0 0 636 242" className="w-full text-ink-2" aria-hidden>
      {bed ? <>
        <path d="M56 230 580 230 504 48 132 48Z" stroke="currentColor" fill="none" />
        {Array.from({ length: 9 }, (_, i) => <g key={i} stroke="currentColor" opacity=".4">
          <line x1={project(i / 8, 0).x} y1={220} x2={project(i / 8, 1).x} y2={58} />
          <line x1={project(0, i / 8).x} y1={project(0, i / 8).y} x2={project(1, i / 8).x} y2={project(1, i / 8).y} />
        </g>)}
        {Array.from({ length: 81 }, (_, i) => <circle key={i} cx={point(i).x} cy={point(i).y} r={i <= 40 ? 4 : 3}
          className={i <= 40 ? 'fill-good' : 'fill-current'} />)}
        <circle cx={x} cy={y} r="8" className="stroke-accent" strokeWidth="2" fill="none" />
      </> : <>
        <rect x="46" y="100" width="544" height="12" rx="5" fill="currentColor" />
        {[-1, 1].map(side => <g key={side} className="fill-accent">
          {Array.from({ length: 24 }, (_, i) => {
            const h = 6 + (29 + 19 * Math.cos((i - 1) * Math.PI / 6)) * (1 - i / 25)
            return <rect key={i} x={316 + side * (64 + i * 8)} y={106 - h} width="4" height={2 * h} rx="2" />
          })}
        </g>)}
        <path d="M148 201h340" stroke="currentColor" strokeWidth="4" />
      </>}
      <g transform={`translate(${x} ${y - 11}) scale(${bed ? 0.8 : 1.77})`}>
        <path d="M-9 -13H9L3 0H-3Z" className="fill-accent" />
        <rect x="-12" y="-20" width="24" height="8" rx="2" fill="currentColor" />
        <rect x="-20" y="-54" width="40" height="36" rx="6" className="fill-ink" />
        <rect x="-14" y="-50" width="28" height="24" rx="4" className="fill-surface" />
        <circle cy="-38" r="7" fill="currentColor" />
      </g>
    </svg>
    <strong className="text-center text-xl text-accent-ink">{bed ? '41 / 81' : 'X   53 Hz'}</strong>
  </>
}

export function Calibration({ step }: { step: keyof typeof examples }) {
  const [title, detail, action] = examples[step]
  if (step === 'shaper' || step === 'bed') {
    return <SettingsFrame pane="calibration">
      <section className="card flex flex-1 flex-col p-7!">
        <h2 className="m-0 flex items-center justify-between text-2xl font-bold">{title}
          <span className="text-lg text-accent-ink">{step === 'bed' ? 2 : 1} / 2</span>
        </h2>
        <Measurement bed={step === 'bed'} />
        <p className="m-0 mt-auto text-center text-lg text-ink-2">{detail}</p>
      </section>
    </SettingsFrame>
  }
  return (
    <SettingsFrame pane="calibration">
      <section className="card flex flex-1 flex-col p-7!">
        <h2 className="m-0 text-2xl font-bold">{title}</h2>
        <p className="mt-2 text-lg text-ink-2">{detail}</p>
        <div className="my-auto grid gap-3">
          {(['shaper', 'bed'] as const).map((op) => {
            const saved = step === 'done' || (op === 'shaper' && step === 'interrupted')
            const Icon = saved ? Check : op === 'shaper' ? Move : Layers
            return <div key={op} className="flex items-center gap-4 text-lg">
              <span className={`grid size-12 place-items-center rounded-full ${saved ? 'text-good bg-good/10' : 'bg-accent/10'}`}><Icon /></span>
              {op === 'shaper' ? 'Input shaper' : 'Bed leveling'}
              {saved && <span className="ml-auto text-good">Saved</span>}
            </div>
          })}
        </div>
        {action && <button className="btn btn-primary h-14 self-end px-8">{action}</button>}
      </section>
    </SettingsFrame>
  )
}
