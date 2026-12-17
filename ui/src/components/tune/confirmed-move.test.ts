// A tool's command after its confirm reads the printer as it is when the operator confirms, not when the dialog opened.
import { afterEach, expect, it, vi } from 'vitest'
import { answering, stubPage } from '../../state/test-page'

async function load() {
  stubPage(answering(new Error('offline')))
  const { printer } = await import('../../state/printer')
  const { confirmedMove } = await import('./common')
  const set = (print: string, homed: string, klippy = 'ready') =>
    printer.set((s) => ({ ...s, conn: 'open', klippy, status: { print_stats: { state: print }, idle_timeout: { state: 'Idle' }, toolhead: { homed_axes: homed } } }) as typeof s)
  // The confirm stays open until `answer` is called.
  const dialog = () => {
    let answer!: (ok: boolean) => void
    const confirmed = new Promise<boolean>((resolve) => (answer = resolve))
    return { confirmed, answer }
  }
  return { confirmedMove, set, dialog }
}

afterEach(() => vi.unstubAllGlobals())

it('sends nothing when a print starts while the confirm is open', async () => {
  const { confirmedMove, set, dialog } = await load()
  set('standby', '')
  const d = dialog()
  const script = confirmedMove(d.confirmed, 'VO_PHASE_CORRECTION_CALIBRATE')
  set('printing', 'xyz')
  d.answer(true)
  expect(await script).toBeNull()
})

it('sends nothing when a paused print or a lost Klipper is there when the operator confirms', async () => {
  const { confirmedMove, set, dialog } = await load()
  set('standby', '')
  const paused = dialog()
  const first = confirmedMove(paused.confirmed, 'AXES_SHAPER_CALIBRATION')
  set('paused', 'xyz')
  paused.answer(true)
  expect(await first).toBeNull()

  set('standby', '')
  const lost = dialog()
  const second = confirmedMove(lost.confirmed, 'AXES_SHAPER_CALIBRATION')
  set('standby', '', 'shutdown')
  lost.answer(true)
  expect(await second).toBeNull()
})

it('homes first only when the printer is unhomed as the operator confirms', async () => {
  const { confirmedMove, set, dialog } = await load()
  set('standby', 'xyz')
  const lostHome = dialog()
  const first = confirmedMove(lostHome.confirmed, 'VO_PHASE_CORRECTION_VERIFY')
  set('standby', '')
  lostHome.answer(true)
  expect(await first).toBe('G28\nVO_PHASE_CORRECTION_VERIFY')

  const homedSince = dialog()
  const second = confirmedMove(homedSince.confirmed, 'VO_PHASE_CORRECTION_VERIFY')
  set('standby', 'xyz')
  homedSince.answer(true)
  expect(await second).toBe('VO_PHASE_CORRECTION_VERIFY')
})

it('sends nothing when the operator cancels', async () => {
  const { confirmedMove, set, dialog } = await load()
  set('standby', 'xyz')
  const d = dialog()
  const script = confirmedMove(d.confirmed, 'VO_PHASE_CORRECTION_VERIFY')
  d.answer(false)
  expect(await script).toBeNull()
})
