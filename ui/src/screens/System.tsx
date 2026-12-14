import { useEffect } from 'react'
import { Segmented } from '../components/ui'
import { DashboardPage, type PageDefinition, type Placement } from '../dashboard'
import { href, useSubPath } from '../lib/router'
import { useLoadSystemInfo } from '../components/system/system-info'
import { Overview } from '../components/system/Overview'
import { Services } from '../components/system/Services'
import { Logs } from '../components/system/Logs'
import { setScreenPopped } from '../components/system/screen-window'
import { Diagnostics } from '../components/system/Diagnostics'
import { openPopOut } from '../components/ssh-console/launcher'
import { t, type MessageKey } from '../i18n'

const TABS = ['overview', 'services', 'logs', 'diagnostics'] as const
type Tab = (typeof TABS)[number]

export function SystemScreen() {
  const [sub] = useSubPath()
  const tab: Tab = TABS.some((v) => v === sub) ? (sub as Tab) : 'overview'
  // Overview and Services show it; Logs and Diagnostics don't.
  useLoadSystemInfo(tab === 'overview' || tab === 'services')
  // The Printer screen and the SSH console were tabs here; a link to one opens its window.
  useEffect(() => {
    if (sub === 'screen') setScreenPopped(true)
    if (sub === 'ssh') openPopOut()
  }, [sub])
  const placements: Placement[] = [
    { id: 'tabs', x: 0, y: 0, width: 1, sizing: 'intrinsic' },
    { id: tab, x: 0, y: 1, width: 1, sizing: 'intrinsic' },
  ]
  const definition: PageDefinition<'system'> = {
    route: 'system', title: t('system.title'),
    allowedKinds: ['tabs', ...TABS],
    blocks: ['tabs', ...TABS].map((id) => ({ id, kind: 'region', widget: id })),
    registry: {
      tabs: { kind: 'region', render: () => <Segmented value={tab} label={t('system.title')} options={TABS.map((v) => ({ value: v, label: t(`system.tabs.${v}` as MessageKey), href: v === 'overview' ? href('system') : href('system', v) }))} /> },
      overview: { kind: 'region', render: () => <Overview /> },
      services: { kind: 'region', render: () => <Services /> },
      logs: { kind: 'region', render: () => <Logs /> },
      diagnostics: { kind: 'region', render: () => <Diagnostics /> },
    },
    template: { id: 'system', sizes: {
      desktop: { mode: 'flow', columns: 1, gap: 14, placements },
      tablet: { mode: 'flow', columns: 1, gap: 14, placements },
      phone: { mode: 'flow', columns: 1, gap: 14, placements },
    } },
  }
  return <DashboardPage definition={definition} />
}
