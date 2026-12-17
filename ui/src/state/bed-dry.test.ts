import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BED_DRY_FALLBACK, bedDry, bedDryCommand, bedDryHome, bedDryLeft, bedDryValues, defaultDryFilament, nextDryStep, toolheadFilamentId } from './bed-dry'
import { libraryFilaments, type VoQidiShape } from './filament-library-model'
import { QIDI_BOX_EXTERNAL_SLOT, type QidiBoxSlot } from '../qidi/qidi-box'

// The printer module's Moonraker client, answered by hand, for the dropped connection below.
type Call = { method: string; params?: Record<string, unknown>; resolve: (v: unknown) => void; reject: (e: Error) => void }
const fake = vi.hoisted(() => ({
  calls: [] as Call[],
  handlers: new Map<string, (params: unknown[]) => void>(),
  onState: null as ((s: string) => void) | null,
}))

vi.mock('../moonraker/client', () => ({
  resolveMoonrakerOrigin: () => 'http://printer.test',
  MoonrakerClient: class {
    call(method: string, params?: Record<string, unknown>) {
      return new Promise((resolve, reject) => fake.calls.push({ method, params, resolve, reject }))
    }
    on(method: string, fn: (params: unknown[]) => void) {
      fake.handlers.set(method, fn)
    }
    onState(fn: (s: string) => void) {
      fake.onState = fn
    }
    connect() {}
  },
}))

// QIDI's shape, as the library service serves it, with QIDI's bed drying values.
const SHAPE: VoQidiShape = {
  'QIDI PLA Basic': { filament_id: 'QFA00', type: 'PLA', filament_vendor: 'QIDI', nozzle_temperature: [190, 230], filament_dev_chamber_drying_bed_temperature: ['50'], filament_dev_chamber_drying_time: ['12.0'] },
  'QIDI ABS Rapido': { filament_id: 'QFC00', type: 'ABS', filament_vendor: 'QIDI', nozzle_temperature: [240, 270], filament_dev_chamber_drying_bed_temperature: ['90'], filament_dev_chamber_drying_time: ['16.0'] },
  'Fennec PETG Pro': { filament_id: 'QFJ00', type: 'PETG', filament_vendor: 'Fennec', nozzle_temperature: [235, 265], filament_dev_chamber_drying_bed_temperature: ['0'], filament_dev_chamber_drying_time: ['0.0'] },
}
const LIB = libraryFilaments(SHAPE)
const lib = (id: string) => LIB.find((f) => f.id === id)

const READY = { klippy: 'ready' as const, objects: ['print_stats', 'heater_bed', 'vo_bed_dry'] }
const DRYING = { vo_bed_dry: { temperature: 70, end_time: 2_000_000 } }

describe('the running dry', () => {
  it('runs while vo_bed_dry reports an end', () => {
    expect(bedDry({})).toBeNull()
    expect(bedDry({ vo_bed_dry: { temperature: null, end_time: null } })).toBeNull()
    expect(bedDry(DRYING)).toEqual({ temperature: 70, endTime: 2_000_000 })
  })

  it('counts the time left up to the whole minute, as a Box heat does', () => {
    const dry = { temperature: 70, endTime: 2_000_000 }
    expect(bedDryLeft(dry, 2_000_000 - 12 * 3600)).toBe(12 * 3600)
    expect(bedDryLeft(dry, 2_000_000 - 61)).toBe(120)
    expect(bedDryLeft(dry, 2_000_010)).toBe(0)
  })
})

describe("what Home offers", () => {
  it('offers Dry between prints, with Preheat, Move, and print starts', () => {
    for (const state of [undefined, 'standby', 'complete', 'cancelled', 'error']) {
      expect(bedDryHome({ ...READY, status: { print_stats: { state } } })).toEqual({ running: false, dry: true, preheat: true, move: true, printStart: true })
    }
  })

  it('hides Dry while printing or paused, without vo_bed_dry, and until Klipper is ready', () => {
    expect(bedDryHome({ ...READY, status: { print_stats: { state: 'printing' } } }).dry).toBe(false)
    expect(bedDryHome({ ...READY, status: { print_stats: { state: 'paused' } } }).dry).toBe(false)
    expect(bedDryHome({ ...READY, objects: ['print_stats', 'heater_bed'], status: {} }).dry).toBe(false)
    expect(bedDryHome({ ...READY, klippy: 'startup' as const, status: {} }).dry).toBe(false)
  })

  it('hides Dry, Preheat, Move, and print starts while a dry runs, whichever client started it', () => {
    expect(bedDryHome({ ...READY, status: DRYING })).toEqual({ running: true, dry: false, preheat: false, move: false, printStart: false })
  })
})

describe('the Dry dialog', () => {
  it("reads a filament's drying values from the library", () => {
    expect(lib('QFA00')).toMatchObject({ bedDryTemp: 50, bedDryHours: 12 })
    expect(bedDryValues(lib('QFA00'), { temp: 65, hours: 3 })).toEqual({ temp: 50, hours: 12 })
    expect(bedDryValues(lib('QFC00'), { temp: 70, hours: 12 })).toEqual({ temp: 90, hours: 16 })
  })

  it('keeps the values it has for a filament with none in range', () => {
    expect(bedDryValues(lib('QFJ00'), { temp: 90, hours: 16 })).toEqual({ temp: 90, hours: 16 })
    expect(bedDryValues(undefined, BED_DRY_FALLBACK)).toEqual({ temp: 50, hours: 12 })
  })

  it('starts the dry at the values shown, changed ones included', () => {
    expect(bedDryCommand(70, 12)).toBe('VO_BED_DRY TEMP=70 HOURS=12')
    expect(bedDryCommand(70, 18)).toBe('VO_BED_DRY TEMP=70 HOURS=18')
    expect(bedDryCommand(80, 7.5)).toBe('VO_BED_DRY TEMP=80 HOURS=7.5')
    expect(bedDryCommand(120, 30)).toBe('VO_BED_DRY TEMP=100 HOURS=24')
    expect(bedDryCommand(20.4, 0.25)).toBe('VO_BED_DRY TEMP=40 HOURS=1')
  })

  const slot = (index: number, filamentId: string | null) => ({ index, filamentId }) as QidiBoxSlot
  const SLOTS = [slot(0, 'QFC00'), slot(1, 'QFJ00'), slot(QIDI_BOX_EXTERNAL_SLOT, 'QFJ00')]

  it('picks the filament at the toolhead: the loaded Box slot, or the external spool', () => {
    expect(toolheadFilamentId({ toolheadSlot: 0, externalAtToolhead: false, slots: SLOTS })).toBe('QFC00')
    expect(toolheadFilamentId({ toolheadSlot: 0, externalAtToolhead: true, slots: SLOTS })).toBe('QFJ00')
    expect(toolheadFilamentId({ toolheadSlot: QIDI_BOX_EXTERNAL_SLOT, externalAtToolhead: false, slots: SLOTS })).toBe('QFJ00')
    expect(toolheadFilamentId({ toolheadSlot: null, externalAtToolhead: false, slots: SLOTS })).toBeNull()
    expect(defaultDryFilament(LIB, 'QFC00')?.id).toBe('QFC00')
  })

  it('picks QIDI PLA Basic when the filament at the toolhead is unknown or not in the library', () => {
    expect(defaultDryFilament(LIB, null)?.id).toBe('QFA00')
    expect(defaultDryFilament(LIB, '7')?.id).toBe('QFA00')
    expect(defaultDryFilament(LIB.filter((f) => f.id !== 'QFA00'), null)?.id).toBe('QFC00')
    expect(defaultDryFilament([], 'QFC00')).toBeNull()
  })

  it('asks for an empty bed, gets ready, then says to put the spools on the bed', () => {
    expect(nextDryStep('form', 'start')).toBe('check')
    expect(nextDryStep('check', 'back')).toBe('form')
    expect(nextDryStep('check', 'confirm')).toBe('preparing')
    expect(nextDryStep('preparing', 'started')).toBe('ready')
    expect(nextDryStep('preparing', 'failed')).toBe('form')
    // Nothing skips the empty-bed check.
    expect(nextDryStep('form', 'confirm')).toBe('form')
    expect(nextDryStep('form', 'started')).toBe('form')
  })
})

describe('a dropped connection', () => {
  const tick = () => vi.advanceTimersByTimeAsync(0)
  function take(method: string) {
    const i = fake.calls.findIndex((c) => c.method === method)
    if (i < 0) throw new Error(`no pending ${method}; pending: ${fake.calls.map((c) => c.method).join(', ')}`)
    return fake.calls.splice(i, 1)[0]
  }
  const answer = async (method: string, value: unknown) => (take(method).resolve(value), tick())
  async function connect(status: Record<string, unknown>) {
    await answer('server.info', { klippy_state: 'ready', components: [], registered_directories: [], warnings: [] })
    await answer('printer.objects.list', { objects: ['print_stats', 'heater_bed', 'vo_bed_dry'] })
    const sub = take('printer.objects.subscribe')
    expect(Object.keys(sub.params?.objects as object)).toContain('vo_bed_dry')
    sub.resolve({ status })
    await tick()
    await answer('printer.objects.query', { status: { gcode: { commands: { VO_BED_DRY: {} } }, configfile: { settings: {} } } })
    await answer('server.temperature_store', {})
  }

  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('shows the dry again from the status once Moonraker is back, as it carried on in Klipper', async () => {
    vi.resetModules()
    fake.calls.length = 0
    fake.handlers.clear()
    vi.stubGlobal('__APP_VERSION__', 'test')
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => setTimeout(fn, 0))
    const { printer, startPrinterConnection } = await import('./printer')
    startPrinterConnection()
    fake.onState?.('open')
    await connect({ print_stats: { state: 'standby' }, ...DRYING })
    expect(bedDryHome(printer.get())).toMatchObject({ running: true, dry: false, preheat: false, move: false, printStart: false })

    // Lost: nothing is offered while Klipper can't be heard.
    fake.onState?.('closed')
    await tick()
    expect(bedDryHome(printer.get()).dry).toBe(false)

    fake.onState?.('open')
    await connect({ print_stats: { state: 'standby' }, vo_bed_dry: { temperature: 70, end_time: 2_000_000 } })
    expect(bedDry(printer.get().status)).toEqual({ temperature: 70, endTime: 2_000_000 })
    expect(bedDryHome(printer.get())).toMatchObject({ running: true, preheat: false, move: false, printStart: false })

    // Klipper restarted meanwhile, which ends a dry: Dry is offered again.
    fake.handlers.get('notify_klippy_ready')?.([])
    await connect({ print_stats: { state: 'standby' }, vo_bed_dry: { temperature: null, end_time: null } })
    expect(bedDryHome(printer.get())).toEqual({ running: false, dry: true, preheat: true, move: true, printStart: true })
  })
})

describe('against the fake Moonraker (dev/fake/bed-dry.mjs)', () => {
  type Handler = (p: Record<string, unknown>, ws: unknown) => unknown
  type Fake = { install: (fake: Record<string, unknown>) => void }
  async function printer(printState = 'standby') {
    const state = {
      status: {
        print_stats: { state: printState },
        heater_bed: { target: 0 },
        'heater_generic chamber': { target: 0 },
        toolhead: { homed_axes: '', position: [195, 195, 30, 0] },
        gcode_move: {},
      } as Record<string, Record<string, unknown>>,
    }
    const hooks: ((C: string, p: Record<string, string>) => Promise<boolean>)[] = []
    const statusHooks: ((status: unknown, scenario: string) => void)[] = []
    const handlers: Record<string, Handler> = {
      'printer.print.start': () => 'ok',
      'printer.gcode.script': async (p) => {
        for (const line of String(p.script).split('\n')) {
          const [C, ...rest] = line.trim().split(/\s+/)
          const params = Object.fromEntries(rest.map((r) => r.split('=')))
          for (const h of hooks) if (await h(C.toUpperCase(), params)) break
        }
        return 'ok'
      },
    }
    const fake = {
      state,
      now: () => Date.now() / 1000,
      set: (obj: string, fields: Record<string, unknown>) => (state.status[obj] = { ...state.status[obj], ...fields }),
      rpcError: (message: string) => new Error(message),
      pushConsole: () => {},
      sleep: (ms: number) => new Promise((r) => setTimeout(r, ms)),
      printing: () => ['printing', 'paused'].includes(String(state.status.print_stats.state)),
      status: (fn: (typeof statusHooks)[number]) => statusHooks.push(fn),
      commands: () => {},
      gcode: (fn: (typeof hooks)[number]) => hooks.push(fn),
      wrap: (method: string, fn: (p: Record<string, unknown>, ws: unknown, next: Handler) => unknown) => {
        const prev = handlers[method] ?? (() => Promise.reject(new Error(`Method not found: ${method}`)))
        handlers[method] = (p, ws) => fn(p, ws, prev)
      },
    }
    const { install } = (await import(/* @vite-ignore */ new URL('../../dev/fake/bed-dry.mjs', import.meta.url).href)) as Fake
    install(fake)
    statusHooks.forEach((h) => h(state.status, 'idle'))
    const home = () => bedDryHome({ klippy: 'ready', objects: Object.keys(state.status), status: state.status })
    const gcode = async (script: string) => handlers['printer.gcode.script']({ script }, null)
    /** Runs a script while the fake's homing and moves take their time. */
    const run = async (script: string) => {
      const done = gcode(script)
      await vi.advanceTimersByTimeAsync(5000)
      return done
    }
    return { state, home, gcode, run, start: async () => handlers['printer.print.start']({ filename: 'wall_hook.gcode' }, null) }
  }

  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('homes, moves, and heats, then reports the dry Home shows and refuses print starts and G28', async () => {
    const p = await printer()
    expect(p.home()).toMatchObject({ running: false, dry: true })
    const sent = Date.now() / 1000
    await p.run('VO_BED_DRY TEMP=70 HOURS=12')
    // Heated 4 seconds after it was sent, once homed and moved.
    expect(bedDry(p.state.status)).toEqual({ temperature: 70, endTime: sent + 4 + 12 * 3600 })
    expect(p.state.status.heater_bed.target).toBe(70)
    expect(p.state.status['heater_generic chamber'].target).toBe(65)
    expect(p.state.status.toolhead.homed_axes).toBe('xyz')
    expect(p.home()).toEqual({ running: true, dry: false, preheat: false, move: false, printStart: false })
    await expect(p.start()).rejects.toThrow('Filament is drying on the bed')
    await expect(p.gcode('G28')).rejects.toThrow('Filament is drying on the bed')
    await expect(p.gcode('VO_BED_DRY TEMP=80 HOURS=2')).rejects.toThrow('Filament is drying on the bed')

    await p.gcode('VO_BED_DRY_STOP')
    expect(bedDry(p.state.status)).toBeNull()
    expect(p.state.status.heater_bed.target).toBe(0)
    expect(p.home()).toMatchObject({ running: false, dry: true })
    await expect(p.start()).resolves.toBe('ok')
  })

  it('ends when the time runs out or the bed is turned off', async () => {
    const p = await printer()
    await p.run('VO_BED_DRY TEMP=90 HOURS=1')
    await vi.advanceTimersByTimeAsync(3600 * 1000)
    expect(bedDry(p.state.status)).toBeNull()
    await p.run('VO_BED_DRY TEMP=90 HOURS=1.5')
    expect(bedDry(p.state.status)?.temperature).toBe(90)
    p.state.status.heater_bed.target = 0
    await vi.advanceTimersByTimeAsync(1000)
    expect(bedDry(p.state.status)).toBeNull()
  })

  it('refuses a dry out of range or during a print', async () => {
    const p = await printer()
    await expect(p.gcode('VO_BED_DRY TEMP=30 HOURS=12')).rejects.toThrow('from 40 to 100')
    await expect(p.gcode('VO_BED_DRY TEMP=70 HOURS=25')).rejects.toThrow('from 1 to 24')
    const printing = await printer('paused')
    await expect(printing.gcode('VO_BED_DRY TEMP=70 HOURS=12')).rejects.toThrow('printing or paused')
  })
})
