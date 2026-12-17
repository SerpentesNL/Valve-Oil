// The operator's own macros on this printer: vo_user_macros' status (what Klipper loaded and what it couldn't) and the
// file it loads them from, read again whenever Klipper loads it again.

import { useEffect } from 'react'
import { createStore, useStore } from '../lib/store'
import { client, runGcode, usePrinter } from './printer'
import { writeText } from './files'
import { parseMacros, replaceMacro, USER_MACROS_FILE, type FileMacro, type UserMacro, type UserMacrosStatus } from '../components/control/user-macros'
import { t } from '../i18n'

const OBJECT = 'vo_user_macros'

/** vo_user_macros' status, or null when this printer's Klipper doesn't have it. */
export function useUserMacrosStatus(): UserMacrosStatus | null {
  return usePrinter((s) => (s.status[OBJECT] as UserMacrosStatus | undefined) ?? null)
}

/** Whether Klipper has vo_user_macros, so macros can be added. */
export const useUserMacrosAvailable = () => usePrinter((s) => s.objects.includes(OBJECT) || !!s.status[OBJECT])

type FileState = { generation: number | null; text: string | null; macros: FileMacro[] }
const file = createStore<FileState>({ generation: null, text: null, macros: [] })
let reading: number | null = null

/** The file as Moonraker has it now; a file that isn't there yet is empty. */
async function readFile(): Promise<string> {
  const r = await fetch(client.fileUrl('config', USER_MACROS_FILE), { cache: 'no-store' })
  if (r.status === 404) return ''
  if (!r.ok) throw new Error(t('files.ops.open_failed', { path: USER_MACROS_FILE, status: r.status }))
  return r.text()
}

function load(generation: number) {
  if (reading === generation || file.get().generation === generation) return
  reading = generation
  readFile().then(
    (text) => reading === generation && file.set({ generation, text, macros: parseMacros(text) }),
    () => {
      if (reading === generation) reading = null
    },
  )
}

/** The macros in the file, read again each time Klipper loads it. Empty until it's read. */
export function useUserMacroFile(): FileState {
  const generation = useUserMacrosStatus()?.generation ?? null
  useEffect(() => {
    if (generation != null) load(generation)
  }, [generation])
  return useStore(file, (s) => s)
}

async function query(): Promise<UserMacrosStatus> {
  const r = await client.call<{ status: Record<string, UserMacrosStatus> }>('printer.objects.query', { objects: { [OBJECT]: null } })
  return r.status[OBJECT]
}

/**
 * Puts one macro into the file (or takes it out, with `next` null), then has Klipper load the file again. The file is
 * read fresh first, so a macro saved elsewhere meanwhile stays. Returns what Klipper said about this macro: null when
 * it loaded, else its error.
 */
export async function saveUserMacro(name: string | null, next: UserMacro | null): Promise<string | null> {
  const text = await readFile()
  const updated = replaceMacro(text, name, next)
  if (updated !== text) await writeText('config', USER_MACROS_FILE, updated)
  await runGcode('VO_USER_MACROS_RELOAD')
  const status = await query()
  file.set({ generation: status.generation, text: updated, macros: parseMacros(updated) })
  if (!next) return null
  return status.errors.find((e) => e.name.toLowerCase() === next.name.toLowerCase())?.message ?? null
}
