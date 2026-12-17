// Valve Oil's Klipper: the status service's klipper block (rust/vo-services/src/status/klipper.rs), read from the
// launcher's record of the last start, and the printer warning when the files no longer match what was installed.
//
// Pick the state with `--klipper <state>`, or change it at runtime with `VO_KLIPPER_STATE NAME=<state>`:
//   ok        Valve Oil's Klipper matches what was installed (the default)
//   changed   QIDI's firmware changed since Valve Oil's Klipper was installed, with the printer warning

const VERSION = 'v0.14.0-vo1'
const PROBLEM = "QIDI's firmware changed since Valve Oil's Klipper was installed."
const STATES = ['ok', 'changed']

export function install(fake) {
  const k = { state: 'ok', problem: null }

  function apply(name) {
    if (!STATES.includes(name)) name = 'ok'
    Object.assign(k, { state: name, problem: name === 'changed' ? PROBLEM : null })
    publish()
  }

  function warnings(list) {
    const kept = list.filter((w) => w.id !== 'vo_klipper_changed')
    if (!k.problem) return kept
    return [
      ...kept,
      {
        id: 'vo_klipper_changed',
        level: 'warning',
        title: "Valve Oil's Klipper doesn't match what was installed.",
        message: `${k.problem} Install Valve Oil again to put it back.`,
      },
    ]
  }

  function publish() {
    fake.set('vo_printer_warnings', { warnings: warnings(fake.state.status.vo_printer_warnings?.warnings ?? []) })
  }

  fake.voStatus((body) => {
    body.klipper = { version: VERSION, problem: k.problem }
  })

  // Each scenario writes the status afresh, its own warnings with it; this warning is added back.
  fake.status((st) => {
    st.vo_printer_warnings = { warnings: warnings(st.vo_printer_warnings?.warnings ?? []) }
  })

  fake.scenarioCommand('VO_KLIPPER_STATE', `Fake: set Valve Oil's Klipper's state (NAME=${STATES.join('|')})`, 'ok', (name) => (apply(name), `Valve Oil's Klipper: ${k.state}`))

  apply(fake.args.klipper ?? 'ok')
}
