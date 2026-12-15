// A print paused because a QIDI Box slot or the external spool ran out, and the sources it can continue from. Valve
// Oil's vo_box_runout_continue reports the pause and works out the choices, by the material family that ran out. Its
// VO_RUNOUT_CONTINUE saves the chosen slot for the running tool and resumes, so QIDI's resume loads it, and refuses a
// slot it didn't offer. Slot 16 is the external spool.
import { QIDI_BOX_EXTERNAL_SLOT } from '../qidi/qidi-box'

export interface RunoutStatus {
  /** What ran out: a Box slot, or the external spool with a Box connected. */
  source: 'box' | 'external'
  /** The slot that ran out, 16 for the external spool. */
  slot: number
  tool: number
  /** The material family that ran out, or '' when its filament has no type, so every loaded slot is offered. */
  family: string
  /** The slots VO_RUNOUT_CONTINUE takes, in order, 16 for the external spool. */
  choices: number[]
  /** The slot the runout setting (vo_box_runout) would pick, already first in choices, or null. */
  suggested: number | null
  /** The slot VO_RUNOUT_CONTINUE is loading, or null. */
  continuing: number | null
  /** Why the last continue didn't load, or ''. */
  error: string
}

const isSlot = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= QIDI_BOX_EXTERNAL_SLOT

/** The runout the paused print waits on, from vo_box_runout_continue's status and print_stats.state, or null. */
export function runoutStatus(r: Record<string, unknown> | undefined, printState: unknown): RunoutStatus | null {
  if (printState !== 'paused' || r?.runout !== true || !isSlot(r.runout_slot)) return null
  const slot = r.runout_slot
  return {
    source: r.source === 'external' || slot === QIDI_BOX_EXTERNAL_SLOT ? 'external' : 'box',
    slot,
    tool: Number(r.tool),
    family: typeof r.family === 'string' ? r.family : '',
    choices: Array.isArray(r.choices) ? r.choices.filter(isSlot) : [],
    suggested: isSlot(r.suggested) ? r.suggested : null,
    continuing: isSlot(r.continuing) ? r.continuing : null,
    error: typeof r.error === 'string' ? r.error : '',
  }
}

/**
 * Whether the print's Resume can still help: it reloads the slot that ran out, so after a Box slot runout it needs
 * filament at that slot's inlet, and it shows only when the slot isn't already offered as a new spool. After an external
 * spool runout Resume is how the print carries on.
 */
export function retryOffered(runout: RunoutStatus, present: boolean) {
  return runout.source === 'external' || (present && !runout.choices.includes(runout.slot))
}

/** A slot's saved backup order and the slots it can take, as Klipper reports them. */
export function backupSource(r: Record<string, unknown> | undefined, source: number) {
  const slots = (field: unknown) => {
    if (!field || typeof field !== 'object') return null
    const values: unknown = (field as Record<number, unknown>)[source]
    return Array.isArray(values) && values.every((n) => isSlot(n) && n !== source && n !== QIDI_BOX_EXTERNAL_SLOT)
      ? values as number[] : null
  }
  const candidates = slots(r?.backup_candidates)
  const order = slots(r?.backup_orders) ?? []
  const editable = r?.backup_editable === true ? candidates : null
  // Backups shows only when there's an order to change or a spool to add.
  return { order, candidates: editable, offered: !!editable && (order.length > 0 || editable.length > 0) }
}

export function moveBackup(order: number[], slot: number, to: number) {
  const from = order.indexOf(slot)
  if (from < 0 || from === to || to < 0 || to >= order.length) return order
  const next = order.slice()
  next.splice(from, 1)
  next.splice(to, 0, slot)
  return next
}

export const backupCommand = (slot: number, order: number[]) =>
  `VO_BOX_BACKUPS SLOT=${slot} ORDER=${order.join(',') || 'clear'}`
