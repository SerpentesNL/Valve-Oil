// The Diagnostics check: Valve Oil's status service reads the printer's logs for its known fault signatures
// (installer/runtime/diagnostics.py, run by rust/vo-services/src/status/jobs.rs at GET and POST api/diagnostics). This
// file reads what the service sends, defensively, as src/qidi/vo-status.ts does: a body it doesn't understand is no check,
// a finding without an id or title is left out, and an unknown severity reads as "info". The service's text (titles,
// meanings, what to do, details, log lines, errors) is English and is shown as it arrives.
//
// Kept free of the printer store, so its tests don't load src/state/printer.ts.
import { isRecord, text } from '../../lib/json'

export type FaultCheckSince = 'all' | 'day' | 'start'
export type FaultCheckState = 'idle' | 'running' | 'done' | 'failed'
/** fault: needs the operator; fixed: fixed by the release installed now; repaired: Valve Oil repaired it each time. */
export type FaultSeverity = 'fault' | 'fixed' | 'repaired' | 'info'

export const FAULT_CHECK_SINCE: readonly FaultCheckSince[] = ['start', 'day', 'all']
export const FAULT_SEVERITIES: readonly FaultSeverity[] = ['fault', 'fixed', 'repaired', 'info']
/** How often the card asks again while a check runs. */
export const FAULT_CHECK_POLL_MS = 2000

/**
 * How long until the card asks about a running check again: not while the page is hidden, at once when it shows again
 * after being hidden, and otherwise after FAULT_CHECK_POLL_MS.
 */
export const faultCheckPollDelay = (shown: boolean, wasHidden: boolean): number | null => (!shown ? null : wasHidden ? 0 : FAULT_CHECK_POLL_MS)

export interface FaultFinding {
  id: string
  title: string
  severity: FaultSeverity
  meaning: string
  action: string
  /** A web address, only when it is one. */
  docs: string | null
  count: number
  /** Log times, "YYYY-MM-DD HH:MM:SS" in the printer's time. */
  first: string | null
  last: string | null
  details: string[]
  evidence: string[]
}

export interface FaultChecked {
  /** The first and last log times read, in the printer's time. */
  from: string | null
  to: string | null
  /** Whether the whole period asked for was read. */
  complete: boolean
  /** "time": the check stopped at its time limit. */
  stopped: 'time' | null
}

export interface FaultResult {
  checked: FaultChecked
  /** Most severe first. */
  findings: FaultFinding[]
}

export interface FaultCheck {
  state: FaultCheckState
  finished_at: string | null
  error: string | null
  /** null while running or failed, and when the service sent a result this page doesn't read. */
  result: FaultResult | null
  report: string | null
}

const STATES: readonly string[] = ['idle', 'running', 'done', 'failed']

const optionalText = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item !== '') : [])
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0)

const webAddress = (value: unknown): string | null => {
  const url = optionalText(value)
  if (!url) return null
  try {
    const protocol = new URL(url).protocol
    return protocol === 'https:' || protocol === 'http:' ? url : null
  } catch {
    return null
  }
}

const parseFinding = (value: unknown): FaultFinding | null => {
  if (!isRecord(value)) return null
  const id = optionalText(value.id)
  const title = optionalText(value.title)
  if (!id || !title) return null
  return {
    id,
    title,
    severity: FAULT_SEVERITIES.includes(value.severity as FaultSeverity) ? (value.severity as FaultSeverity) : 'info',
    meaning: text(value.meaning),
    action: text(value.action),
    docs: webAddress(value.docs),
    count: count(value.count),
    first: optionalText(value.first),
    last: optionalText(value.last),
    details: texts(value.details),
    evidence: texts(value.evidence),
  }
}

const parseChecked = (value: unknown): FaultChecked => {
  const checked = isRecord(value) ? value : {}
  return {
    from: optionalText(checked.from),
    to: optionalText(checked.to),
    // A result that doesn't say it read everything didn't.
    complete: checked.complete === true,
    stopped: checked.stopped === 'time' ? 'time' : null,
  }
}

/** The checker's result (its schema 1), or null for anything else. */
const parseResult = (value: unknown): FaultResult | null => {
  if (!isRecord(value) || value.schema !== 1) return null
  const findings = (Array.isArray(value.findings) ? value.findings : []).map(parseFinding).filter((f): f is FaultFinding => f !== null)
  // Array.prototype.sort is stable, so findings of one severity keep the checker's order.
  findings.sort((a, b) => FAULT_SEVERITIES.indexOf(a.severity) - FAULT_SEVERITIES.indexOf(b.severity))
  return { checked: parseChecked(value.checked), findings }
}

/** GET or POST api/diagnostics's body, or null when it isn't a check this page understands. */
export const parseFaultCheck = (value: unknown): FaultCheck | null => {
  if (!isRecord(value) || !STATES.includes(value.state as string)) return null
  const state = value.state as FaultCheckState
  return {
    state,
    finished_at: optionalText(value.finished_at),
    error: optionalText(value.error),
    result: state === 'done' ? parseResult(value.result) : null,
    report: state === 'done' ? optionalText(value.report) : null,
  }
}

/** The report's file name: valve-oil-diagnostics-<UTC yyyymmddThhmmssZ>.txt, from when the check finished. */
export const faultReportName = (finishedAt: string | null, now: Date = new Date()): string => {
  const finished = finishedAt ? new Date(finishedAt) : null
  const when = finished && Number.isFinite(finished.getTime()) ? finished : now
  return `valve-oil-diagnostics-${when.toISOString().replace(/[-:]|\.\d+/g, '')}.txt`
}
