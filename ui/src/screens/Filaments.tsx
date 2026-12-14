import { ChevronLeft } from 'lucide-react'
import { useFilamentsRegions } from '../components/box/filaments/FilamentsRegions'
import { DashboardPage, type GridDefinition, type PageDefinition } from '../dashboard'
import { href } from '../lib/router'
import { t } from '../i18n'

const layout: GridDefinition = { mode: 'flow', columns: 1, gap: 14, placements: [
  { id: 'notices', x: 0, y: 0, width: 1, sizing: 'intrinsic' },
  { id: 'library', x: 0, y: 1, width: 1, sizing: 'intrinsic' },
] }

export function FilamentsScreen() {
  const { notices, library, dialogs } = useFilamentsRegions()
  const definition: PageDefinition<'filaments'> = {
    route: 'filaments',
    title: <span className="flex items-center gap-1.5">
      <a href={href('home')} className="iconbtn h-8 w-8" title={t('box.filaments.back_home')} aria-label={t('box.filaments.back_home')}><ChevronLeft size={18} /></a>
      {t('box.filaments.library_title')}
    </span>,
    allowedKinds: ['notices', 'library'],
    blocks: ['notices', 'library'].map((id) => ({ id, kind: 'region', widget: id })),
    registry: {
      notices: { kind: 'region', render: () => notices },
      library: { kind: 'region', render: () => <>{library}{dialogs}</> },
    },
    template: { id: 'library', sizes: { desktop: layout, tablet: layout, phone: layout } },
  }
  return <DashboardPage definition={definition} />
}
