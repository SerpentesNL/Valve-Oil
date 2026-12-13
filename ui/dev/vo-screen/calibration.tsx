import { Check, Layers, Move } from 'lucide-react'
import { SettingsFrame } from './system'

const examples = {
  ready: ['Full calibration', 'Fit a clean build plate and remove any prints or tools.', 'Start calibration'],
  shaper: ['Measuring vibrations', 'Keep clear of the toolhead.'],
  bed: ['Leveling the bed', 'Keep clear of the hot nozzle and moving parts.'],
  interrupted: ['Result unconfirmed', 'Check the saved mesh in the browser under Tune → Bed.', 'Start calibration'],
  done: ['Calibration complete', 'The printer saved the input shaper settings and bed mesh.', 'Done'],
} as const

export function Calibration({ step }: { step: keyof typeof examples }) {
  const [title, detail, action] = examples[step]
  return (
    <SettingsFrame pane="calibration">
      <section className="card flex flex-1 flex-col p-7!">
        <h2 className="m-0 text-2xl font-bold">{title}</h2>
        <p className="mt-2 text-lg text-ink-2">{detail}</p>
        <div className="my-auto grid gap-3">
          {(['shaper', 'bed'] as const).map((op) => {
            const saved = step === 'done' || (op === 'shaper' && (step === 'bed' || step === 'interrupted'))
            const Icon = saved ? Check : op === 'shaper' ? Move : Layers
            return <div key={op} className={`flex items-center gap-4 text-lg ${step === op ? 'text-accent-ink' : ''}`}>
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
