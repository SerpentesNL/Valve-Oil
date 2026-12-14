import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Webcam } from '../camera/webcams'

const data = vi.hoisted(() => ({ printing: false, view: 'camera', cameras: [] as Webcam[], names: '[]' }))
vi.mock('../camera/webcams', () => ({ useWebcams: () => data.cameras }))
vi.mock('../camera/CameraView', () => ({
  CameraView: ({ cam }: { cam: Webcam }) => createElement('div', { 'data-camera': cam.name }),
  cameraRatio: () => 16 / 9,
  camMaxWidth: () => '100px',
}))
vi.mock('../../state/job', () => ({ useJobActive: () => data.printing }))
vi.mock('../gcode-preview/LivePreview', () => ({ LivePreview: () => createElement('div', { 'data-layers': true }) }))
vi.mock('../../lib/browser', () => ({
  readLocal: () => data.names,
  saveLocal: () => {},
  useStored: () => [data.view, () => {}],
}))
vi.mock('../ui', () => ({ Segmented: () => createElement('div'), MenuButton: () => createElement('button') }))
vi.mock('../../i18n', () => ({ t: (key: string) => key }))

import { CameraDeck } from './CameraDeck'

const cam = (name: string): Webcam => ({ name, enabled: true, service: 'mjpegstreamer', stream_url: `/${name}`, snapshot_url: '', flip_horizontal: false, flip_vertical: false, rotation: 0 })
const render = () => renderToStaticMarkup(createElement(CameraDeck))

describe('Camera and Layers card', () => {
  it('renders nothing without a camera or a print, but shows Layers during a print', () => {
    data.cameras = []
    data.printing = false
    expect(render()).toBe('')
    data.printing = true
    expect(render()).toContain('data-layers')
    expect(render()).not.toContain('data-camera')
  })

  it('keeps one stream per selected camera and replaces them with Layers', () => {
    data.cameras = [cam('front'), cam('side')]
    data.names = '["front","side"]'
    data.printing = false
    data.view = 'camera'
    const cameras = render()
    expect((cameras.match(/data-camera=/g) ?? []).length).toBe(2)
    data.printing = true
    data.view = 'layers'
    const layers = render()
    expect(layers).toContain('data-layers')
    expect(layers).not.toContain('data-camera')
  })
})
