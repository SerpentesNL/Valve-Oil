import { lazy, Suspense, useState } from 'react'
import { Loading, Segmented } from '../components/ui'
import { FileBrowser, rootLabel } from '../components/files/FileBrowser'
import { PrintDialog } from '../components/PrintDialog'
import { parentOf } from '../components/files/fs'
import { href, navigate, useSubPath } from '../lib/router'
import { usePrinter } from '../state/printer'
import { DashboardPage, type PageDefinition, type GridDefinition } from '../dashboard'
import { t } from '../i18n'

// Both are heavy and only needed on their own routes.
const ConfigEditor = lazy(() => import('../components/editor/ConfigEditor').then((m) => ({ default: m.ConfigEditor })))
const GcodePreview = lazy(() => import('./GcodePreview').then((m) => ({ default: m.GcodePreview })))
const ROOTS = ['gcodes', 'config', 'config_examples', 'docs']
const rootTab = (root: string) => ({ value: root, label: root === 'gcodes' ? 'G-code' : rootLabel(root) })
const segs = (path: string) => (path ? path.split('/') : [])
const workspace = (id: string): GridDefinition => ({ mode: 'flow', columns: 1, gap: 14, placements: [{ id, x: 0, y: 0, width: 1, sizing: id === 'browser' ? 'intrinsic' : 'fill' }] })

/** Files, preview and editor are alternate registered workspaces on the same page. */
export function FilesScreen() {
  const sub = useSubPath()
  const registered = usePrinter((s) => s.server?.registered_directories ?? [])
  const roots = (registered.length ? ROOTS.filter((r) => r === 'gcodes' || registered.includes(r)) : ROOTS).map(rootTab)
  const [printing, setPrinting] = useState<string | null>(null)
  const root = roots.some((r) => r.value === sub[0]) ? sub[0] : 'gcodes'
  const path = root === sub[0] ? sub.slice(1).join('/') : ''
  const preview = sub[0] === 'preview'
  const edit = sub[0] === 'edit' && !!sub[1]
  const id = preview ? 'preview' : edit ? 'editor' : 'browser'
  const loading = <Loading className="py-16" size={22} />
  const definition: PageDefinition<'files'> = {
    route: 'files',
    title: id === 'browser' ? t('files.screen.title') : undefined,
    actions: id === 'browser' ? <Segmented value={root} label={t('files.screen.roots')} options={roots.map((r) => ({ ...r, href: href('files', r.value) }))} /> : undefined,
    allowedKinds: [id],
    blocks: [{ id, kind: 'region', widget: id }],
    registry: {
      [id]: { kind: 'region', render: () => id === 'preview' ? (
        <Suspense fallback={loading}><GcodePreview path={sub.slice(1).join('/')} /></Suspense>
      ) : id === 'editor' ? (
        <Suspense fallback={loading}>
          <ConfigEditor key={`${sub[1]}/${sub.slice(2).join('/')}`} root={sub[1]} path={sub.slice(2).join('/')} onClose={() => navigate('files', sub[1], ...segs(parentOf(sub.slice(2).join('/'))))} />
        </Suspense>
      ) : <>
        <FileBrowser key={root} root={root} path={path} dirHref={(p) => href('files', root, ...segs(p))} editHref={(p) => href('files', 'edit', root, ...segs(p))} previewHref={(p) => href('files', 'preview', ...segs(p))} onPrint={setPrinting} />
        {printing && <PrintDialog filename={printing} onClose={() => setPrinting(null)} />}
      </> },
    },
    template: { id, sizes: { desktop: workspace(id), tablet: workspace(id), phone: workspace(id) } },
  }
  return <DashboardPage definition={definition} />
}
