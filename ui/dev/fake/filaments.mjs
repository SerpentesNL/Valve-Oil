// Valve Oil's filament library service (vo-services filaments) at /vo-filaments/api, as the Filaments page and the Box
// pickers use it: GET api/library and api/qidi.json, and POST api/save, api/delete, api/reset, and api/report/dismiss,
// each POST with `X-Valve-Oil: filaments`. Valve Oil's filaments are the fake's filament list (fake.filaments, which
// box.mjs fills) and QIDI PEEK-CF, beyond the Max 4's 350 °C nozzle. The merged view is copied back into the fake's list,
// as Klipper's in-memory copy follows the library, so slots resolve a filament saved here. A filament is in use when a
// Box slot or the external spool is set to it, in its saved variable or the Box's status. Errors are the service's:
// 400 invalid (a name already listed, or delete or reset on the wrong origin), 400 id_taken, 404 not_found, and 409
// in_use with the slots.
//
// Pick its state with `--filaments <state>`, or switch at runtime with `VO_FILAMENTS NAME=<state>`:
// - `migrated` (the default): QIDI PLA Matte edited, Bambu ABS edited before Valve Oil's values changed, the operator's
//   Fennec PETG Pro set on 1D, a retired QIDI PLA Rapido Retro, and the migration report not yet dismissed
// - `fresh`: Valve Oil's filaments only, with no report
// - `nothing`: Valve Oil's filaments only, with a report that found nothing to import
// - `absent`: 404, as on a printer without the service

const BEYOND = {
  'QIDI PEEK-CF': { type: 'PEEK-CF', filament_id: 'QFR01', filament_vendor: 'QIDI', nozzle_temperature: [370, 410], box_temperature_range_high: ['65'], chamber_temperatures: '65' },
}

// QIDI's fields for an entry, with drying values by material where the fake's list leaves them out.
function complete(entry) {
  const hot = /^(ABS|ASA|PA|PC|PET-|PPS|PPA|PEEK)/.test(entry.type)
  const box = hot ? '65' : '45'
  // Valve Oil's bed drying temperatures by type (scripts/generate_filament_catalog.py BED_DRYING).
  const bed = /^(PA|PC|PET-|PPS|PPA|PEEK|UltraPA)/.test(entry.type) ? '90' : /^(ABS|ASA)/.test(entry.type) ? '80' : /^PETG/.test(entry.type) ? '65' : '50'
  return {
    box_temperature_range_low: ['0'],
    filament_is_support: '0',
    chamber_temperatures: '0',
    filament_dev_ams_drying_ams_limitations: ['1'],
    filament_dev_ams_drying_temperature: [box, box],
    filament_dev_ams_drying_time: ['12', '12'],
    filament_dev_ams_drying_heat_distortion_temperature: [box],
    filament_dev_drying_cooling_temperature: [box],
    filament_dev_chamber_drying_bed_temperature: [bed],
    filament_dev_chamber_drying_time: ['12.0'],
    ...entry,
  }
}

const OWN_IDS = ['J', 'K', 'M'].flatMap((l) => Array.from({ length: 100 }, (_, i) => `QF${l}${String(i).padStart(2, '0')}`))

export function install(fake) {
  const shipped = Object.entries({ ...fake.filaments, ...BEYOND }).map(([name, entry]) => ({ id: entry.filament_id, name, entry: complete(entry) }))
  const shippedById = new Map(shipped.map((f) => [f.id, f]))
  const lib = { scenario: 'migrated', operator: new Map(), report: null, dismissed: false, absent: false, mirrored: new Set() }
  let position = 0

  const clone = (v) => JSON.parse(JSON.stringify(v))
  const put = (id, origin, name, entry, base = null) => lib.operator.set(id, { origin, name, entry: { ...entry, filament_id: id }, base, position: position++ })

  function apply(name) {
    Object.assign(lib, { scenario: name, operator: new Map(), report: null, dismissed: false, absent: name === 'absent' })
    if (name === 'migrated') {
      const matte = shipped.find((f) => f.name === 'QIDI PLA Matte')
      put(matte.id, 'edited', matte.name, { ...clone(matte.entry), nozzle_temperature: [195, 235], filament_dev_chamber_drying_bed_temperature: ['60'] }, JSON.stringify(matte.entry))
      const abs = shipped.find((f) => f.name === 'Bambu ABS')
      // Made from values an update has since changed.
      put(abs.id, 'edited', abs.name, { ...clone(abs.entry), filament_dev_chamber_drying_time: ['16'] }, JSON.stringify({ ...abs.entry, nozzle_temperature: [230, 260] }))
      put('QFJ00', 'own', 'Fennec PETG Pro', complete({ type: 'PETG', filament_vendor: 'Fennec', nozzle_temperature: [235, 265], box_temperature_range_high: ['55'] }))
      put('QFA07', 'retired', 'QIDI PLA Rapido Retro', complete({ type: 'PLA', filament_vendor: 'QIDI', nozzle_temperature: [190, 230], box_temperature_range_high: ['0'] }))
      lib.report = {
        time: '2026-12-14T09:12:00Z',
        imported: 2,
        edited: 2,
        clashes: [{ id: 'QFJ00', name: 'Fennec PETG Pro', reason: 'Valve Oil ships QFB02 under the same name' }],
        skipped: [{ name: 'Spare PLA', reason: 'its nozzle temperatures are not numbers' }],
        returned: ['QIDI PLA Rapido'],
        unresolved_slots: ['QFZ99'],
        backup: '/home/qidi/printer_data/valve_oil/backups/20261214-091200',
      }
    } else if (name === 'nothing') {
      lib.report = { time: '2026-12-14T09:12:00Z', imported: 0, edited: 0, clashes: [], skipped: [], returned: [], unresolved_slots: [], backup: '/home/qidi/printer_data/valve_oil/backups/20261214-091200' }
    }
    mirror()
  }

  // The Contract's merged view: shipped (an edit in its place) unless an own filament holds its ID or name, then edits
  // and retired filaments whose ID isn't shipped, then the operator's own.
  function merged() {
    const rows = [...lib.operator.entries()].map(([id, r]) => ({ id, ...r })).sort((a, b) => a.position - b.position)
    const own = rows.filter((r) => r.origin === 'own')
    const out = []
    for (const s of shipped) {
      const e = lib.operator.get(s.id)
      const edit = e?.origin === 'edited' ? e : null
      const name = edit?.name ?? s.name
      if (own.some((o) => o.id === s.id || o.name === name)) continue
      out.push({ id: s.id, name, entry: edit?.entry ?? s.entry, origin: edit ? 'edited' : 'valve_oil' })
    }
    for (const r of rows) if ((r.origin === 'edited' || r.origin === 'retired') && !shippedById.has(r.id)) out.push({ id: r.id, name: r.name, entry: r.entry, origin: r.origin })
    for (const r of own) out.push({ id: r.id, name: r.name, entry: r.entry, origin: 'own' })
    return out
  }

  // As Klipper's copy of the library: every filament under its name, and a deleted one of ours gone.
  function mirror() {
    const view = merged()
    for (const name of lib.mirrored) if (!view.some((f) => f.name === name)) delete fake.filaments[name]
    lib.mirrored = new Set()
    for (const f of view) {
      if (!(f.name in fake.filaments) || f.origin !== 'valve_oil') lib.mirrored.add(f.name)
      fake.filaments[f.name] = f.entry
    }
  }

  function inUse(id) {
    const st = fake.state.status
    const v = st.save_variables?.variables ?? {}
    const slots = []
    for (let n = 0; n <= 16; n++) {
      const info = n === 16 ? null : st.box_extras?.boxes?.[Math.floor(n / 4)]?.filament_info?.[n % 4]
      if (v[`filament_slot${n}`] === id || info?.filament_id === id) slots.push(`slot${n}`)
    }
    return slots
  }

  const nextId = () => {
    const used = new Set(merged().map((f) => f.id))
    return OWN_IDS.find((id) => !used.has(id) && !shippedById.has(id)) ?? null
  }

  function library() {
    return {
      filaments: merged().map((f) => {
        const s = shippedById.get(f.id)
        const r = lib.operator.get(f.id)
        return {
          ...f,
          shipped: f.origin === 'edited' && s ? { name: s.name, entry: s.entry } : null,
          shipped_changed: f.origin === 'edited' && !!s && r.base !== JSON.stringify(s.entry),
          in_use: inUse(f.id),
        }
      }),
      report: lib.dismissed ? null : lib.report,
      next_id: nextId(),
    }
  }

  const send = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
    return true
  }
  const invalid = (res, detail) => send(res, 400, { error: 'invalid', detail })
  const whole = (v) => Number.isInteger(typeof v === 'string' ? Number(v) : v)
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v)

  function save(res, { id, name, entry }) {
    if (typeof name !== 'string' || !name.trim() || !entry || typeof entry !== 'object' || Array.isArray(entry)) return invalid(res, 'A filament needs a name and an entry.')
    const nozzle = entry.nozzle_temperature
    if (typeof entry.type !== 'string' || !entry.type || !Array.isArray(nozzle) || nozzle.length !== 2 || !nozzle.every(whole)) return invalid(res, 'nozzle_temperature must be two whole numbers.')
    if (merged().some((f) => f.name === name && f.id !== id)) return invalid(res, `${name} is already in the library.`)
    if (id == null) {
      const given = nextId()
      if (!given) return send(res, 400, { error: 'id_taken', detail: 'No free ID is left.' })
      put(given, 'own', name, entry)
      id = given
    } else if (shippedById.has(id)) {
      const r = lib.operator.get(id)
      const s = shippedById.get(id)
      if (r?.origin === 'own') return send(res, 400, { error: 'id_taken', detail: `${id} is the operator's own filament.` })
      // Valve Oil's own values drop the edit; saving an edit again bases it on Valve Oil's values now.
      if (name === s.name && JSON.stringify(sorted({ ...entry, filament_id: id })) === JSON.stringify(sorted(s.entry))) lib.operator.delete(id)
      else lib.operator.set(id, { origin: 'edited', name, entry: { ...entry, filament_id: id }, base: JSON.stringify(s.entry), position: r?.position ?? position++ })
    } else if (lib.operator.has(id)) {
      Object.assign(lib.operator.get(id), { name, entry: { ...entry, filament_id: id } })
    } else return send(res, 404, { error: 'not_found', detail: `No filament has the ID ${id}.` })
    mirror()
    return send(res, 200, { filament: library().filaments.find((f) => f.id === id) ?? null })
  }

  fake.http(async (req, res, path) => {
    if (!path.startsWith('/vo-filaments/')) return false
    if (lib.absent) return send(res, 404, { error: 'Not found.' })
    if (req.method === 'GET') {
      if (path === '/vo-filaments/api/library') return send(res, 200, library())
      if (path === '/vo-filaments/api/qidi.json') return send(res, 200, Object.fromEntries(merged().map((f) => [f.name, f.entry])))
      return send(res, 404, { error: 'Not found.' })
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' })
    if (req.headers['x-valve-oil'] !== 'filaments') return send(res, 403, { error: 'Missing X-Valve-Oil header.' })
    let raw = ''
    for await (const chunk of req) raw += chunk
    let body
    try {
      body = JSON.parse(raw || '{}')
    } catch {
      return invalid(res, 'The body is not JSON.')
    }
    const row = lib.operator.get(body.id)
    if ((path.endsWith('/delete') || path.endsWith('/reset')) && !row && !merged().some((f) => f.id === body.id)) return send(res, 404, { error: 'not_found', detail: `No filament has the ID ${body.id}.` })
    switch (path) {
      case '/vo-filaments/api/save':
        return save(res, body)
      case '/vo-filaments/api/delete': {
        if (row?.origin !== 'own' && row?.origin !== 'retired') return invalid(res, 'Only your own and retired filaments can be deleted.')
        const slots = inUse(body.id)
        if (slots.length) return send(res, 409, { error: 'in_use', slots })
        lib.operator.delete(body.id)
        mirror()
        return send(res, 200, { id: body.id })
      }
      case '/vo-filaments/api/reset':
        if (row?.origin !== 'edited') return invalid(res, 'Only an edited filament can be reset.')
        lib.operator.delete(body.id)
        mirror()
        return send(res, 200, { id: body.id })
      case '/vo-filaments/api/report/dismiss':
        lib.dismissed = true
        return send(res, 200, { report: null })
    }
    return send(res, 404, { error: 'Not found.' })
  })

  // Fennec PETG Pro is saved on 1D, whose spool is out.
  fake.status((st) => {
    if (lib.scenario !== 'migrated') return
    st.save_variables.variables.filament_slot3 = 'QFJ00'
  })

  apply((fake.args.filaments ?? 'migrated').toLowerCase())

  fake.gcode((C, p) => {
    if (C !== 'VO_FILAMENTS') return false
    apply((p.NAME ?? 'migrated').toLowerCase())
    fake.pushConsole(`// Filament library: ${lib.scenario}`)
    return true
  })
  fake.commands({ VO_FILAMENTS: 'Fake: switch the filament library service to a scenario (NAME=migrated|fresh|nothing|absent)' })
}
