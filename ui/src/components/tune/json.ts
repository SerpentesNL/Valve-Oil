// Reading the JSON files Tune's tools write, where a missing or misshapen field reads as absent.

export type Json = unknown
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Obj = Record<string, any>

export const isObj = (v: Json): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
export const num = (v: Json): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
/** Numbers, NaN where an entry isn't one (null in the file). */
export const nums = (v: Json): number[] => (Array.isArray(v) ? v.map((x) => (typeof x === 'number' && Number.isFinite(x) ? x : NaN)) : [])
export const pair = (v: Json): [number, number] | null => {
  const p = nums(v)
  return p.length === 2 && p.every(Number.isFinite) ? [p[0], p[1]] : null
}
export const strings = (v: Json): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** A session stamp (20261208-011209) as local time in ms. */
export function sessionTime(session: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})[-_](\d{2})(\d{2})(\d{2})/.exec(session)
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m
  const time = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)).getTime()
  return Number.isFinite(time) ? time : null
}
