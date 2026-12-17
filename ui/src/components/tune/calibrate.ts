// Probe accuracy, which Klipper reports only in the console, and screws_tilt_adjust's status, read into something
// Tune's Probe and Bed tabs can draw.
import { t } from '../../i18n'

/** Console entries as lines, without Klipper's "// " prefix. An entry can hold several lines. */
export function consoleLines(entries: { text: string; time: number }[]): { text: string; time: number }[] {
  return entries.flatMap((e) => e.text.split('\n').map((l) => ({ text: l.replace(/^\/\/\s?/, '').trim(), time: e.time })))
}

export type ProbeAccuracy = {
  maximum: number
  minimum: number
  range: number
  average: number
  median: number
  deviation: number
  samples: number | null
  at: string | null
  time: number
  /** Each sample's trigger height, in order, when the console still has them. */
  points: number[]
}

const NUM = '(-?[\\d.]+)'
const ACCURACY = new RegExp(`probe accuracy results: maximum ${NUM}, minimum ${NUM}, range ${NUM}, average ${NUM}, median ${NUM}, standard deviation ${NUM}`, 'i')
export const ACCURACY_START = /^PROBE_ACCURACY at X:(-?[\d.]+) Y:(-?[\d.]+) Z:(-?[\d.]+) \(samples=(\d+)/
/** A probe's report of one sample, which Klipper prints for each of PROBE_ACCURACY's samples. */
export const PROBE_SAMPLE = /^probe at -?[\d.]+,-?[\d.]+ is z=(-?[\d.]+)$/

/** The latest PROBE_ACCURACY result, with where it probed and how many samples, when the console still has them. */
export function lastProbeAccuracy(lines: { text: string; time: number }[]): ProbeAccuracy | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = ACCURACY.exec(lines[i].text)
    if (!m) continue
    let samples: number | null = null
    let at: string | null = null
    let points: number[] = []
    for (let j = i - 1; j >= 0 && j >= i - 400; j--) {
      const s = ACCURACY_START.exec(lines[j].text)
      if (s) {
        samples = Number(s[4])
        at = `X${Math.round(Number(s[1]))} Y${Math.round(Number(s[2]))}`
        points = lines.slice(j + 1, i).flatMap((l) => {
          const p = PROBE_SAMPLE.exec(l.text)
          return p ? [Number(p[1])] : []
        })
        // A partial set, such as one the console pushed out the start of, would draw the wrong spread.
        if (points.length !== samples) points = []
        break
      }
    }
    const [maximum, minimum, range, average, median, deviation] = m.slice(1).map(Number)
    return { maximum, minimum, range, average, median, deviation, samples, at, time: lines[i].time, points }
  }
  return null
}

const SAMPLE_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500]

/** The axis around the median of probe accuracy's samples: a round step in µm and a limit of at most three steps either side that holds every sample. */
export function sampleScale(deviations: number[]) {
  const reach = Math.max(0, ...deviations.map(Math.abs)) * 1.15
  const step = SAMPLE_STEPS.find((s) => Math.ceil(reach / s) <= 3) ?? Math.ceil(reach / 3)
  return { step, limit: Math.max(step, Math.ceil(reach / step) * step) }
}

/** A screw from [screws_tilt_adjust] or [bed_screws]: its key (screw1…), name, and place on the bed. */
export type BedScrew = { key: string; name: string; x: number; y: number }

// Klipper's name for a screw the config doesn't name.
const UNNAMED = /^screw at -?[\d.]+,-?[\d.]+$/

/** The screws a [screws_tilt_adjust] or [bed_screws] section sets, each named from its config or else "Screw N". */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function configScrews(config: Record<string, any> | undefined): BedScrew[] {
  const screws: BedScrew[] = []
  for (let i = 1; Array.isArray(config?.[`screw${i}`]); i++) {
    const key = `screw${i}`
    const name = config?.[`${key}_name`]
    screws.push({ key, name: typeof name === 'string' && name && !UNNAMED.test(name) ? name : t('tune.helpers.screw_n', { n: i }), x: config?.[key][0], y: config?.[key][1] })
  }
  return screws
}

/** A screw turned less than this many minutes of a turn counts as level. */
export const LEVEL_MINUTES = 6

export type TiltScrew = BedScrew & { z: number | null; sign: 'CW' | 'CCW' | null; adjust: string | null; minutes: number | null; isBase: boolean; relativeZ: number | null; level: boolean }

/**
 * Screws from [screws_tilt_adjust] with SCREWS_TILT_CALCULATE's results. Klipper reports results keyed screw1…,
 * and an empty list before the first run.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function tiltScrews(config: Record<string, any> | undefined, status: Record<string, any> | undefined): TiltScrew[] {
  const results = status?.results && typeof status.results === 'object' && !Array.isArray(status.results) ? status.results : {}
  const screws: TiltScrew[] = configScrews(config).map((screw) => {
    const r = results[screw.key]
    const [h, m] = typeof r?.adjust === 'string' ? r.adjust.split(':').map(Number) : [NaN, NaN]
    const minutes = Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
    const isBase = !!r?.is_base
    return {
      ...screw,
      z: typeof r?.z === 'number' ? r.z : null,
      sign: r?.sign === 'CW' || r?.sign === 'CCW' ? r.sign : null,
      adjust: typeof r?.adjust === 'string' ? r.adjust : null,
      minutes,
      isBase,
      relativeZ: null,
      level: !isBase && minutes != null && minutes < LEVEL_MINUTES,
    }
  })
  const base = screws.find((s) => s.isBase)?.z
  if (base != null) for (const s of screws) s.relativeZ = s.z != null ? s.z - base : null
  return screws
}

/** What a check found: whether it has results, how many screws need turning, and the largest height off the base screw. */
export function screwSummary(screws: TiltScrew[]) {
  const measured = screws.filter((s) => s.relativeZ != null)
  const checked = measured.length > 0 && screws.some((s) => s.isBase)
  return {
    checked,
    toTurn: checked ? screws.filter((s) => !s.isBase && !s.level).length : 0,
    maxDeviation: checked ? Math.max(...measured.map((s) => Math.abs(s.relativeZ!))) : null,
  }
}

/** Minutes of a turn as Klipper writes them, 75 as 01:15. */
export const formatTurn = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** A height against the base screw with its sign, a real minus for below. */
export const formatOffset = (z: number) => `${z < 0 ? '\u2212' : '+'}${Math.abs(z).toFixed(3)}`

/** Klipper's report of one probe, with where the toolhead was. */
export const PROBE_AT = /^probe at (-?[\d.]+),(-?[\d.]+) is z=-?[\d.]+$/

/** The screw nearest a point. */
export function nearestScrew(screws: BedScrew[], x: number, y: number) {
  let best = 0
  for (let i = 1; i < screws.length; i++) if (Math.hypot(screws[i].x - x, screws[i].y - y) < Math.hypot(screws[best].x - x, screws[best].y - y)) best = i
  return best
}

/** The screw SCREWS_TILT_CALCULATE is probing: the one nearest its latest probe since `since`, or the first before any. */
export function probingScrew(screws: BedScrew[], lines: { text: string; time: number }[], since: number) {
  for (let i = lines.length - 1; i >= 0 && lines[i].time >= since; i--) {
    const m = PROBE_AT.exec(lines[i].text)
    if (m) return nearestScrew(screws, Number(m[1]), Number(m[2]))
  }
  return 0
}

/**
 * The screws BED_SCREWS_ADJUST has accepted: the `accepted` screws just before the current one, wrapping round, as
 * Klipper starts again at the first screw and keeps its count. ADJUSTED briefly reports -1.
 */
export function acceptedScrews(current: number, accepted: number, total: number) {
  const set = new Set<number>()
  for (let i = 1; i <= Math.min(Math.max(0, accepted), total); i++) set.add((((current - i) % total) + total) % total)
  return set
}

export type EndstopQuery = Record<string, string | number>

/**
 * The endstops to show: a Refresh's answer while the printer's last QUERY_ENDSTOPS is still the one it answered over,
 * else that last query, so a later query from the console shows too.
 */
export function endstopStates(last: EndstopQuery | undefined, queried: { states: Record<string, string>; over: string } | null): Record<string, string> | null {
  if (queried && queried.over === JSON.stringify(last ?? null)) return queried.states
  return last && Object.keys(last).length ? Object.fromEntries(Object.entries(last).map(([k, v]) => [k, v === 1 || v === 'TRIGGERED' ? 'TRIGGERED' : 'open'])) : null
}
