import type { ReactNode } from 'react'
import { Empty, Segmented } from '../components/ui'
import { DashboardPage, type PageDefinition, type Placement } from '../dashboard'
import { href, useSubPath } from '../lib/router'
import { useComponent, useHistoryFeed, useQueue } from '../state/history'
import { StatsCard } from '../components/history/StatsCard'
import { JobsCard } from '../components/history/JobsCard'
import { QueueTab } from '../components/history/QueueTab'
import { TimelapseTab } from '../components/history/TimelapseTab'
import { t } from '../i18n'

type Tab = 'jobs' | 'queue' | 'timelapse'

/** Print history and stats, Moonraker's job queue, and timelapses. */
export function HistoryScreen() {
  useHistoryFeed()
  const [sub] = useSubPath()
  const hasHistory = useComponent('history')
  const hasQueue = useComponent('job_queue')
  const hasTimelapse = useComponent('timelapse')
  const queued = useQueue((s) => s.jobs.length)
  const tabs: { value: Tab; label: ReactNode; href: string }[] = [
    { value: 'jobs', label: t('history.title'), href: href('history') },
    ...(hasQueue ? [{ value: 'queue' as const, label: <>{t('history.tab_queue')}{queued > 0 && <span className="pill tone-accent px-1.5 py-0 text-[11px]">{queued}</span>}</>, href: href('history', 'queue') }] : []),
    ...(hasTimelapse ? [{ value: 'timelapse' as const, label: t('history.tab_timelapse'), href: href('history', 'timelapse') }] : []),
  ]
  const tab: Tab = sub === 'queue' && hasQueue === true ? 'queue' : sub === 'timelapse' && hasTimelapse === true ? 'timelapse' : 'jobs'
  const ids = tab === 'jobs' ? (hasHistory === false ? ['unavailable'] : ['stats', 'jobs']) : [tab]
  const placements: Placement[] = ids.map((id, y) => ({ id, x: 0, y, width: 1, sizing: 'intrinsic' }))
  const definition: PageDefinition<'history'> = {
    route: 'history', title: t('history.title'),
    actions: tabs.length > 1 && <Segmented value={tab} options={tabs} label={t('history.sections')} />,
    allowedKinds: ['stats', 'jobs', 'queue', 'timelapse', 'unavailable'],
    blocks: ['stats', 'jobs', 'queue', 'timelapse', 'unavailable'].map((id) => ({ id, kind: 'region', widget: id })),
    registry: {
      stats: { kind: 'region', render: () => <StatsCard /> },
      jobs: { kind: 'region', render: () => <JobsCard /> },
      queue: { kind: 'region', available: hasQueue === true, render: () => <QueueTab /> },
      timelapse: { kind: 'region', available: hasTimelapse === true, render: () => <TimelapseTab /> },
      unavailable: { kind: 'region', render: () => <Empty>{t('history.no_component')}</Empty> },
    },
    template: { id: 'history', sizes: {
      desktop: { mode: 'flow', columns: 1, gap: 14, placements },
      tablet: { mode: 'flow', columns: 1, gap: 14, placements },
      phone: { mode: 'flow', columns: 1, gap: 14, placements },
    } },
  }
  return <DashboardPage definition={definition} />
}
