import { lazy, Suspense, type ReactNode } from 'react'
import { Loading, Segmented } from '../components/ui'
import { href, useSubPath } from '../lib/router'
import { BoxToolsCard } from '../components/box/BoxTools'
import { useBox } from '../state/box'
import { usePrinter } from '../state/printer'
import { ToolheadCard, ExtruderCard, ZOffsetCard, SpeedFlowCard, ToolsMenu } from '../components/control/Move'
import { TemperatureChartCard, HeatersCard, TemperatureFansCard, SensorsCard, TempsActions } from '../components/control/Thermals'
import { FansCard, PinsCard, LedsCard, LED_TYPES, useOutputs, usePins } from '../components/control/Outputs'
import { MacrosActions, MacrosTab } from '../components/control/Macros'
import { LimitsCard, RunoutCard, RetractCard } from '../components/control/Limits'
import { DashboardPage, type PageDefinition, type GridDefinition } from '../dashboard'
import { t, type MessageKey } from '../i18n'

// The macro editor and its CodeMirror load only when a macro is opened.
const MacroEditor = lazy(() => import('../components/control/MacroEditor').then((m) => ({ default: m.MacroEditor })))

type Tab = 'move' | 'temps' | 'outputs' | 'macros' | 'limits'
const TABS: { value: Tab; labelKey: MessageKey; actions?: () => ReactNode }[] = [
  { value: 'move', labelKey: 'control.screen.tab_move', actions: () => <ToolsMenu /> },
  { value: 'temps', labelKey: 'control.screen.tab_temps', actions: () => <TempsActions /> },
  { value: 'outputs', labelKey: 'control.screen.tab_outputs' },
  { value: 'macros', labelKey: 'control.screen.tab_macros', actions: () => <MacrosActions /> },
  { value: 'limits', labelKey: 'control.screen.tab_limits' },
]

const REGIONS: Record<Tab, [string, () => ReactNode][]> = {
  move: [['toolhead', () => <ToolheadCard />], ['box-tools', () => <BoxToolsCard />], ['extruder', () => <ExtruderCard />], ['z-offset', () => <ZOffsetCard />], ['speed-flow', () => <SpeedFlowCard />]],
  temps: [['chart', () => <TemperatureChartCard />], ['heaters', () => <HeatersCard />], ['temperature-fans', () => <TemperatureFansCard />], ['sensors', () => <SensorsCard />]],
  outputs: [['fans', () => <FansCard />], ['pins', () => <PinsCard />], ['leds', () => <LedsCard />]],
  macros: [['macros', () => <MacrosTab />]],
  limits: [['limits', () => <LimitsCard />], ['runout', () => <RunoutCard />], ['retract', () => <RetractCard />]],
}

// The chart spans both lanes; the other cards flow independently in their lanes.
export function controlLayout(tab: Tab, columns: number): GridDefinition {
  const regions = REGIONS[tab]
  return { mode: 'flow', columns, gap: 14, placements: regions.map(([id], index) => ({
    id, x: columns === 1 || tab === 'macros' || (tab === 'temps' && index === 0) ? 0 : tab === 'temps' ? (index === 1 ? 0 : 1) : index === 0 ? 0 : 1,
    y: index, width: columns === 2 && (tab === 'macros' || (tab === 'temps' && index === 0)) ? 2 : 1, sizing: 'intrinsic',
  })) }
}

export function ControlScreen() {
  const path = useSubPath()
  if (path[0] === 'macros' && (path[1] === 'new' || (path[1] === 'edit' && path[2])))
    return (
      <Suspense fallback={<Loading className="py-16" size={22} />}>
        <MacroEditor name={path[1] === 'edit' ? path[2] : null} example={path[1] === 'new' ? path[2] : undefined} />
      </Suspense>
    )
  return <ControlTabs sub={path[0]} />
}

function ControlTabs({ sub }: { sub: string | undefined }) {
  const tab = TABS.find((item) => item.value === sub) ?? TABS[0]
  const box = useBox()
  const commands = usePrinter((state) => state.commands)
  const hasTools = box.managesTools && box.toolButtons.some(({ tool }) => commands.includes(`T${tool}`))
  const temperatureFans = usePrinter((state) => state.objects.some((object) => object.startsWith('temperature_fan ') && !object.slice(16).startsWith('_')))
  const pins = usePins().length > 0
  const leds = useOutputs(LED_TYPES).length > 0
  const retract = usePrinter((state) => !!state.settings.firmware_retraction && !!state.status.firmware_retraction)
  const optional: Record<string, boolean> = { 'box-tools': hasTools, 'temperature-fans': temperatureFans, pins, leds, retract }
  const regions = REGIONS[tab.value]
  const definition: PageDefinition<'control'> = {
    route: 'control',
    title: t('control.screen.title'),
    actions: <>
      <Segmented label={t('control.screen.title')} value={tab.value} options={TABS.map((item) => ({ value: item.value, label: t(item.labelKey), href: href('control', item.value) }))} />
      {tab.actions && <div className="flex flex-wrap gap-1.5">{tab.actions()}</div>}
    </>,
    allowedKinds: regions.map(([id]) => id),
    blocks: regions.map(([id]) => ({ id, kind: 'region', widget: id })),
    registry: Object.fromEntries(regions.map(([id, render]) => [id, { kind: 'region', render, available: optional[id] ?? true }])) as PageDefinition<'control'>['registry'],
    template: { id: tab.value, sizes: { desktop: controlLayout(tab.value, 2), tablet: controlLayout(tab.value, 2), phone: controlLayout(tab.value, 1) } },
  }
  return <DashboardPage definition={definition} />
}
