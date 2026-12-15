import { describe, expect, it } from 'vitest'
import {
  beyondNozzle,
  draftDifferences,
  draftOf,
  draftProblems,
  entryOf,
  followingOwnId,
  fullName,
  importItems,
  libraryFilaments,
  libraryQidiShape,
  parseQidiShape,
  parseVoLibrary,
  sameValues,
  voFilamentsApiBase,
  withinNozzle,
  type VoLibrary,
} from './filament-library-model'

// QIDI PLA Basic as Valve Oil ships it, from QIDI's 01.01.07.02 list.
const PLA_BASIC = {
  type: 'PLA',
  filament_id: 'QFA00',
  nozzle_temperature: [190, 240],
  box_temperature_range_high: ['0'],
  box_temperature_range_low: ['0'],
  filament_vendor: 'QIDI',
  filament_is_support: '0',
  chamber_temperatures: '0',
  filament_dev_ams_drying_ams_limitations: ['1'],
  filament_dev_ams_drying_temperature: ['45', '45'],
  filament_dev_ams_drying_time: ['12', '12'],
  filament_dev_ams_drying_heat_distortion_temperature: ['45'],
  filament_dev_drying_cooling_temperature: ['45'],
  filament_dev_chamber_drying_bed_temperature: ['70'],
  filament_dev_chamber_drying_time: ['12.0'],
}
const PEEK = { ...PLA_BASIC, type: 'PEEK-CF', filament_id: 'QFR01', nozzle_temperature: [370, 410] }
const OWN = { ...PLA_BASIC, type: 'PETG', filament_id: 'QFJ00', filament_vendor: 'Fennec', nozzle_temperature: [235, 265] }

const RESPONSE = {
  filaments: [
    { id: 'QFA00', name: 'QIDI PLA Basic', origin: 'edited', entry: { ...PLA_BASIC, nozzle_temperature: [195, 235] }, shipped: { name: 'QIDI PLA Basic', entry: PLA_BASIC }, shipped_changed: true, in_use: [] },
    { id: 'QFR01', name: 'QIDI PEEK-CF', origin: 'valve_oil', entry: PEEK, shipped: null, shipped_changed: false, in_use: [] },
    { id: 'QFJ00', name: 'Fennec PETG Pro', origin: 'own', entry: OWN, shipped: null, shipped_changed: false, in_use: ['slot3', 'slot16'] },
    { id: '', name: 'No ID', origin: 'own', entry: OWN },
  ],
  report: { time: '2026-12-14T09:12:00Z', imported: 2, edited: [1], clashes: [{ id: 'QFJ00', name: 'Fennec PETG Pro', reason: 'same name' }], skipped: [], returned: ['QIDI PLA Rapido'], unresolved_slots: ['QFZ99'], backup: '/home/qidi/backup' },
  next_id: 'QFJ01',
}

const library = parseVoLibrary(RESPONSE) as VoLibrary

describe('reading the library', () => {
  it('reads each filament with its origin, Valve Oil values, and slots, leaving out malformed ones', () => {
    expect(library.filaments.map((f) => [f.id, f.origin, f.shippedChanged])).toEqual([
      ['QFA00', 'edited', true],
      ['QFR01', 'valve_oil', false],
      ['QFJ00', 'own', false],
    ])
    expect(library.filaments[0].shipped?.entry).toEqual(PLA_BASIC)
    expect(library.filaments[2].inUse).toEqual([3, 16])
    expect(library.nextId).toBe('QFJ01')
  })

  it('reads the migration report, with counts given as numbers or lists', () => {
    expect(library.report).toMatchObject({ imported: 2, edited: 1, returned: ['QIDI PLA Rapido'], unresolvedSlots: ['QFZ99'], backup: '/home/qidi/backup' })
    expect(parseVoLibrary({ ...RESPONSE, report: null })?.report).toBeNull()
  })

  it("isn't a library without a filament list", () => {
    expect(parseVoLibrary({ error: 'Not found.' })).toBeNull()
    expect(parseVoLibrary(null)).toBeNull()
  })

  it("reads QIDI's shape only as an object of entries with IDs", () => {
    expect(parseQidiShape(libraryQidiShape(library))).toEqual({ 'QIDI PLA Basic': library.filaments[0].entry, 'QIDI PEEK-CF': PEEK, 'Fennec PETG Pro': OWN })
    expect(parseQidiShape({ x: { type: 'PLA' } })).toBeNull()
    expect(parseQidiShape([])).toBeNull()
    expect(parseQidiShape({})).toBeNull()
  })

  it('uses the printer serving the page only', () => {
    expect(voFilamentsApiBase('http://192.168.1.166', { origin: 'http://192.168.1.166', hostname: '192.168.1.166' })).toBe('http://192.168.1.166/vo-filaments/api')
    expect(voFilamentsApiBase('http://192.168.1.20:7125', { origin: 'http://192.168.1.166', hostname: '192.168.1.166' })).toBeNull()
    expect(voFilamentsApiBase('', { origin: 'http://192.168.1.166', hostname: '192.168.1.166' })).toBeNull()
  })
})

describe('beyond the nozzle', () => {
  it("marks a filament whose nozzle maximum is above the printer's limit", () => {
    expect(beyondNozzle(PEEK, 350)).toBe(true)
    expect(beyondNozzle(PLA_BASIC, 350)).toBe(false)
    expect(beyondNozzle(PEEK, null)).toBe(false)
  })

  it('leaves such filaments out of the pickers, and keeps the rest', () => {
    const all = libraryFilaments(libraryQidiShape(library))
    expect(all.map((f) => [f.id, f.nozzleMax])).toEqual([
      ['QFA00', 235],
      ['QFR01', 410],
      ['QFJ00', 265],
    ])
    expect(withinNozzle(all, 350).map((f) => f.id)).toEqual(['QFA00', 'QFJ00'])
    expect(withinNozzle(all, null)).toHaveLength(3)
  })
})

describe('editing', () => {
  it('reads every value the page edits, drying included', () => {
    expect(draftOf('QIDI PLA Basic', PLA_BASIC)).toEqual({
      vendor: 'QIDI', name: 'PLA Basic', type: 'PLA', nozzleMin: 190, nozzleMax: 240, boxMax: 0, chamber: 0, support: false,
      boxDryTemp: 45, boxDryHours: 12, bedDryTemp: 70, bedDryHours: 12,
    })
  })

  it("writes values in QIDI's shapes and keeps the fields the page doesn't edit", () => {
    const draft = { ...draftOf('QIDI PLA Basic', PLA_BASIC), nozzleMax: 235, boxMax: 50, support: true, boxDryTemp: 50, boxDryHours: 8, bedDryTemp: 80, bedDryHours: 18 }
    expect(entryOf(PLA_BASIC, draft, 'QFA00')).toEqual({
      ...PLA_BASIC,
      nozzle_temperature: [190, 235],
      box_temperature_range_high: ['50'],
      filament_is_support: '1',
      filament_dev_ams_drying_temperature: ['50', '50'],
      filament_dev_ams_drying_time: ['8', '8'],
      filament_dev_chamber_drying_bed_temperature: ['80'],
      filament_dev_chamber_drying_time: ['18.0'],
    })
    // Unchanged values come back as they were.
    expect(sameValues(entryOf(PLA_BASIC, draftOf('QIDI PLA Basic', PLA_BASIC), 'QFA00'), PLA_BASIC)).toBe(true)
    // Hours written without a decimal stay so.
    expect(entryOf({ ...PLA_BASIC, filament_dev_chamber_drying_time: ['16'] }, draft, 'QFA00').filament_dev_chamber_drying_time).toEqual(['18'])
  })

  it("lists the values that differ from Valve Oil's", () => {
    const edited = library.filaments[0]
    expect(draftDifferences(draftOf(edited.name, edited.entry), draftOf(edited.shipped!.name, edited.shipped!.entry))).toEqual(['nozzleMin', 'nozzleMax'])
  })

  it('refuses what QIDI and bed drying can’t use, and a name already listed', () => {
    const ok = draftOf('QIDI PLA Basic', PLA_BASIC)
    expect(draftProblems(ok, new Set(['Fennec PETG Pro']))).toEqual({})
    expect(draftProblems({ ...ok, name: '', nozzleMin: 200.5, nozzleMax: 180, bedDryTemp: 30, bedDryHours: 25, boxDryHours: 0 }, new Set())).toEqual({
      name: { kind: 'required' },
      nozzleMin: { kind: 'whole' },
      bedDryTemp: { kind: 'range', min: 40, max: 100 },
      bedDryHours: { kind: 'range', min: 1, max: 24 },
      boxDryHours: { kind: 'at_least', n: 1 },
    })
    expect(draftProblems({ ...ok, nozzleMax: 180 }, new Set()).nozzleMax).toEqual({ kind: 'at_least', n: 190 })
    expect(draftProblems({ ...ok, vendor: 'Fennec', name: 'PETG Pro' }, new Set(['Fennec PETG Pro'])).name).toEqual({ kind: 'taken', name: 'Fennec PETG Pro' })
    // Beyond the nozzle is kept, and the pickers leave it out.
    expect(draftProblems({ ...ok, nozzleMax: 400 }, new Set())).toEqual({})
    expect(fullName({ vendor: ' Fennec ', name: 'PETG Pro ' })).toBe('Fennec PETG Pro')
  })

  it('gives new filaments the following free own IDs', () => {
    expect(followingOwnId(new Set(['QFJ01', 'QFJ02']), 'QFJ00')).toBe('QFJ03')
    expect(followingOwnId(new Set(), 'QFJ99')).toBe('QFK00')
    expect(followingOwnId(new Set(), 'QFM99')).toBeNull()
  })
})

describe('importing a file', () => {
  it('lists new and changed filaments by name, and those it can’t read', () => {
    const file = {
      'QIDI PLA Basic': { ...PLA_BASIC, filament_id: 'QFA05', nozzle_temperature: [195, 235] },
      'QIDI PEEK-CF': PEEK,
      'Fennec PETG Pro': { ...OWN, filament_dev_chamber_drying_bed_temperature: ['75'] },
      'Spare PLA': { ...PLA_BASIC, filament_id: 'QFX01' },
      'Broken PLA': { ...PLA_BASIC, filament_id: 'QFX02', nozzle_temperature: ['hot', 240] },
    }
    expect(importItems(library, file).map((i) => [i.name, i.status, i.id])).toEqual([
      ['Fennec PETG Pro', 'changed', 'QFJ00'],
      ['Spare PLA', 'new', null],
      ['Broken PLA', 'invalid', null],
    ])
  })
})
