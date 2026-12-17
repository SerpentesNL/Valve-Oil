// The operator's own macros (vo_user_macros): Valve Oil's module loads config/vo-user-macros.cfg at Klipper's start
// and on VO_USER_MACROS_RELOAD, registering each [gcode_macro] section as a command without a restart. A section with
// unbalanced Jinja, a name that's already a command, a second section with the same name, or any other section type
// fails alone, as the module's do. Running one echoes its lines to the console.
//
// `--user-macros none` (the default) starts with no file; `--user-macros some` with two saved macros, one of them
// built from steps, and one that doesn't load.

const SOME = `# Macros added in Valve Oil UI. Valve Oil loads them without restarting Klipper.
# Edit them in Valve Oil UI under Control, Macros, or here in Klipper config syntax.

[gcode_macro NOZZLE_BRUSH]
description: Scrub the nozzle on the brush
variable_passes: 4
gcode:
  {% set speed = params.SPEED|default(9000)|int %}
  G90
  G1 X60 Y390 F{speed}
  {% for i in range(passes) %}
    G1 X100 F{speed}
    G1 X60 F{speed}
  {% endfor %}

[gcode_macro WARM_UP]
description: Preheat the bed and chamber for ABS
# vo-steps: {"v":1,"steps":[{"kind":"heat","heater":"heater_bed","target":100,"wait":false},{"kind":"heat","heater":"chamber","target":60,"wait":true},{"kind":"message","text":"Chamber is warm"}]}
gcode:
  M140 S100
  SET_HEATER_TEMPERATURE HEATER=chamber TARGET=60
  TEMPERATURE_WAIT SENSOR="heater_generic chamber" MINIMUM=60
  {action_respond_info("Chamber is warm")}

[gcode_macro BROKEN]
gcode:
  {% if printer.toolhead.homed_axes %}
  G1 X10
`

const FILE = 'vo-user-macros.cfg'

/** The file's sections as vo_user_macros reads them: name, description, and lines, or an error per section. */
function parse(text) {
  const sections = []
  let cur = null
  for (const line of text.split('\n')) {
    const h = /^\[([^\]]*)\]/.exec(line)
    if (h) {
      cur = { header: h[1].trim(), options: {}, key: null }
      sections.push(cur)
      continue
    }
    if (!cur || /^\s*[#;]/.test(line)) continue
    if (/^\s/.test(line) || !line.trim()) {
      if (cur.key) cur.options[cur.key] += `\n${line.trim()}`
      continue
    }
    const o = /^([^:=]+?)\s*[:=]\s?(.*)$/.exec(line)
    if (o) (cur.key = o[1].trim().toLowerCase()), (cur.options[cur.key] = o[2])
  }
  return sections
}

export function install(fake) {
  const { set, pushConsole, rpcError } = fake
  let loaded = new Map()

  function load(builtIn, into) {
    const text = fake.readFile('config', FILE) ?? ''
    const macros = new Map()
    const errors = []
    for (const s of parse(text)) {
      const [type, name, ...rest] = s.header.split(/\s+/)
      if (type !== 'gcode_macro' || !name || rest.length) {
        errors.push({ name: s.header, message: `Only [gcode_macro] sections can go in ${FILE}.` })
        continue
      }
      const NAME = name.toUpperCase()
      const gcode = (s.options.gcode ?? '').trim()
      const opens = (gcode.match(/\{%/g) ?? []).length
      const blocks = (gcode.match(/\{%-?\s*(if|for)\b/g) ?? []).length
      const ends = (gcode.match(/\{%-?\s*end(if|for)\b/g) ?? []).length
      if (macros.has(NAME)) errors.push({ name, message: `${NAME} is in the file twice.` })
      else if (builtIn.includes(NAME)) errors.push({ name, message: `${NAME} is already a printer command.` })
      else if (opens !== (gcode.match(/%\}/g) ?? []).length || blocks !== ends) errors.push({ name, message: "Error loading template: unexpected end of template. Jinja was looking for an 'endif' or 'endfor' tag." })
      else macros.set(NAME, { name: NAME, description: s.options.description?.trim() || 'G-Code macro', gcode })
    }
    loaded = macros
    const generation = (fake.state.status.vo_user_macros?.generation ?? 0) + 1
    const status = { generation, macros: [...macros.values()].map(({ name, description }) => ({ name, description })), errors }
    if (into) into.vo_user_macros = status
    else set('vo_user_macros', status)
    return { count: macros.size, errors }
  }

  if ((fake.args['user-macros'] ?? 'none') === 'some') fake.putFile('config', FILE, SOME, 2)
  // The commands Klipper has besides the operator's, for the name check.
  const builtIn = () => ['G28', 'G1', 'G90', 'M84', 'M104', 'M109', 'M140', 'M190', 'PAUSE', 'RESUME', 'CANCEL_PRINT', 'PRINT_START', 'CLEAR_NOZZLE', 'M600', 'BED_MESH_CALIBRATE']
  fake.status((s) => load(builtIn(), s))
  fake.commands({ VO_USER_MACROS_RELOAD: "Loads the operator's macros from vo-user-macros.cfg again" })

  fake.gcode(async (C) => {
    if (C === 'VO_USER_MACROS_RELOAD') {
      const { count, errors } = load(builtIn())
      pushConsole(`Loaded ${count} of your macros.`)
      for (const e of errors) pushConsole(`${e.name}: ${e.message}`)
      return true
    }
    const macro = loaded.get(C)
    if (!macro) return false
    if (['printing', 'paused'].includes(fake.state.status.print_stats.state)) throw rpcError(`${C} is a macro you added, and it could move the toolhead the print is using. Run it after the print ends.`)
    for (const line of macro.gcode.split('\n')) if (line.trim() && !/^\s*\{%/.test(line)) pushConsole(`// ${C}: ${line.trim()}`)
    return true
  })
}
