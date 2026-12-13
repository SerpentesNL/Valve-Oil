import { SettingsFrame } from './system'

const steps = ['Input shaper', 'Bed leveling', 'First layer']
const examples = {
  shaper: [0, 'Clear the bed. The printer will measure vibrations on both axes.', 'Measure vibrations'],
  bed: [1, 'Fit a clean build plate and remove any prints or tools.', 'Level bed'],
  running: [1, 'Leveling the bed. Keep clear of the hot nozzle and moving parts.'],
  interrupted: [1, 'Connection lost. Check the new mesh in the web interface under Tune → Bed.', 'Mesh checked'],
  print: [2, 'Print a first-layer test. Adjust Z in Tune until the lines touch without ridges.', 'Choose file'],
} as const

export function Calibration({ step }: { step: keyof typeof examples }) {
  const [current, detail, action] = examples[step]
  return (
    <SettingsFrame pane="calibration">
      {steps.map((title, index) => (
        <section key={title} className={`card flex flex-col justify-center gap-3 p-5 ${index === current ? 'flex-1' : 'h-20'}`}>
          <div className="flex items-center justify-between font-bold">
            <span className={index === current ? 'text-accent-ink' : 'text-ink-2'}>{index + 1}. {title}</span>
            {index < current && <span className="text-ink-2">Saved</span>}
          </div>
          {index === current && <>
            <div className="text-ink-2">{detail}</div>
            <div className="flex justify-end gap-3">
              {step === 'bed' && <button className="btn">Measure again</button>}
              {step === 'print' && <button className="btn">Start over</button>}
              {step === 'interrupted' && <button className="btn">Level again</button>}
              {action && <button className="btn btn-primary h-14">{action}</button>}
            </div>
          </>}
        </section>
      ))}
    </SettingsFrame>
  )
}
