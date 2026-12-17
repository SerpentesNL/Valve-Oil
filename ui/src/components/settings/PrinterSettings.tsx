import { useMemo, type ReactNode } from 'react'
import { Activity, Bell, Box, CircleHelp, Fan, Gauge, Play, RotateCcw, Save, ShieldCheck } from 'lucide-react'
import { Stepper, Toggle } from '../ui'
import { attempt } from '../toast'
import { gcode } from '../control/gcode'
import { runGcode, usePrinter } from '../../state/printer'
import { useBoxPresent } from '../../state/box'
import { VO_SETTING_GROUPS, VO_SETTINGS, meshGridCommand, meshGridRange, meshGridStatus, meshGridValues, voDocUrl, voSettingCommand, voSettingInUse, voSettingValue, type MeshGridStatus, type Pair, type VoChoice, type VoMeshGrid, type VoSettingContext, type VoSettingGroup, type VoValueSetting } from '../../state/vo-settings'
import { Row, SettingsCard } from './common'
import { t, type MessageKey } from '../../i18n'

// Valve Oil's saved settings, the ones docs/settings.md lists, grouped as cards. Each is saved on the printer with
// SAVE_VARIABLE and takes effect at once unless it says otherwise. A printer without the hardware a setting is for
// doesn't show it.

// The status fields settings show as the value in use; the page follows only these, not every status update.
const IN_USE = VO_SETTINGS.flatMap((s) => (s.inUse ? [s.inUse] : []))

const GROUP_ICONS: Record<VoSettingGroup, ReactNode> = {
  print: <Play size={14} />,
  motion: <ShieldCheck size={14} />,
  fans: <Fan size={14} />,
  box: <Box size={14} />,
  alerts: <Bell size={14} />,
  calibration: <Gauge size={14} />,
  diagnostics: <Activity size={14} />,
}

export function PrinterSettings() {
  const objects = usePrinter((s) => s.objects)
  const closedLoop = usePrinter((s) => !!s.settings['closed_loop x'])
  const box = useBoxPresent()
  const variables = usePrinter((s) => s.status.save_variables?.variables ?? {})
  const inUseValues = usePrinter((s) => IN_USE.map(([object, field]) => s.status[object]?.[field]))
  const status = useMemo(() => {
    const out: Record<string, Record<string, unknown>> = {}
    IN_USE.forEach(([object, field], i) => ((out[object] ??= {})[field] = inUseValues[i]))
    return out
  }, [inUseValues])
  const ready = usePrinter((s) => s.klippy === 'ready')
  const gridStatus = usePrinter((s) => s.status.vo_bed_mesh_grid)
  const grid = useMemo(() => meshGridStatus(gridStatus), [gridStatus])
  const context: VoSettingContext = { objects, closedLoop, box, meshGrid: !!grid }
  const shown = VO_SETTINGS.filter((s) => !s.when || s.when(context))
  const value = (name: string) => {
    const setting = VO_SETTINGS.find((s) => s.name === name)
    return setting && setting.kind !== 'grid' ? voSettingValue(setting, variables) : undefined
  }

  return (
    <>
      <p className="m-0 text-[12.5px] text-ink-3">{t('settings.printer.intro')}</p>
      {VO_SETTING_GROUPS.map((group) => {
        const rows = shown.filter((s) => s.group === group)
        if (!rows.length) return null
        return (
          <SettingsCard key={group} title={t(`settings.printer.groups.${group}` as MessageKey)} icon={GROUP_ICONS[group]}>
            {rows.map((s) =>
              s.kind === 'grid' ? (
                grid && <MeshGridRow key={s.name} setting={s} status={grid} variables={variables} disabled={!ready} />
              ) : (
                <SettingRow key={s.name} setting={s} value={voSettingValue(s, variables, status)} inUse={s.inUseMigrated ? undefined : voSettingInUse(s, variables, status)} disabled={!ready} inactive={!!s.needs && value(s.needs) === false} />
              ),
            )}
          </SettingsCard>
        )
      })}
    </>
  )
}

function SettingTitle({ name, doc }: { name: string; doc: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {name}
      <a className="inline-flex text-ink-3 hover:text-accent-ink" href={voDocUrl(doc)} target="_blank" rel="noreferrer" aria-label={t('settings.printer.more_named', { name })} title={t('settings.printer.more')}>
        <CircleHelp size={13} />
      </a>
    </span>
  )
}

/** A button that reads as a link in a setting's text. */
function TextButton({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="inline-flex items-center gap-1 border-0 bg-transparent p-0 align-baseline font-medium text-accent-ink hover:underline" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

function ResetButton({ value, disabled, onClick }: { value: string; disabled: boolean; onClick: () => void }) {
  return (
    <TextButton disabled={disabled} onClick={onClick}>
      <RotateCcw size={11} /> {t('settings.printer.reset', { value })}
    </TextButton>
  )
}

// inUse: the config's own value, in use while nothing is saved, which a QIDI update puts back to stock.
function SettingRow({ setting, value, inUse, disabled, inactive }: { setting: VoValueSetting; value: boolean | number | string; inUse?: boolean | number | string; disabled: boolean; inactive: boolean }) {
  const name = t(`settings.printer.${setting.name}` as MessageKey)
  const save = (v: boolean | number | string) => attempt(() => runGcode(voSettingCommand(setting, v)))
  const changed = inUse === undefined && value !== setting.default
  const title = <SettingTitle name={name} doc={setting.doc} />
  const sub = (setting.bare ? setting.restart || changed || inUse !== undefined : true) && (
    <>
      {!setting.bare && <>{t(`settings.printer.${setting.name}_sub` as MessageKey)} </>}
      {setting.restart && <>{t('settings.printer.restart')} </>}
      {inUse !== undefined && (
        <>
          {t('settings.printer.in_config')}{' '}
          <TextButton disabled={disabled} onClick={() => save(inUse)}>
            <Save size={11} /> {t('settings.printer.keep', { value: shownValue(setting, inUse) })}
          </TextButton>
        </>
      )}
      {changed && <ResetButton value={shownValue(setting, setting.default)} disabled={disabled} onClick={() => save(setting.default)} />}
    </>
  )
  const className = inactive ? 'opacity-55' : ''
  if (setting.kind === 'switch')
    return (
      <Row title={title} sub={sub} className={className}>
        <Toggle checked={value as boolean} disabled={disabled} label={name} onChange={save} />
      </Row>
    )
  return (
    <Row title={title} sub={sub} wide className={className}>
      {setting.kind === 'number' ? (
        <Stepper label={name} value={value as number} onChange={save} step={setting.step} min={setting.min} max={setting.max} digits={setting.digits} unit={unitLabel(setting.unit)} disabled={disabled} />
      ) : setting.kind === 'choice' ? (
        <Choice setting={setting} value={value as string} disabled={disabled} onChange={save} label={name} />
      ) : (
        <MeshProfile value={value as string} disabled={disabled} onChange={save} label={name} />
      )}
    </Row>
  )
}

/**
 * An X and a Y of the bed mesh, each a stepper within what vo_bed_mesh_grid takes given the others, saved as a pair.
 * Reset goes back to printer.cfg's value, which the mesh uses while nothing is saved.
 */
function MeshGridRow({ setting, status, variables, disabled }: { setting: VoMeshGrid; status: MeshGridStatus; variables: Record<string, unknown>; disabled: boolean }) {
  const name = t(`settings.printer.${setting.name}` as MessageKey)
  const values = meshGridValues(variables, status)
  const value = values[setting.option]
  const configured = status[setting.option]
  const count = setting.option === 'probe_count'
  const save = (v: Pair | null) => attempt(() => runGcode(meshGridCommand(setting.option, v)))
  const changed = value[0] !== configured[0] || value[1] !== configured[1]
  const shown = count ? `${configured[0]} × ${configured[1]}` : `${configured[0]}, ${configured[1]} mm`
  const sub = (
    <>
      {t('settings.printer.restart')} {changed && <ResetButton value={shown} disabled={disabled} onClick={() => save(null)} />}
    </>
  )
  return (
    <Row title={<SettingTitle name={name} doc={setting.doc} />} sub={sub} wide>
      <div className="grid gap-1.5">
        {([0, 1] as const).map((axis) => {
          const [min, max] = meshGridRange(setting.option, axis, values, status)
          const label = `${name} ${axis ? 'Y' : 'X'}`
          return (
            <div key={axis} className="flex items-center gap-2">
              <span className="w-3 flex-none text-[12px] font-semibold text-ink-3">{axis ? 'Y' : 'X'}</span>
              <div className="min-w-0 flex-1">
                <Stepper label={label} value={value[axis]} step={count ? 1 : 5} min={min} max={max} digits={0} unit={count ? undefined : 'mm'} disabled={disabled} onChange={(v) => save(axis ? [value[0], Math.round(v)] : [Math.round(v), value[1]])} />
              </div>
            </div>
          )
        })}
      </div>
    </Row>
  )
}

function Choice({ setting, value, disabled, onChange, label }: { setting: VoChoice; value: string; disabled: boolean; onChange: (v: string) => void; label: string }) {
  const test = setting.test
  return (
    <div className="flex gap-2">
      <select className="field min-w-0 flex-1" aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {setting.options.map((option) => (
          <option key={option} value={option}>
            {choiceLabel(setting, option)}
          </option>
        ))}
      </select>
      {test && (
        <button type="button" className="btn btn-sm" disabled={disabled || value === 'off'} onClick={() => attempt(() => runGcode(gcode`${test} TUNE=${value}`))}>
          <Play size={13} /> {t('settings.printer.play')}
        </button>
      )}
    </div>
  )
}

const choiceLabel = (setting: VoChoice, option: string) => t(`settings.printer.${setting.name}_${option}` as MessageKey)

function MeshProfile({ value, disabled, onChange, label }: { value: string; disabled: boolean; onChange: (v: string) => void; label: string }) {
  const profiles = usePrinter((s) => Object.keys(s.status.bed_mesh?.profiles ?? {}))
  const names = value && !profiles.includes(value) ? [...profiles, value] : profiles
  return (
    <select className="field" aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('settings.printer.mesh_fresh')}</option>
      {names.map((name) => (
        <option key={name} value={name}>
          {profiles.includes(name) ? t('settings.printer.mesh_load', { name }) : t('settings.printer.mesh_missing', { name })}
        </option>
      ))}
    </select>
  )
}

function shownValue(setting: VoValueSetting, value: boolean | number | string) {
  if (setting.kind === 'switch') return t(value ? 'settings.printer.on' : 'settings.printer.off')
  if (setting.kind === 'number') return `${Number(value).toFixed(setting.digits)} ${unitLabel(setting.unit)}`
  if (setting.kind === 'choice') return choiceLabel(setting, String(value))
  return value ? String(value) : t('settings.printer.mesh_fresh')
}

/** Seconds and hours are words in some languages; °C and % stay as they are. */
const unitLabel = (unit: string) => (unit === 's' ? t('settings.printer.unit_s') : unit === 'h' ? t('settings.printer.unit_h') : unit)
