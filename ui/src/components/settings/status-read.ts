import { useCallback, useEffect, useState } from 'react'
import { statusRequest } from '../../state/valve-oil'
import { errorText } from '../../lib/browser'
import { VoStatusRequestError } from '../../qidi/vo-status'
import { t, type MessageKey } from '../../i18n'

/**
 * What one of the status service's GET endpoints last said, read when the section opens and again on `load`. `absent`
 * is an older Valve Oil whose service doesn't have it (a 404), and so is an answer `parse` can't read unless
 * `unreadable` gives the error to show for one. `failures` counts the reads that failed, and `onAnswer` runs on each
 * one that didn't.
 */
export function useStatusRead<T>(path: string, parse: (raw: unknown) => T | null, { unreadable, onAnswer }: { unreadable?: MessageKey; onAnswer?: () => void } = {}) {
  const [value, setValue] = useState<T | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [absent, setAbsent] = useState(false)
  const [error, setError] = useState('')
  const [failures, setFailures] = useState(0)

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const parsed = parse(await statusRequest(path, 'GET', signal))
      if (signal?.aborted) return
      setAbsent(false)
      onAnswer?.()
      if (parsed) {
        setValue(parsed)
        setError('')
      } else if (unreadable) setError(t(unreadable))
      else setAbsent(true)
    } catch (e) {
      if (signal?.aborted) return
      if (e instanceof VoStatusRequestError && e.status === 404) setAbsent(true)
      else {
        setError(errorText(e))
        setFailures((n) => n + 1)
      }
    }
    setLoaded(true)
    // The path, the parser, and what's passed with them don't change while the section is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  return { value, setValue, loaded, absent, setAbsent, error, setError, failures, load }
}
