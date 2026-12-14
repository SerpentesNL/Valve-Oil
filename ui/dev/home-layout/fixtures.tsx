// Presentation fixtures only. No printer store, websocket, command or live widget imports.
import { useState, type ReactNode } from 'react'
import { Box, Camera, ChevronDown, ChevronRight, Fan, File, Folder, Layers, Lightbulb, Lock, Move3d, Pause, Play, Send, SlidersHorizontal, Terminal, Thermometer, X } from 'lucide-react'
import { Spool } from '../../src/components/Spool'
import camera from './camera.png'

export type Widget = 'camera' | 'filament' | 'spoolman' | 'outputs' | 'toolhead' | 'temperatures' | 'print' | 'recent' | 'macros' | 'console'
export type SampleState = 'printing' | 'paused' | 'recovery' | 'offline'
export type DataState = 'populated' | 'loading' | 'empty'
export const names: Record<Widget, string> = { camera: 'Camera / Layers', filament: 'Filament', spoolman: 'Spoolman', outputs: 'Fans and lights', toolhead: 'Toolhead', temperatures: 'Temperatures', print: 'Print', recent: 'Recent files', macros: 'Macros', console: 'Console' }
export const widgets = Object.keys(names) as Widget[]
export const required = (id: Widget) => id === 'print' || id === 'filament'
export const icons: Record<Widget, typeof Camera> = { camera: Camera, filament: Box, spoolman: Layers, outputs: Fan, toolhead: Move3d, temperatures: Thermometer, print: File, recent: Folder, macros: SlidersHorizontal, console: Terminal }
export function Icon({ id }: { id: Widget }) { const Component = icons[id]; return <Component size={16} aria-hidden /> }
export const filename = (long: boolean) => long ? 'Replacement enclosure — left-hand mounting bracket — reinforced PETG — revision 12.gcode.3mf' : 'planter_ribbed.gcode.3mf'

function SampleButton({ children, primary, danger }: { children: ReactNode; primary?: boolean; danger?: boolean }) {
  return <button type="button" className={`btn ${primary ? 'btn-primary' : danger ? 'btn-danger' : ''}`}>{children}</button>
}
function Chart() {
  return <div className="sample-chart" role="img" aria-label="Example temperature history, nozzle 220 °C, bed 60 °C, chamber 34 °C">
    <svg viewBox="0 0 360 170" preserveAspectRatio="none" aria-hidden>
      {[15, 55, 95, 135].map(y => <path key={y} d={`M0 ${y}H360`} className="chart-grid" />)}
      {[0, 90, 180, 270, 360].map(x => <path key={x} d={`M${x} 0V170`} className="chart-grid" />)}
      <path d="M0 25L12 20 24 24 36 22 48 26 60 23 72 24 84 21 96 24 108 22 120 25 132 22 144 25 156 23 168 26 180 22 192 24 204 21 216 25 228 23 240 25 252 22 264 24 276 21 288 23 300 25 312 23 324 25 336 22 348 24 360 23" stroke="var(--accent)" />
      <path d="M0 126L18 124 36 127 54 125 72 128 90 125 108 126 126 123 144 126 162 124 180 127 198 125 216 126 234 124 252 127 270 124 288 126 306 125 324 128 342 126 360 127" stroke="var(--blue)" />
      <path d="M0 145L20 142 40 145 60 143 80 144 100 142 120 145 140 143 160 145 180 142 200 144 220 141 240 145 260 143 280 146 300 142 320 145 340 142 360 144" stroke="var(--green)" />
    </svg><div className="chart-times"><span>15 min</span><span>10 min</span><span>5 min</span><span>Now</span></div>
  </div>
}
function ConsoleSample({ timestamps, lines, data }: { timestamps: boolean; lines: number; data: DataState }) {
  return <><div className="sample-console" tabIndex={0} role="region" aria-label="Example console output">
    {data === 'loading' ? <p>Loading messages…</p> : data === 'empty' ? <p>No messages yet</p> : Array.from({ length: Math.min(lines, 12) }, (_, i) => <div key={i}>{timestamps && <time>15:50:{String(i).padStart(2, '0')} </time>}<span>// {i === 0 ? 'Printing planter_ribbed' : `Layer ${140 + i}`}</span></div>)}
  </div><div className="sample-command"><input className="field" aria-label="Example command input" placeholder="Enter command" readOnly /><button className="btn" aria-label="Example send command"><Send size={16} /></button></div></>
}
export function FixtureBody({ id, state, long, compact, rows, timestamps, lines, data }: { id: Widget; state: SampleState; long: boolean; compact: boolean; rows: number; timestamps: boolean; lines: number; data: DataState }) {
  const [cameraTab, setCameraTab] = useState('Camera')
  const [outputTab, setOutputTab] = useState('Fans')
  if (id === 'camera') return <><div className="sample-inline"><span className="chip">Chamber</span><div className="seg">{['Camera', 'Layers'].map(tab => <button key={tab} className={cameraTab === tab ? 'on' : ''} aria-pressed={cameraTab === tab} onClick={() => setCameraTab(tab)}>{tab}</button>)}</div></div><div className="camera-frame">{cameraTab === 'Camera' ? <img src={camera} alt="Static printer illustration from the Home proposal, not a live feed" /> : <div className="layer-sample"><Layers size={48} /><span>Layer 144 / 225</span><span>Static layer preview</span></div>}</div></>
  if (id === 'print') return <>
    <div className="sample-job"><img src="/dev/vo-screen/thumb-planter.svg" alt="" /><div><div className={`lbl ${state !== 'printing' ? 'sample-warning' : ''}`}>{state === 'paused' ? 'Paused' : state === 'recovery' ? 'Print interrupted' : state === 'offline' ? 'Last known job' : 'Now printing'}</div><strong className="job-name" title={filename(long)}>{filename(long)}</strong><span className="chip">PLA</span> <span className="chip">PLA</span></div></div>
    {state === 'paused' && <p className="sample-alert tone-warn">Print paused. Check the filament path before resuming.</p>}
    {state === 'recovery' && <p className="sample-alert tone-warn">Power was lost during this print. Check the printer before resuming from layer 144.</p>}
    {state === 'offline' && <p className="sample-alert tone-bad">Connection lost. Last known values.</p>}
    <div className="sample-progress"><b>64<span>%</span></b><span>144 / 225 layers</span></div><div className="bar"><i style={{ width: '64%' }} /></div>
    <dl className="sample-stats"><div><dt>Remaining</dt><dd>42 min</dd></div><div><dt>Done at</dt><dd>16:32</dd></div><div><dt>Elapsed</dt><dd>1 h 15 min</dd></div></dl>
    {state !== 'offline' && <div className="sample-actions"><SampleButton primary={state !== 'printing'}>{state === 'printing' ? <Pause size={15} /> : <Play size={15} />}{state === 'printing' ? 'Pause' : 'Resume print'}</SampleButton>{state !== 'recovery' && <SampleButton><SlidersHorizontal size={15} />Tune</SampleButton>}<SampleButton danger><X size={15} />{state === 'recovery' ? 'Discard print' : 'Cancel'}</SampleButton></div>}
    <div className="sample-chips"><span className="chip">Speed 100%</span><span className="chip">Flow 100%</span><span className="chip">Z +0.000</span></div>
  </>
  if (id === 'filament') return <>
    <div className="sample-inline"><span>QIDI Box</span><span className="chip">Use QIDI Box</span></div>
    <div className="sample-path"><span>1B</span><span>— Hub —</span><span>Toolhead</span></div>
    <div className="sample-loaded"><Spool slot={{ label: '1B', present: true, color: '#f2efe8', reading: false }} /><div><div className="lbl">BOX 1 · 1B · LOADED</div><strong>{long ? 'Polymaker PolyTerra PLA — матовый пластик песочного цвета, 1.75 mm' : 'QIDI PLA Matte'}</strong><div className="lbl">Nozzle 190–230 °C</div></div></div>
    <div className="sample-actions"><SampleButton>Unload</SampleButton><SampleButton>Eject</SampleButton><SampleButton>Cut</SampleButton></div>
    {[1, 2].map(box => <div key={box} className="sample-box"><div className="sample-inline"><span>BOX {box}</span><span>{box === 1 ? '45 °C · 14%' : '26 °C · 43%'}</span></div><div className="sample-slots">{['#f2efe8', '#2f6bff', '#ff7a1a', '#8a8f98'].map((color, i) => <div className="tile" key={color}><Spool size={34} slot={{ label: `${box}${'ABCD'[i]}`, present: true, color, reading: false }} label /><strong>{i === 2 ? 'PETG' : 'PLA'}</strong><span>QIDI</span></div>)}</div></div>)}
    <SampleButton><Folder size={15} />Filaments</SampleButton>
  </>
  if (id === 'spoolman') return <><div className="sample-loaded"><Spool slot={{ label: '', present: true, color: '#f2b05a', reading: false }} size={40} /><strong>{long ? 'Polymaker PolyTerra PLA Savannah Yellow' : 'PLA · Amber'}</strong><b>628 g</b></div><div className="bar"><i style={{ width: '63%' }} /></div><p className="lbl">#18 / 1,000 g</p></>
  if (id === 'outputs') return <><div className="sample-chips">{['Case light', 'Polar cooler', 'Beeper', 'RGB'].map(label => <SampleButton key={label}><Lightbulb size={13} />{label}</SampleButton>)}</div><div className="seg">{['Fans', 'Light control'].map(tab => <button key={tab} className={outputTab === tab ? 'on' : ''} aria-pressed={outputTab === tab} onClick={() => setOutputTab(tab)}>{tab}</button>)}</div><div className="sample-fans">{(outputTab === 'Fans' ? [long ? 'Auxiliary cooling fan for the enclosure' : 'Part fan', 'Auxiliary fan', 'Chamber exhaust fan', 'Hotend fan'] : ['Case light', 'Toolhead light']).map((label, i) => <label key={label}><span>{label}</span><b>{[80, 30, 0, 100][i]}%</b><input type="range" aria-label={label} value={[80, 30, 0, 100][i]} readOnly /></label>)}</div><SampleButton>Fans off</SampleButton></>
  if (id === 'toolhead') return <><div className="sample-axes">{['X 152.8', 'Y 114.0', 'Z 28.800'].map(axis => <span key={axis}>{axis}</span>)}</div>{['Move', 'Extrude', 'Tune'].map(label => <details className="sample-fold" key={label}><summary><ChevronRight size={14} />{label}<span>{label === 'Tune' ? 'Speed 100%' : 'Locked while printing'} {label !== 'Tune' && <Lock size={12} />}</span></summary>{label === 'Tune' ? <div className="sample-tune">{['Speed', 'Flow', 'Z offset'].map((item, i) => <div key={item}><span>{item}</span><SampleButton>−</SampleButton><b>{i === 2 ? '0.000 mm' : '100%'}</b><SampleButton>+</SampleButton></div>)}</div> : <p className="lbl">Pause to move the toolhead.</p>}</details>)}</>
  if (id === 'temperatures') return <><div className="sample-actions"><SampleButton>Presets</SampleButton><SampleButton>Cool down</SampleButton><SampleButton>Chart</SampleButton></div><div className="sample-heaters"><div className="heater-row lbl"><span>Heater</span><span>Now</span><span>Target °C</span><span className="heater-spark">10 min</span></div>{[[long ? 'Enclosure chamber heater' : 'Nozzle', '218.7°', '220'], ['Bed', '60.1°', '60'], ['Chamber', '34.2°', 'Off'], ['Box 1', '45.1°', '45'], ['Box 2', '26.0°', 'Off']].map(([label, now, target]) => <div className="heater-row" key={label}><strong>{label}</strong><b>{now}</b><input className="field" aria-label={`${label} target °C`} value={target} readOnly /><div className="heater-spark" aria-hidden><Chart /></div></div>)}</div><div className="sample-sensors">{[['BOX 1', 'Heater left', '26.0 °C'], ['BOX 2', 'Heater right', '43.3 °C'], ['PRINTER', 'Mainboard', '41.2 °C']].map(([group, sensor, value]) => <div key={group}><h3>{group}</h3><span>{sensor}<b>{value}</b></span><span>Humidity<b>14%</b></span></div>)}</div></>
  if (id === 'recent') return <div className={`sample-files ${compact ? 'compact' : ''}`} tabIndex={0} role="region" aria-label="Recent files list">
    {data === 'empty' ? <p>No files yet. Open Files to upload a print.</p> : Array.from({ length: rows }, (_, i) => <div className="sample-file" key={i}><File size={20} /><div>{data === 'loading' ? <span className="loading-line" /> : <><strong>{i === 0 ? filename(long) : ['hinge_left', 'cable_clip_x12', 'enclosure_lid', 'spool_holder', 'flow_cube'][i % 6]}</strong><span className="lbl">{i === 0 ? '2 h 01 min · Printing' : '48 min · Printed'}</span></>}</div><ChevronRight size={14} /></div>)}
  </div>
  if (id === 'macros') return <><p className="section-label">Favorites</p><div className="sample-actions"><SampleButton>Case light</SampleButton><SampleButton>Air filter</SampleButton></div><p className="section-label">Calibration</p><div className="sample-actions"><SampleButton>{long ? 'Calibrate resonance compensation' : 'Bed mesh'}</SampleButton><SampleButton>Input shaper</SampleButton></div></>
  if (id === 'console') return <ConsoleSample timestamps={timestamps} lines={lines} data={data} />
  return null
}
export function FoldGlyph({ open }: { open: boolean }) { return open ? <ChevronDown size={14} /> : <ChevronRight size={14} /> }
