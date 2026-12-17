// Spoolman on the VO screen: Home's Loaded card and the Box tab's slot name the slot's spool and what's left on it, and
// open a page that chooses the slot's spool from Spoolman's list, as VO UI's Spoolman card and Spool selection do.
// Proposed, not approved.
import type { ReactNode } from 'react'
import { ArrowDownToLine, ArrowDownWideNarrow, ArrowUpFromLine, ChevronRight, Delete, Droplets, Eject, Flame, Nfc, Pencil, RefreshCw, Scissors, Search, SlidersHorizontal, X } from 'lucide-react'
import { Frame, Spool } from './main'
import { Act, FansStrip, HeatTile, HeaterTile, LastPrint } from './home-box-files'
import { Dim, Toggle } from './flow'
import { Back, Row, chosen } from './system'
import { BED, CHAMBER, NOZZLE, Bar, cool, hold } from './parts'
import { SpoolIcon } from '../../src/components/spoolman/SpoolIcon'
import type { Spool as SpoolmanSpool } from '../../src/components/spoolman/spoolman'

// ---- Spoolman's spools ----------------------------------------------------------------------------------------------

type S = { id: number; name: string; mat: string; color: string; left: number; total: number; loc?: string; used?: string; slot?: string }
const SPOOLS: S[] = [
  { id: 3, name: 'QIDI PLA Matte White', mat: 'PLA', color: '#f2f2f2', left: 412, total: 1000, used: 'today', slot: '1B' },
  { id: 7, name: 'QIDI PLA Matte Charcoal', mat: 'PLA', color: '#2b2f36', left: 688, total: 1000, used: 'yesterday', slot: '1A' },
  { id: 12, name: 'Polymaker PolyLite PETG Orange', mat: 'PETG', color: '#f2803a', left: 905, total: 1000, used: '3 days ago', slot: '1C' },
  { id: 15, name: 'QIDI PETG Tough Blue', mat: 'PETG', color: '#2f6bff', left: 240, total: 1000, used: '6 days ago', slot: '2A' },
  { id: 18, name: 'Elegoo PLA+ Red', mat: 'PLA', color: '#d93a3a', left: 1000, total: 1000, loc: 'Dry box' },
  { id: 21, name: 'Sunlu ABS Black', mat: 'ABS', color: '#1d1f22', left: 130, total: 1000, loc: 'Shelf B', used: '2 months ago' },
]

const g = (n: number) => (n >= 1000 ? `${+(n / 1000).toFixed(1)} kg` : `${n} g`)

/** VO UI's SpoolIcon: the filament color in a ring that shows how much is left. */
function Ring({ s, size }: { s: S | null; size: number }) {
  const spool = s ? ({ id: s.id, progress: (s.left / s.total) * 100, filament: { colors: [s.color] } } as unknown as SpoolmanSpool) : null
  return <SpoolIcon spool={spool} size={size} />
}

// ---- Home: the Loaded card names the spool and opens its page ------------------------------------------------------

/** The spool, its name, and what's left open the slot's spool page; the chevron says so. */
function Loaded({ none }: { none?: boolean }) {
  return (
    <div className="card flex h-full flex-col gap-2 p-4!">
      <div className="flex flex-col gap-2 rounded-lg">
        <div className="flex items-center">
          <span className="section-label">Loaded</span>
          <span className="ml-auto flex items-center text-[13px] font-semibold text-accent-ink">
            {none ? 'No spool' : '#3'}
            <ChevronRight size={16} />
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Spool color="#f2f2f2" size={48} />
          <div className="min-w-0">
            <div className="line-clamp-2 text-[16px] leading-tight font-bold">QIDI PLA Matte</div>
            <div className="text-[13px] text-ink-2">Box 1 · 1B · T1</div>
          </div>
        </div>
        {none ? (
          <div className="mt-1 flex h-[32px] items-center justify-center rounded-lg border border-dashed border-line-strong text-[14px] font-semibold text-ink-2">
            Choose spool
          </div>
        ) : (
          <div className="mt-1 flex flex-col gap-1">
            <div className="flex justify-between text-[13px]"><span className="num font-bold">412 g left</span><span className="text-ink-3">of 1 kg</span></div>
            <Bar pct={41} h={8} />
          </div>
        )}
      </div>
      <div className="mt-auto grid grid-cols-2 gap-2">
        <button className="btn h-[44px] gap-1.5! px-0! text-[15px]!"><ArrowUpFromLine size={17} /> Unload</button>
        <button className="btn h-[44px] gap-1.5! px-0! text-[15px]!"><Eject size={17} /> Eject</button>
      </div>
    </div>
  )
}

function Home({ none }: { none?: boolean }) {
  return (
    <Frame tab="home" sub="Ready">
      <div className="grid h-full grid-rows-[auto_1fr_auto] gap-3">
        <div className="grid grid-cols-[1fr_1fr_1fr_104px] gap-3">
          <HeaterTile h={NOZZLE} now={41} line="−4°/min" vals={cool(130, 30, 160)} />
          <HeaterTile h={BED} now={33} line="−1°/min" vals={cool(58, 27, 300)} />
          <HeaterTile h={CHAMBER} now={26} line="Steady" vals={hold(26, 0.15)} />
          <HeatTile />
        </div>
        <div className="grid min-h-0 grid-cols-[1fr_223px] gap-3">
          <LastPrint />
          <Loaded none={none} />
        </div>
        <FansStrip />
      </div>
    </Frame>
  )
}

// ---- Box: each slot's spool, and the selected slot's spool button --------------------------------------------------

const SLOTS = [
  { label: '1A', type: 'PLA', brand: 'QIDI', name: 'QIDI PLA Matte', color: '#2b2f36', tool: 'T0', rfid: true, spool: SPOOLS[1] },
  { label: '1B', type: 'PLA', brand: 'QIDI', name: 'QIDI PLA Matte', color: '#f2f2f2', tool: 'T1', loaded: true, rfid: true, spool: SPOOLS[0] },
  { label: '1C', type: 'PETG', brand: 'Polymaker', name: 'Polymaker PolyLite PETG', color: '#f2803a', tool: 'T2', spool: SPOOLS[2] as S | undefined },
  { label: '1D', type: '', brand: '', name: '', color: '', tool: 'T3' },
]

/** The slot's spool, what's left, and the way to choose another. A tag read with no spool yet asks for one. */
function SpoolButton({ spool, newTag }: { spool?: S; newTag?: boolean }) {
  if (newTag)
    return (
      <button className="btn tone-warn h-[56px] w-[208px] flex-none justify-start! gap-2.5! px-3! text-left">
        <Ring s={null} size={34} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-[15px] font-bold">New spool</span>
          <span className="block text-[13px]">Choose its spool</span>
        </span>
        <ChevronRight size={18} />
      </button>
    )
  return (
    <button className="btn h-[56px] w-[208px] flex-none justify-start! gap-2.5! px-3! text-left">
      <Ring s={spool ?? null} size={34} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-[15px] font-bold">{spool ? `Spool #${spool.id}` : 'No spool'}</span>
        <span className="num block text-[13px] text-ink-2">{spool ? `${g(spool.left)} of ${g(spool.total)}` : 'Choose spool'}</span>
      </span>
      <ChevronRight size={18} className="text-ink-3" />
    </button>
  )
}

function BoxScreen({ sel, newTag }: { sel: number; newTag?: boolean }) {
  const slots = SLOTS.map((x, i) => (newTag && i === sel ? { ...x, rfid: true, spool: undefined } : x))
  const s = slots[sel]
  const acts = s.loaded
    ? [
        <Act key="u" icon={<ArrowUpFromLine size={18} />}>Unload</Act>,
        <Act key="e" icon={<Eject size={18} />}>Eject</Act>,
        <Act key="c" icon={<Scissors size={18} />}>Cut</Act>,
      ]
    : [
        <Act key="l" icon={<ArrowDownToLine size={18} />} primary>Load</Act>,
        <Act key="e" icon={<Eject size={18} />}>Eject</Act>,
      ]
  acts.push(<Act key="r" icon={<Nfc size={18} />}>Read tag</Act>, <Act key="f" icon={<Pencil size={18} />}>Filament</Act>)
  return (
    <Frame tab="box" sub="Ready">
      <div className="flex h-full flex-col gap-3">
        <div className="flex items-center gap-3">
          <div className="seg">
            <button className={`h-[40px]! px-4! text-[15px]! ${chosen}`}>Box 1</button>
            <button className="h-[40px]! px-4! text-[15px]!">Box 2</button>
          </div>
          <span className="num flex items-center gap-1.5 text-[15px] text-ink-2"><Droplets size={17} /> 14% · 26 °C</span>
          <div className="card flex h-[46px] flex-1 items-center gap-2.5 px-2.5! py-0!">
            <Spool size={30} empty />
            <div className="leading-tight">
              <div className="section-label text-[10px]!">External spool</div>
              <div className="text-[14px] text-ink-2">Not set</div>
            </div>
          </div>
          <button className="btn h-[46px] px-4! text-[15px]!"><Flame size={18} /> Heat</button>
        </div>
        <div className="grid grid-cols-4 gap-3">
          {slots.map((x, i) => (
            <div key={x.label} className={`card flex flex-col items-center gap-1 px-2! py-2.5! ${i === sel ? 'shadow-[inset_0_0_0_2px_var(--accent)]!' : ''}`}>
              <Spool color={x.color} size={62} empty={!x.type} label={x.label} />
              <div className="flex items-center gap-1 text-[16px] font-bold">
                {x.type || 'Empty'}
                {x.rfid && <Nfc size={14} className="text-ink-3" />}
              </div>
              {/* With Spoolman, what's left on the slot's spool follows the brand. */}
              <div className="num h-[18px] truncate text-[13px] text-ink-2">
                {x.brand}
                {x.spool && ` · ${g(x.spool.left)}`}
                {newTag && i === sel && <span className="text-warn"> · New spool</span>}
              </div>
              <div className="flex gap-1">
                <span className="pill text-[12px]!">{x.tool}</span>
                {x.loaded && <span className="pill tone-accent text-[12px]!">Loaded</span>}
              </div>
            </div>
          ))}
        </div>
        <div className="card flex min-h-0 flex-1 flex-col gap-2 p-3!">
          <div className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="section-label">Box 1 · {s.label} · {s.tool}{s.loaded ? ' · loaded' : ''}</div>
              <button className="-mt-1 flex min-w-0 items-center gap-2 text-[19px] font-bold"><span className="truncate">{s.name}</span> <Pencil size={16} className="flex-none text-ink-3" /></button>
              <div className="-mt-1 truncate text-[14px] text-ink-2">{s.loaded ? 'Nozzle 190–230 °C · Heat up to 50 °C · Set from the spool’s tag' : 'Nozzle 230–260 °C · Heat up to 65 °C · Set from the spool’s tag'}</div>
            </div>
            {s.type && <SpoolButton spool={s.spool} newTag={newTag} />}
          </div>
          <div className={`mt-auto grid gap-2 ${acts.length === 5 ? 'grid-cols-5' : 'grid-cols-4'}`}>{acts}</div>
        </div>
      </div>
    </Frame>
  )
}

// ---- The slot's spool page: Spoolman's spools, a tap gives the slot one ---------------------------------------------

function SpoolRow({ s, current, edit }: { s: S; current?: boolean; edit?: boolean }) {
  const meta = [`#${s.id}`, s.mat, s.loc, s.used ? `Last used ${s.used}` : 'Never used'].filter(Boolean).join(' · ')
  return (
    <div className={`flex h-[64px] flex-none items-center gap-3 rounded-xl px-3 ${current ? 'bg-accent-tint shadow-[inset_0_0_0_1.5px_var(--accent)]' : 'bg-inset'}`}>
      <Ring s={s} size={42} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[16px] font-bold">{s.name}</span>
          {s.slot && <span className={`pill flex-none px-2! py-0.5! text-[12px]! ${current ? 'tone-accent' : ''}`}>{s.slot}</span>}
        </div>
        <div className="mt-0.5 truncate text-[13px] text-ink-2">{meta}</div>
      </div>
      <div className="num flex-none text-right leading-tight">
        <div className="text-[16px] font-bold">{g(s.left)}</div>
        <div className="text-[13px] text-ink-3">of {g(s.total)}</div>
      </div>
      {edit && <button className="btn h-[44px] w-[44px] flex-none p-0!"><Pencil size={18} /></button>}
    </div>
  )
}

function RegistrationButton() {
  return <button className="btn h-[48px] w-[208px]"><SlidersHorizontal size={19} /> RFID settings</button>
}

function SpoolActions() {
  return (
    <div className="flex shrink-0 items-center justify-between border-t border-line pt-3">
      <RegistrationButton />
      <button className="btn h-[48px] w-[208px]">Unassign spool</button>
    </div>
  )
}

function TagSettings() {
  return (
    <Dim>
      <div className="card w-[480px] p-0!">
        <div className="flex h-[68px] items-center justify-between px-4">
          <span className="text-[20px] font-bold">RFID · All slots</span>
          <button className="btn h-[44px] w-[44px] p-0!"><X size={20} /></button>
        </div>
        <Row name="Auto-create spools from tags"><Toggle on /></Row>
        <Row name="Starting weight"><button className="btn h-[44px]">Catalog <ChevronRight size={18} /></button></Row>
      </div>
    </Dim>
  )
}

const MATERIALS = ['All', 'PLA', 'PETG', 'ABS']

function PickFrame({ children, overlay, empty }: { children: ReactNode; overlay?: ReactNode; empty?: boolean }) {
  return (
    <Frame
      tab="box"
      title={
        <div className="flex items-center gap-2">
          <Back>Box 1 · 1B spool</Back>
          {!empty && <button className="btn ml-auto h-[38px] w-[44px] p-0!"><Search size={19} /></button>}
        </div>
      }
    >
      {children}
      {overlay}
    </Frame>
  )
}

function Pick({ material = 'All', edit, overlay }: { material?: string; edit?: boolean; overlay?: ReactNode }) {
  const list = SPOOLS.filter((s) => material === 'All' || s.mat === material)
  return (
    <PickFrame overlay={overlay}>
      <div className="flex h-full flex-col gap-3">
        <div className="flex items-center gap-2">
          {MATERIALS.map((m) => (
            <button key={m} className={`btn h-[44px] px-4! text-[15px]! ${m === material ? chosen : ''}`}>{m === 'All' ? 'All materials' : m}</button>
          ))}
          <button className="btn ml-auto h-[44px] gap-1.5! px-3! text-[15px]!"><ArrowDownWideNarrow size={18} /> Last used</button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
          {list.map((s) => <SpoolRow key={s.id} s={s} current={s.slot === '1B'} edit={edit && s.slot === '1B'} />)}
        </div>
        <SpoolActions />
      </div>
    </PickFrame>
  )
}

/** After the keyboard's Done: what was typed replaces the material chips until it's cleared. */
function PickSearched() {
  return (
    <PickFrame>
      <div className="flex h-full flex-col gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-[44px] flex-1 items-center gap-2 rounded-xl bg-inset px-3 text-[16px] font-semibold">
            <Search size={18} className="text-ink-3" /> orange
          </div>
          <button className="btn h-[44px] w-[48px] p-0!"><X size={20} /></button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
          <SpoolRow s={SPOOLS[2]} />
        </div>
        <SpoolActions />
      </div>
    </PickFrame>
  )
}

/** During a print, VO UI's checks, each asked before the spool changes, in VO UI's words. */
function Mismatch() {
  return (
    <Dim>
      <div className="card flex w-[480px] flex-col gap-3 p-5!">
        <div className="text-[20px] font-bold">Confirm</div>
        <div className="text-[15px] leading-snug text-ink-2">The material of the selected filament does not match the selected material in the slicer. Are you sure you want to continue?</div>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <button className="btn h-[56px] text-[16px]!">Cancel</button>
          <button className="btn btn-primary h-[56px] text-[16px]!">Continue</button>
        </div>
      </div>
    </Dim>
  )
}

/** Not in VO UI yet: set what's left on the spool in Spoolman, after weighing it. */
function WeightKeypad() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫']
  return (
    <Dim>
      <div className="card flex w-[400px] flex-col gap-3 p-4!">
        <div className="flex items-baseline justify-between">
          <span className="text-[18px] font-bold">Spool #3 left</span>
          <span className="text-[14px] text-ink-3">0 to 1000 g</span>
        </div>
        <div className="num rounded-xl bg-inset px-4 py-2 text-right text-[34px] font-bold">
          38<span className="text-accent-ink">▏</span><span className="text-[20px] text-ink-3"> g</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {keys.map((k, i) => (k ? <button key={i} className="btn h-[48px] text-[20px]!">{k === '⌫' ? <Delete size={22} /> : k}</button> : <span key={i} />))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn h-[52px] text-[16px]!">Cancel</button>
          <button className="btn btn-primary h-[52px] text-[16px]!">Set</button>
        </div>
      </div>
    </Dim>
  )
}

export const SPOOLMAN: Record<string, () => ReactNode> = {
  'spoolman-home': () => <Home />,
  'spoolman-home-none': () => <Home none />,
  'spoolman-box': () => <BoxScreen sel={1} />,
  'spoolman-box-new-tag': () => <BoxScreen sel={2} newTag />,
  'spoolman-pick': () => <Pick />,
  'spoolman-pick-rfid': () => <Pick overlay={<TagSettings />} />,
  'spoolman-pick-empty': () => (
    <PickFrame empty>
      <div className="flex h-full flex-col gap-3">
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <Ring s={null} size={56} />
          <span className="text-[20px] font-semibold">No available spools in Spoolman</span>
          <div className="flex gap-3">
            <RegistrationButton />
            <button className="btn h-[48px] w-[208px]"><RefreshCw size={18} /> Refresh list</button>
          </div>
        </div>
      </div>
    </PickFrame>
  ),
  'spoolman-pick-petg': () => <Pick material="PETG" />,
  'spoolman-pick-search': PickSearched,
  'spoolman-pick-confirm': () => <Pick material="PETG" overlay={<Mismatch />} />,
  'spoolman-pick-edit': () => <Pick edit />,
  'spoolman-weight': () => <Pick edit overlay={<WeightKeypad />} />,
}
