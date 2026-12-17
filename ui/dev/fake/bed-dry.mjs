// Drying filament on the bed (Valve Oil's vo_bed_dry), for Home's Dry. `VO_BED_DRY TEMP=<40-100> HOURS=<1-24>` homes
// what isn't homed, lowers the bed, parks the toolhead in front of the chute (a few seconds here), then heats the bed and
// the chamber, held to 65 °C, and returns. `VO_BED_DRY_STOP` ends it, and so do the time running out, the bed turned
// off, and a Klipper restart. While it dries, print starts and G28 are refused. `--scenario bed-dry` starts with a dry
// at 70 °C running, 5 h 40 min left.
const OBJECT = 'vo_bed_dry'
const REFUSED = 'Filament is drying on the bed. Stop the dry first, from Home or with VO_BED_DRY_STOP.'
// The Max 4's chute entrance and leave position, and the Z axis's maximum less 10 mm.
const PARK = { x: 116, y: 373, z: 330 }
const CHAMBER_CAP = 65

export function install(fake) {
  const { state, set, now, rpcError, pushConsole } = fake
  const st = () => state.status
  const running = () => st()[OBJECT]?.end_time != null
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  function heat(temp, end) {
    set('heater_bed', { target: temp })
    set('heater_generic chamber', { target: Math.min(temp, CHAMBER_CAP) })
    set(OBJECT, { temperature: temp, end_time: end })
  }
  function end(reason) {
    if (!running()) return
    set(OBJECT, { temperature: null, end_time: null })
    set('heater_bed', { target: 0 })
    set('heater_generic chamber', { target: 0 })
    pushConsole(`// Bed dry ended, as ${reason}.`)
  }

  fake.status((status, scenario) => {
    status[OBJECT] = { temperature: null, end_time: null }
    if (scenario === 'bed-dry') {
      status[OBJECT] = { temperature: 70, end_time: now() + 5 * 3600 + 40 * 60 }
      Object.assign(status.heater_bed, { temperature: 69.8, target: 70 })
      Object.assign(status['heater_generic chamber'], { temperature: 58, target: 65 })
      status.toolhead.homed_axes = 'xyz'
      status.toolhead.position = [PARK.x, PARK.y, PARK.z, 0]
    }
  })

  fake.commands({
    VO_BED_DRY: 'Dry filament on the bed: VO_BED_DRY TEMP=<40-100> HOURS=<1-24>',
    VO_BED_DRY_STOP: 'Stop drying filament on the bed',
  })

  fake.gcode(async (C, p) => {
    if (C === 'VO_BED_DRY') {
      const temp = Number(p.TEMP)
      const hours = Number(p.HOURS)
      if (!(temp >= 40 && temp <= 100)) throw rpcError('The drying temperature must be from 40 to 100 °C.')
      if (!(hours >= 1 && hours <= 24)) throw rpcError('The drying time must be from 1 to 24 hours.')
      if (running()) throw rpcError(REFUSED)
      if (['printing', 'paused'].includes(st().print_stats.state)) throw rpcError("Filament can't dry on the bed while a print is printing or paused.")
      if (st().toolhead.homed_axes !== 'xyz') {
        await sleep(2000)
        set('toolhead', { homed_axes: 'xyz', position: [390, 390, 0, 0] })
      }
      await sleep(2000)
      const position = [PARK.x, PARK.y, PARK.z, 0]
      set('toolhead', { position })
      set('gcode_move', { gcode_position: position })
      heat(temp, now() + hours * 3600)
      pushConsole(`// Drying filament on the bed at ${temp} °C for ${hours} h.`)
      return true
    }
    if (C === 'VO_BED_DRY_STOP') {
      if (!running()) pushConsole('// No bed dry is running.')
      else end('it was stopped')
      return true
    }
    return false
  })

  // Print starts and G28, the commands vo_bed_dry and the print guard refuse while it dries.
  fake.wrap('printer.print.start', (p, ws, next) => {
    if (running()) throw rpcError(REFUSED)
    return next(p, ws)
  })
  fake.wrap('printer.gcode.script', (p, ws, next) => {
    const refused = String(p.script ?? '')
      .split('\n')
      .some((line) => /^(G28|SDCARD_PRINT_FILE|M24|PRINT_START)\b/i.test(line.trim()))
    if (running() && refused) throw rpcError(REFUSED)
    return next(p, ws)
  })
  for (const method of ['printer.restart', 'printer.firmware_restart']) {
    fake.wrap(method, (p, ws, next) => {
      end('Klipper restarted')
      return next(p, ws)
    })
  }

  // The time running out, or the bed turned off by any command, ends the dry.
  setInterval(() => {
    if (!running()) return
    if (now() >= st()[OBJECT].end_time) end('time is up')
    else if (!st().heater_bed.target) end('the bed was turned off')
  }, 1000)
}
