import { SettingsFrame } from './system'

const steps = ['Input shaper', 'Phase correction', 'Full bed mesh', 'Print Z offset']
const examples = {
  shaper: [0, ['Not calibrated', 'Not calibrated', 'Not run here', 'Run full bed mesh first.'], 'Shakes the toolhead along X and then Y, measures how the printer resonates, and saves the input shaper that cancels it. Takes about 5 minutes.', 'Calibrate input shaper'],
  running: [0, ['Measuring resonance…', 'Not calibrated', 'Not run here', 'Run full bed mesh first.'], 'Shakes the toolhead along X and then Y, measures how the printer resonates, and saves the input shaper that cancels it. Takes about 5 minutes.', null],
  bed: [2, ['Done', 'Done', 'Not run here', 'Run full bed mesh first.'], 'Levels the bed with Z tilt. Takes a full bed mesh and saves it as a bed profile named "default". Takes about 7 minutes. Run input shaper and phase correction first.', 'Run full bed mesh'],
  interrupted: [2, ['Done', 'Done', 'Not confirmed', 'Run full bed mesh first.'], 'Connection was lost. Check the saved mesh in Valve Oil UI before confirming the bed result.', 'I checked the saved mesh'],
  print: [3, ['Done', 'Done', 'Done', 'Adjust in Print → Tune during a print'], "Start a print and watch the first layer. If it's too high or too low, adjust Z offset in Print → Tune while it prints. The printer keeps the new offset when the print ends.", null],
} as const

export function Calibration({ step }: { step: keyof typeof examples }) {
  const [current, statuses, detail, action] = examples[step]
  return (
    <SettingsFrame pane="calibration">
      {steps.map((title, index) => (
        <div key={title} className="card flex h-[50px] flex-col justify-center px-3.5!">
          <div className="text-[16px] font-bold">{index + 1}. {title}</div>
          <div className={`text-[13px] ${statuses[index] === 'Done' ? 'text-good' : index === current ? 'text-accent-ink' : 'text-ink-2'}`}>{statuses[index]}</div>
        </div>
      ))}
      <div className="text-[13px] leading-snug text-ink-2">{detail}</div>
      {action && <button className="btn btn-primary mt-auto ml-auto h-12 w-[260px] text-[15px]!">{action}</button>}
    </SettingsFrame>
  )
}
