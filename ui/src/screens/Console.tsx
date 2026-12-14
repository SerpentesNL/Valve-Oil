import { useState } from 'react'
import { ArrowDownUp, BookOpen, Copy, Eraser, Search, X } from 'lucide-react'
import { useMedia } from '../lib/browser'
import { Dialog } from '../components/ui'
import { toast } from '../components/toast'
import { ConsoleOutput } from '../components/console/ConsoleOutput'
import { CommandInput } from '../components/console/CommandInput'
import { CommandList } from '../components/console/CommandList'
import { FilterMenu, FiltersDialog } from '../components/console/Filters'
import { useConsoleEntries, useConsoleSettings, useGcodeHelp } from '../components/console/store'
import type { ConsoleEntry } from '../components/console/model'
import { copyText } from '../components/console/clipboard'
import { useDebounced } from '../components/visibility'
import { DashboardPage, type GridDefinition, type PageDefinition } from '../dashboard'
import '../components/console/console.css'
import { locale, t } from '../i18n'

export function consoleLayout(flip: boolean, wide: boolean): GridDefinition {
  return { mode: 'flow', columns: wide ? 2 : 1, gap: 14, placements: [
    { id: flip ? 'input' : 'output', x: 0, y: 0, width: 1, sizing: flip ? 'intrinsic' : 'fill' },
    { id: flip ? 'output' : 'input', x: 0, y: 1, width: 1, sizing: flip ? 'fill' : 'intrinsic' },
    ...(wide ? [{ id: 'commands', x: 1, y: 0, width: 1, sizing: 'fill' as const }] : []),
  ] }
}

/** Full scrollback, filters and command history, with one mounted input through Flip. */
export function ConsoleScreen() {
  const [search, setSearch] = useState('')
  const [manage, setManage] = useState(false)
  const [list, setList] = useState(false)
  const settings = useConsoleSettings()
  const filter = useDebounced(search)
  const { shown, loaded } = useConsoleEntries(filter)
  const { known } = useGcodeHelp()
  const desktop = useMedia('(min-width: 768px)')
  const wide = useMedia('(min-width: 1280px)')
  const definition: PageDefinition<'console'> = {
    route: 'console',
    title: t('console.title'),
    actions: <>
      <div className="relative min-w-[140px] flex-1 sm:max-w-[240px] sm:flex-none">
        <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3" />
        <input className="field py-1.5! pr-7! pl-8!" placeholder={t('console.search')} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('console.search')} spellCheck={false} />
        {search && <button className="iconbtn absolute top-1/2 right-0.5 h-7 w-7 -translate-y-1/2" onClick={() => setSearch('')} aria-label={t('console.clear_search')}><X size={14} /></button>}
      </div>
      <FilterMenu onManage={() => setManage(true)} />
      <button className={`btn btn-sm ${settings.flip ? 'text-accent-ink' : ''}`} onClick={() => settings.setFlip(!settings.flip).catch(() => {})} title={t('console.flip_hint')} aria-pressed={settings.flip}><ArrowDownUp size={14} /><span className="max-sm:hidden">{t('console.flip')}</span></button>
      <button className="btn btn-sm" onClick={() => copyLines(shown)} disabled={!shown.length} title={t('console.copy_hint')}><Copy size={14} /><span className="max-sm:hidden">{t('console.copy')}</span></button>
      <button className="btn btn-sm" onClick={() => settings.clear().catch(() => {})} title={t('console.clear_hint')}><Eraser size={14} /><span className="max-sm:hidden">{t('console.clear')}</span></button>
      {!wide && <button className="btn btn-sm" onClick={() => setList(true)}><BookOpen size={14} />{t('console.commands')}</button>}
    </>,
    allowedKinds: ['input', 'output', 'commands'],
    blocks: ['input', 'output', 'commands'].map((id) => ({ id, kind: 'region', widget: id })),
    registry: {
      input: { kind: 'region', render: () => <section className="card p-3!"><CommandInput autoFocus={desktop} dropUp={!settings.flip} /></section> },
      output: { kind: 'region', render: () => <section className="card flex min-h-0 flex-col p-3!"><ConsoleOutput className="flex-1" entries={shown} known={known} search={filter} flip={settings.flip} empty={!loaded ? t('common.loading') : filter ? t('console.no_match') : t('console.empty')} />
        <FiltersDialog open={manage} onClose={() => setManage(false)} />
        <Dialog open={list && !wide} onClose={() => setList(false)} title={t('console.commands')} size="wide"><CommandList className="h-[min(70dvh,640px)]" onPick={() => setList(false)} /></Dialog>
      </section> },
      commands: { kind: 'region', render: () => <section className="card flex min-h-0 flex-col"><h3 className="card-title"><BookOpen size={14} /> {t('console.commands')}</h3><CommandList className="flex-1" /></section> },
    },
    template: { id: 'console', sizes: { desktop: consoleLayout(settings.flip, wide), tablet: consoleLayout(settings.flip, wide), phone: consoleLayout(settings.flip, false) } },
  }
  return <DashboardPage definition={definition} />
}

function copyLines(entries: ConsoleEntry[]) {
  const text = entries.map((e) => `${e.time ? new Date(e.time * 1000).toLocaleTimeString(locale()) + ' ' : ''}${e.type === 'command' ? '$ ' : ''}${e.message}`).join('\n')
  copyText(text).then(
    () => toast(t('console.copied', { count: entries.length })),
    () => toast(t('console.copy_failed'), 'error'),
  )
}
