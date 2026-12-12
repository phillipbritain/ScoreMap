import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { globeView, horizonFade } from './horizon'
import { GlobeRenderer } from './renderer/globeRenderer'
import type { GlobeLayer } from './renderer/layers'

const labelsLayer = 'names'

const baseLayers: GlobeLayer[] = [
  { id: 'background', kind: 'sea', color: '#000000' },
  {
    id: labelsLayer,
    kind: 'labels',
    font: { family: 'sans-serif', weight: 700 },
    size: 20,
    color: '#ffffff',
    fadeNearHorizon: true,
    allowOverlap: true,
  },
]

let container: HTMLElement
let map: GlobeRenderer

beforeEach(async () => {
  container = document.createElement('div')
  container.style.cssText = 'position: relative; width: 800px; height: 600px'
  document.body.append(container)
  map = new GlobeRenderer({ container, center: [0, 0], zoom: 3 }).setLayers(baseLayers)
  await map.once('load')
})

afterEach(() => {
  map.remove()
  container.remove()
})

const gl = () => map.getCanvas().getContext('webgl2')!

function settled(): Promise<unknown> {
  const idle = map.once('idle')
  map.triggerRepaint()
  return idle
}

/** Max red channel drawn in a 40x24 CSS-pixel box around `lngLat` on the next frame. */
async function maxRedAt(lngLat: [number, number]): Promise<number> {
  const ratio = map.getPixelRatio()
  const { x, y } = map.project(lngLat)
  const w = Math.round(40 * ratio)
  const h = Math.round(24 * ratio)
  const px = Math.max(0, Math.round((x - 20) * ratio))
  const py = Math.max(0, gl().drawingBufferHeight - Math.round((y + 12) * ratio))
  return await new Promise<number>((resolve) => {
    map.once('render', () => {
      const pixels = new Uint8Array(w * h * 4)
      gl().readPixels(px, py, w, h, gl().RGBA, gl().UNSIGNED_BYTE, pixels)
      let max = 0
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > max) max = pixels[i]
      resolve(max)
    })
    map.triggerRepaint()
  })
}

// Looking at 0°, 0° at zoom 3: whole at the center, gone 55° east, short of the horizon (about 65°).
const center: [number, number] = [0, 0]
const nearHorizon: [number, number] = [55, 0]

describe('fadeNearHorizon', () => {
  it('fades a point near the horizon out and leaves one at the center whole', () => {
    const view = globeView(map)
    expect(horizonFade(view, { longitude: nearHorizon[0], latitude: nearHorizon[1] })).toBe(0)
    expect(horizonFade(view, { longitude: center[0], latitude: center[1] })).toBe(1)
  })

  it('draws a label near the horizon faded out and one at the center bright', async () => {
    map.setLabels(labelsLayer, [
      { id: 'center', lngLat: center, text: 'MMM' },
      { id: 'edge', lngLat: nearHorizon, text: 'MMM' },
    ])
    await settled()

    expect(await maxRedAt(center)).toBeGreaterThan(200)
    expect(await maxRedAt(nearHorizon)).toBe(0)
  })

  it('draws a label moved from the horizon to the center at full brightness immediately', async () => {
    map.setLabels(labelsLayer, [{ id: 'A', lngLat: nearHorizon, text: 'MMM' }])
    await settled()
    expect(await maxRedAt(nearHorizon)).toBe(0)

    map.setLabels(labelsLayer, [{ id: 'A', lngLat: center, text: 'MMM' }])
    await settled()
    expect(await maxRedAt(center)).toBeGreaterThan(200)
  })
})
