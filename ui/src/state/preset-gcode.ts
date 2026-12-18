// The G-code a temperature preset sends. Nothing here touches Moonraker or the browser, so tests import it directly;
// presets.ts adds the database hook.

import { gcode } from '../components/control/gcode'
import { advertisedMax, targetRange, type HeaterConfig } from '../components/control/heaters'

// Temperature presets, shared with Fluidd: the same database key and shape (Fluidd's TemperaturePreset), so a
// preset made in either shows in both. 'heater' and 'fan' (a temperature fan's target) are Fluidd's; 'fan_speed' is
// Valve Oil UI's own, a fan's speed in percent.
export type PresetValue = { value: number; type: 'fan' | 'heater' | 'fan_speed'; active: boolean }
export type TemperaturePreset = { id: number | string; name: string; values: Record<string, PresetValue>; gcode?: string }

/** The fan a preset can set the speed of, by its short name. */
export const AUX_FAN = 'auxiliary_cooling_fan'

/** The Klipper object of a heater a preset names by its short name ("chamber") or its full section. */
export function presetHeaterObject(name: string): string {
  return name.includes(' ') || /^(extruder\d*|heater_bed)$/.test(name) ? name : `heater_generic ${name}`
}

/** The highest target a preset can set a heater to on this printer, from Klipper's config settings. */
export function presetHeaterMax(settings: Record<string, Record<string, unknown>>, name: string): number {
  const obj = presetHeaterObject(name).toLowerCase()
  return targetRange(settings[obj] as HeaterConfig | undefined, advertisedMax(settings, obj)).max
}

/**
 * The G-code a preset sends: each active heater's target, lowered to the highest the heater takes from VO UI,
 * temperature fan's target, and fan's speed, then its own G-code.
 */
export function presetGcode(p: TemperaturePreset, settings: Record<string, Record<string, unknown>> = {}): string {
  const lines: string[] = []
  for (const [name, v] of Object.entries(p.values)) {
    if (!v.active) continue
    const short = name.split(' ').pop()!
    if (v.type === 'heater') lines.push(gcode`SET_HEATER_TEMPERATURE HEATER=${short} TARGET=${Math.min(v.value, presetHeaterMax(settings, name))}`)
    else if (v.type === 'fan') lines.push(gcode`SET_TEMPERATURE_FAN_TARGET TEMPERATURE_FAN=${short} TARGET=${v.value}`)
    else if (v.type === 'fan_speed') {
      const pct = Math.min(100, Math.max(0, v.value))
      // M106 P2 sets the auxiliary fan, and the Max 4's second auxiliary fan with it.
      if (short === AUX_FAN) lines.push(gcode`M106 P2 S${Math.round((pct * 255) / 100)}`)
      else lines.push(gcode`SET_FAN_SPEED FAN=${short} SPEED=${pct / 100}`)
    }
  }
  if (p.gcode?.trim()) lines.push(p.gcode.trim())
  return lines.join('\n')
}
