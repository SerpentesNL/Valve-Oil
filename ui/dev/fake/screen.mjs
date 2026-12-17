// The touchscreen: the status service's screen block and POST api/screen (rust/vo-services/src/status/screen.rs), which
// runs the installer's screen mode as a job to start the VO screen again after it fell back.
//
// Pick the state with `--screen <state>`, or change it at runtime with `VO_SCREEN_STATE NAME=<state>`:
//   vo             the VO screen running (the default)
//   fallback       the fallback screen up because the VO screen kept stopping, with its last error
//   unsupported    the same, because the VO screen doesn't support the panel
//   not-installed  QIDI's app running, the VO screen not installed, as partway through an install
//   retry-fails    the fallback screen up; the next Try again fails, and the fallback screen comes back
//   absent         a status service without the screen block
// Try again runs for 3 seconds and is refused during a print.

const STATES = ['vo', 'fallback', 'unsupported', 'not-installed', 'retry-fails', 'absent']
const ERRORS = {
  failed: "ConnectionRefusedError: [Errno 111] Connection refused: '/home/qidi/printer_data/comms/moonraker.sock'",
  unsupported_panel: 'the panel is 1024x600, which the VO screen has no layout for',
}

export function install(fake) {
  const sc = { state: 'vo', running: 'valve_oil', installed: true, fallback: null, fails: false, absent: false, job: null }

  const fellBack = (reason, minutesAgo = 0) => ({ reason, error: ERRORS[reason], at: new Date(Date.now() - minutesAgo * 60 * 1000).toISOString() })

  function apply(name) {
    if (!STATES.includes(name)) name = 'vo'
    Object.assign(sc, { state: name, running: 'valve_oil', installed: true, fallback: null, fails: name === 'retry-fails', absent: name === 'absent', job: null })
    if (name === 'not-installed') Object.assign(sc, { running: 'qidi', installed: false })
    if (name === 'fallback' || name === 'retry-fails') Object.assign(sc, { running: 'fallback', fallback: fellBack('failed', 20) })
    if (name === 'unsupported') Object.assign(sc, { running: 'fallback', fallback: fellBack('unsupported_panel', 20) })
  }

  const { printing } = fake
  const retrying = () => sc.job?.state === 'running'

  function blockers() {
    const out = []
    if (printing()) out.push({ code: 'printing', message: 'a print is running, paused, or starting' })
    if (retrying()) out.push({ code: 'run_in_progress', message: 'another update is still running' })
    if (!sc.installed) out.push({ code: 'vo_screen_unavailable', message: "the VO screen isn't installed; run the Valve Oil installer" })
    return out
  }

  function block() {
    const blocked = blockers()
    return {
      installed: sc.installed,
      running: retrying() ? null : sc.running,
      fallback: sc.fallback,
      retry: { allowed: blocked.length === 0, blocked_by: blocked },
    }
  }

  const jobBody = () => ({ ...sc.job, log: [...sc.job.log], message: sc.job.log.at(-1) ?? '', run_id: null })

  function retry() {
    const started = new Date().toISOString()
    sc.job = { id: `screen-${Date.now()}`, kind: 'screen', state: 'running', started_at: started, finished_at: null, log: [] }
    // Nothing to do with the VO screen already running and no fallback.
    const already = sc.running === 'valve_oil' && !sc.fallback
    setTimeout(() => {
      if (sc.fails) {
        sc.fails = false
        Object.assign(sc, { running: 'fallback', fallback: fellBack('failed') })
        sc.job.log.push('Could not start vo-screen.service.')
        Object.assign(sc.job, { state: 'failed', finished_at: new Date().toISOString() })
        return
      }
      Object.assign(sc, { running: 'valve_oil', fallback: null })
      sc.job.log.push(already ? 'The VO screen is already running.' : 'The touchscreen shows the VO screen.')
      Object.assign(sc.job, { state: 'succeeded', finished_at: new Date().toISOString() })
    }, already ? 300 : 3000)
  }

  const send = fake.json

  fake.voStatus((body) => {
    if (sc.absent) return
    body.screen = block()
    // The retry's job is the service's last job while it is the newest.
    if (sc.job && (!body.job || (body.job.started_at ?? '') <= sc.job.started_at)) body.job = jobBody()
    if (retrying()) body.busy = true
  })

  fake.http(async (req, res, path) => {
    if (path !== '/vo-status/api/screen' || sc.absent) return false
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' })
    if (req.headers['x-valve-oil'] !== 'status') return send(res, 403, { error: 'Missing X-Valve-Oil header.' })
    const body = await fake.jsonBody(req, res)
    if (body === undefined) return true
    if (!['ui', 'screen', undefined].includes(body.source) || Object.keys(body).some((key) => key !== 'source'))
      return send(res, 400, { error: 'Expected {} or {"source": "ui"} or {"source": "screen"}.' })
    await fake.sleep(300)
    const blocked = blockers()
    if (blocked.length) return send(res, 409, { error: `The VO screen can't be started again now: ${blocked.map((b) => b.message).join('; ')}.`, blocked_by: blocked })
    retry()
    return send(res, 202, { job: jobBody() })
  })

  fake.scenarioCommand('VO_SCREEN_STATE', `Fake: set the touchscreen's state (NAME=${STATES.join('|')})`, 'vo', (name) => (apply(name), `Touchscreen: ${sc.state}`))

  apply(fake.args.screen ?? 'vo')
}
