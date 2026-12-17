import type { ReactNode } from 'react'

/** A row of the Updates card under a line: what it is, and its action with a note under it, such as why it's off. */
export function CardRow({ title, sub, action, note }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; note?: ReactNode }) {
  return (
    <>
      <div className="sep my-2" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-1">
        <div className="min-w-[180px] flex-1">
          <div className="font-medium">{title}</div>
          {sub && <div className="text-[12.5px] text-ink-3">{sub}</div>}
        </div>
        {action && (
          <div className="ml-auto grid max-w-[320px] justify-items-end gap-1">
            {action}
            {note && <div className="text-right text-[12px] text-ink-3">{note}</div>}
          </div>
        )}
      </div>
    </>
  )
}
