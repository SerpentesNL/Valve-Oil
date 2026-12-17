// Reading the JSON files Tune's tools write, where a missing or misshapen field reads as absent.

export type Json = unknown
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Obj = Record<string, any>

export const isObj = (v: Json): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

/** A session stamp (20261208-011209) as local time in ms. */
export function sessionTime(session: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})[-_](\d{2})(\d{2})(\d{2})/.exec(session)
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m
  const time = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)).getTime()
  return Number.isFinite(time) ? time : null
}
