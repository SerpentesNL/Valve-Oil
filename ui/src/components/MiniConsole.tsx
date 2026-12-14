import { useMemo } from 'react'
import { Maximize2, Terminal } from 'lucide-react'
import { href } from '../lib/router'
import { t } from '../i18n'
import { ConsoleOutput } from './console/ConsoleOutput'
import { CommandInput } from './console/CommandInput'
import { useConsoleEntries, useConsoleSettings, useGcodeHelp } from './console/store'
import './console/console.css'
import { FoldTitle, useFold } from './home-deck/fold'

/** Home's folding card of recent printer messages, with the Console screen's filters and its command line. */
export function MiniConsole({ className = '', timestamps = false, limit = 150, hideTitle = false }: { className?: string; timestamps?: boolean; limit?: 50 | 100 | 150; hideTitle?: boolean }) {
  const [storedOpen, toggle] = useFold('vo-home-console-open')
  const open = hideTitle || storedOpen
  const Heading = hideTitle ? 'div' : 'h3'
  return (
    <section className={open ? `card grow flex flex-col gap-2.5 ${className}` : 'card folded'}>
      <Heading className="card-title m-0!">
        {!hideTitle && (
          <FoldTitle open={open} onToggle={toggle}>
            <Terminal size={14} /> {t('app.mini_console.title')}
          </FoldTitle>
        )}
        {open && (
          <a href={href('console')} className="iconbtn -my-1.5 ml-auto h-7 w-7" title={t('app.mini_console.open')} aria-label={t('app.mini_console.open')}>
            <Maximize2 size={14} />
          </a>
        )}
      </Heading>
      {/* Folded, the card filters no lines and asks Klipper for no command help. */}
      {open && <MiniConsoleBody timestamps={timestamps} limit={limit} />}
    </section>
  )
}

function MiniConsoleBody({ timestamps, limit }: { timestamps: boolean; limit: 50 | 100 | 150 }) {
  const { shown } = useConsoleEntries()
  const { flip } = useConsoleSettings()
  const { known } = useGcodeHelp()
  const recent = useMemo(() => shown.slice(-limit), [shown, limit])
  const input = <CommandInput compact dropUp={!flip} />
  return (
    <>
      {flip && input}
      <ConsoleOutput entries={recent} known={known} flip={flip} showTime={timestamps} className="grow-body min-h-[160px] flex-1 max-md:h-[300px] max-md:flex-none md:max-wide:h-0" />
      {!flip && input}
    </>
  )
}
