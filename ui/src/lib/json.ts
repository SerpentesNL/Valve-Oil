// Guards for JSON from the printer and its services, which this page can't trust to have the shape it expects.

/** A plain object: not null, not an array. */
export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The value when it's a plain object, else an empty one. */
export const record = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {})

/** The value when it's a finite number, else null. */
export const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

/** The value when it's a string, else ''. */
export const text = (value: unknown): string => (typeof value === 'string' ? value : '')
