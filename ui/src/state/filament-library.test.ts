// The Filaments page's and the Box pickers' stores against the fake filament library service (dev/fake/filaments.mjs),
// over HTTP as the page reaches the printer.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../moonraker/client', () => ({
  resolveMoonrakerOrigin: () => 'http://127.0.0.1',
  MoonrakerClient: class {
    httpBase = 'http://127.0.0.1'
    fileUrl(root: string, path: string) {
      return `${location.origin}/server/files/${root}/${path}`
    }
    call() {
      return new Promise(() => {})
    }
    on() {}
    onState() {}
    connect() {}
  },
}))

type Route = (req: IncomingMessage, res: ServerResponse, path: string) => Promise<boolean>
type Fake = { install: (fake: Record<string, unknown>) => void }

const entry = (id: string, vendor: string, type: string, nozzle: [number, number]) => ({ filament_id: id, filament_vendor: vendor, type, nozzle_temperature: nozzle, box_temperature_range_high: ['0'] })
const routes: Route[] = []
const statusHooks: ((status: unknown, scenario: string) => void)[] = []
const commands: ((C: string, p: Record<string, string>) => boolean)[] = []
const fake = {
  args: {},
  filaments: {
    'QIDI PLA Basic': entry('QFA01', 'QIDI', 'PLA', [190, 230]),
    'QIDI PLA Matte': entry('QFA02', 'QIDI', 'PLA', [190, 230]),
    'Bambu ABS': entry('QFC20', 'Bambu', 'ABS', [240, 270]),
  },
  state: { status: { save_variables: { variables: { filament_slot0: 'QFA01' } }, box_extras: { boxes: [] } } },
  http: (fn: Route) => routes.push(fn),
  status: (fn: (typeof statusHooks)[number]) => statusHooks.push(fn),
  gcode: (fn: (typeof commands)[number]) => commands.push(fn),
  commands: () => {},
  pushConsole: () => {},
  json: (res: ServerResponse, code: number, body: unknown) => (res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)), true),
  scenarioCommand: (command: string, _help: string, fallback: string, apply: (name: string) => string) => commands.push((C, p) => C === command && (apply((p.NAME ?? fallback).toLowerCase()), true)),
}
const scenario = (name: string) => {
  commands.forEach((c) => c('VO_FILAMENTS', { NAME: name }))
  statusHooks.forEach((h) => h(fake.state.status, 'idle'))
}

let server: Server
let lib: typeof import('./filament-library')
let model: typeof import('./filament-library-model')

beforeAll(async () => {
  const { install } = (await import(/* @vite-ignore */ new URL('../../dev/fake/filaments.mjs', import.meta.url).href)) as Fake
  install(fake)
  server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname
    for (const route of routes) if (await route(req, res, path)) return
    res.writeHead(404).end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  vi.stubGlobal('location', { origin: `http://127.0.0.1:${port}`, hostname: '127.0.0.1', host: `127.0.0.1:${port}`, protocol: 'http:', search: '', hash: '', href: `http://127.0.0.1:${port}/` })
  lib = await import('./filament-library')
  model = await import('./filament-library-model')
  // A printer on QIDI's QF firmware, whose controller is there with or without a Box.
  const { printer } = await import('./printer')
  printer.set((s) => ({ ...s, status: { ...s.status, multi_color_controller: {} } }))
})

afterAll(() => {
  server?.close()
  vi.unstubAllGlobals()
})

const library = () => lib.filamentLibrary.get().library!
const byName = (name: string) => library().filaments.find((f) => f.name === name)!

describe('the Filaments page', () => {
  it("lists each filament's origin, the report, and the next ID", async () => {
    scenario('migrated')
    await lib.loadLibrary()
    expect(lib.filamentLibrary.get().unavailable).toBe(false)
    expect(library().filaments.map((f) => [f.name, f.origin])).toEqual([
      ['QIDI PLA Basic', 'valve_oil'],
      ['QIDI PLA Matte', 'edited'],
      ['Bambu ABS', 'edited'],
      ['QIDI PEEK-CF', 'valve_oil'],
      ['QIDI PLA Rapido Retro', 'retired'],
      ['Fennec PETG Pro', 'own'],
    ])
    expect(byName('Bambu ABS').shippedChanged).toBe(true)
    expect(byName('QIDI PLA Matte').shippedChanged).toBe(false)
    expect(byName('Fennec PETG Pro').inUse).toEqual([3])
    expect(library().report?.imported).toBe(2)
    expect(library().nextId).toBe('QFJ01')
  })

  it("saves an edit to Valve Oil's filament, with its bed drying, and shows Valve Oil's values beside it", async () => {
    const f = byName('QIDI PLA Basic')
    const draft = { ...model.draftOf(f.name, f.entry), bedDryTemp: 80, bedDryHours: 18 }
    await lib.saveFilament(f.id, model.fullName(draft), model.entryOf(f.entry, draft, f.id))
    const edited = byName('QIDI PLA Basic')
    expect(edited.origin).toBe('edited')
    expect(edited.entry.filament_dev_chamber_drying_bed_temperature).toEqual(['80'])
    expect(edited.entry.filament_dev_chamber_drying_time).toEqual(['18.0'])
    expect(model.draftDifferences(model.draftOf(edited.name, edited.entry), model.draftOf(edited.shipped!.name, edited.shipped!.entry))).toEqual(['bedDryTemp', 'bedDryHours'])
    await lib.resetFilament(edited)
    expect(byName('QIDI PLA Basic').origin).toBe('valve_oil')
  })

  it("drops an edit saved back to Valve Oil's values, and bases an edit saved again on Valve Oil's values now", async () => {
    const matte = byName('QIDI PLA Matte')
    const shipped = model.draftOf(matte.shipped!.name, matte.shipped!.entry)
    await lib.saveFilament(matte.id, model.fullName(shipped), model.entryOf(matte.entry, shipped, matte.id))
    expect(byName('QIDI PLA Matte').origin).toBe('valve_oil')
    const abs = byName('Bambu ABS')
    const draft = { ...model.draftOf(abs.name, abs.entry), bedDryHours: 14 }
    await lib.saveFilament(abs.id, model.fullName(draft), model.entryOf(abs.entry, draft, abs.id))
    expect([byName('Bambu ABS').origin, byName('Bambu ABS').shippedChanged]).toEqual(['edited', false])
  })

  it('adds a filament under a free own ID, which every picker offers at once', async () => {
    const base = byName('QIDI PLA Basic')
    const draft = { ...model.draftOf(base.name, base.entry), vendor: 'Fennec', name: 'PLA Silk', bedDryTemp: 60 }
    await lib.saveFilament(null, model.fullName(draft), model.entryOf(base.entry, draft, library().nextId!))
    const added = byName('Fennec PLA Silk')
    expect([added.id, added.origin, added.entry.filament_id]).toEqual(['QFJ01', 'own', 'QFJ01'])
    expect(library().nextId).toBe('QFJ02')
    expect(lib.filamentLists.get().database?.find((f) => f.id === 'QFJ01')).toMatchObject({ vendor: 'Fennec', type: 'PLA' })
  })

  it('refuses a name already in the library', async () => {
    const f = byName('Fennec PLA Silk')
    await expect(lib.saveFilament(null, f.name, f.entry)).rejects.toMatchObject({ status: 400, code: 'invalid' })
  })

  it('refuses to delete a filament a slot holds, naming the slot, and deletes one no slot holds', async () => {
    await expect(lib.deleteFilament(byName('Fennec PETG Pro'))).rejects.toMatchObject({ status: 409, code: 'in_use', slots: [3] })
    expect(byName('Fennec PETG Pro')).toBeDefined()
    await lib.deleteFilament(byName('QIDI PLA Rapido Retro'))
    expect(library().filaments.some((f) => f.name === 'QIDI PLA Rapido Retro')).toBe(false)
  })

  it('keeps the report dismissed', async () => {
    await lib.dismissReport()
    expect(library().report).toBeNull()
    await lib.loadLibrary()
    expect(library().report).toBeNull()
  })

  it('says when the service is missing, and the pickers have no filaments', async () => {
    scenario('absent')
    await lib.loadLibrary()
    expect(lib.filamentLibrary.get().unavailable).toBe(true)
    await lib.loadFilamentLists(6)
    expect(lib.filamentLists.get()).toEqual({ database: null, databaseError: true })
    scenario('migrated')
  })
})

describe('the Box pickers', () => {
  it("read the library's QIDI shape", async () => {
    scenario('fresh')
    await lib.loadFilamentLists()
    expect(lib.filamentLists.get().database?.map((f) => [f.id, f.nozzleMax])).toEqual([
      ['QFA01', 230],
      ['QFA02', 230],
      ['QFC20', 270],
      ['QFR01', 410],
    ])
    expect(model.withinNozzle(lib.filamentLists.get().database!, 350).map((f) => f.id)).toEqual(['QFA01', 'QFA02', 'QFC20'])
  })

  it('keep the filaments read before when a read fails for a moment', async () => {
    scenario('fresh')
    await lib.loadFilamentLists()
    const before = lib.filamentLists.get().database
    expect(before?.length).toBeGreaterThan(0)
    const shown = location
    // Nothing answers on port 1, as while the service restarts.
    vi.stubGlobal('location', { ...shown, origin: 'http://127.0.0.1:1', host: '127.0.0.1:1', href: 'http://127.0.0.1:1/' })
    await lib.loadFilamentLists(6)
    vi.stubGlobal('location', shown)
    expect(lib.filamentLists.get()).toEqual({ database: before, databaseError: true })
  })
})
