import type { FeatureCollection, Point } from 'geojson'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commands } from 'vitest/browser'
import { GlobeRenderer } from './globeRenderer'
import type { CustomLayerInterface, StyleSpecification } from './styleSpec'

const names = 'names'

/** Points named at these [longitude, latitude]s. */
function places(...at: [name: string, longitude: number, latitude: number][]): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: at.map(([name, longitude, latitude]) => ({ type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [longitude, latitude] } })),
  }
}

/** The sea, a few pins and their names, as the app's style draws them. */
const style: StyleSpecification = {
  version: 8,
  sources: { [names]: { type: 'geojson', data: places(['Lagos', 3.4, 6.5], ['Accra', -0.2, 5.6], ['Libreville', 9.5, 0.4]) } },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#0b1526' } },
    { id: 'pins', type: 'circle', source: names, paint: { 'circle-radius': 5, 'circle-color': '#f4c430', 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } },
    {
      id: names,
      type: 'symbol',
      source: names,
      layout: { 'text-field': ['get', 'name'], 'text-size': 14, 'text-anchor': 'left', 'text-offset': [0.6, 0] },
      paint: { 'text-color': '#ffffff', 'text-halo-color': '#000000', 'text-halo-width': 1.5 },
    },
  ],
}

let container: HTMLElement
let map: GlobeRenderer

/** Draws a frame, and waits until the map has nothing left to draw: names all written at their own size. */
function settled(): Promise<unknown> {
  const idle = map.once('idle')
  map.triggerRepaint()
  return idle
}

beforeEach(async () => {
  container = document.createElement('div')
  container.style.cssText = 'position: relative; width: 400px; height: 300px'
  document.body.append(container)
  map = new GlobeRenderer({ container, center: [4, 4], zoom: 3 })
  map.setStyle(style)
  await map.once('load')
  await settled()
})

/** The device pixel ratio this test's page sees, as a window moved to another screen would change it, or the real one. */
function setDevicePixelRatio(ratio: number | null) {
  if (ratio === null) Reflect.deleteProperty(window, 'devicePixelRatio')
  else Object.defineProperty(window, 'devicePixelRatio', { value: ratio, configurable: true })
}

afterEach(() => {
  setDevicePixelRatio(null)
  map.remove()
  container.remove()
})

const gl = () => map.getCanvas().getContext('webgl2')!

/** Every pixel of the next frame, read as it's drawn. */
function nextFrame(): Promise<Uint8Array> {
  return new Promise((resolve) => {
    map.once('render', () => {
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl()
      const pixels = new Uint8Array(width * height * 4)
      gl().readPixels(0, 0, width, height, gl().RGBA, gl().UNSIGNED_BYTE, pixels)
      resolve(pixels)
    })
    map.triggerRepaint()
  })
}

/** How many pixels differ between two frames. */
function differing(a: Uint8Array, b: Uint8Array): number {
  let count = 0
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) count++
  return count
}

const canvasEvent = (type: string) => new Promise((resolve) => map.getCanvas().addEventListener(type, resolve, { once: true }))

describe('GlobeRenderer', () => {
  it('draws the globe again as it was, names and custom layers too, once a lost GPU context is restored', async () => {
    const added: WebGL2RenderingContext[] = []
    const custom: CustomLayerInterface = { id: 'custom', type: 'custom', onAdd: (_map, context) => void added.push(context), render: () => {} }
    map.addLayer(custom)
    await settled()
    const before = await nextFrame()
    expect(before.some((value) => value > 0)).toBe(true)

    const lose = gl().getExtension('WEBGL_lose_context')!
    const lost = canvasEvent('webglcontextlost')
    lose.loseContext()
    await lost
    // Nothing is drawn meanwhile, and nothing breaks: the camera still moves.
    map.jumpTo({ center: [5, 4] })
    map.jumpTo({ center: [4, 4] })
    // Given back a moment later, as a browser gives it back: not in the task it was lost in.
    await new Promise((resolve) => setTimeout(resolve, 50))
    const restored = canvasEvent('webglcontextrestored')
    lose.restoreContext()
    await restored
    await settled()

    const after = await nextFrame()
    expect(differing(before, after)).toBe(0)
    expect(added).toEqual([gl(), gl()])
  })

  // Set this way, the new ratio isn't heard of through matchMedia, as it is in a real browser, but in the next frame.
  it('sizes the canvas for a new pixel ratio, and writes the names again at it, as the window moves to another screen', async () => {
    let resized = 0
    map.on('resize', () => resized++)

    for (const ratio of [3, 1.5]) {
      const written = map.stats.namesWritten
      setDevicePixelRatio(ratio)
      await settled()

      expect([map.getCanvas().width, map.getCanvas().height]).toEqual([400 * ratio, 300 * ratio])
      expect(map.getPixelRatio()).toBe(ratio)
      expect(map.stats.namesWritten - written).toBe(3)
    }
    expect(resized).toBe(2)
  })

  it('finishes a camera move the page resized during, for the new size', async () => {
    const moves: string[] = []
    for (const type of ['movestart', 'moveend', 'resize'] as const) map.on(type, () => moves.push(type))
    // Long enough that, on a busy machine too, the page resizes well within it.
    map.easeTo({ center: [20, 10], zoom: 3.5, duration: 2000 })
    await map.once('move')

    container.style.width = '500px'
    await map.once('resize')
    expect(map.isMoving()).toBe(true)
    await map.once('moveend')

    expect(moves).toEqual(['movestart', 'resize', 'moveend'])
    const { lng, lat } = map.getCenter()
    expect([lng, lat, map.getZoom()]).toEqual([expect.closeTo(20, 6), expect.closeTo(10, 6), expect.closeTo(3.5, 6)])
    expect(map.getCanvas().width).toBe(500 * map.getPixelRatio())
    const { x, y } = map.project([20, 10])
    expect([x, y]).toEqual([expect.closeTo(250, 3), expect.closeTo(150, 3)])
  })

  it('draws the globe in the same frame the page is resized, not a blank canvas', async () => {
    const center = await new Promise<number[]>((resolve) => {
      // Called after the renderer's own, in the same step of the page's frame.
      const observer = new ResizeObserver(([entry]) => {
        // Not the size it's first told of, as it starts observing.
        if (entry.contentRect.height !== 320) return
        observer.disconnect()
        const pixel = new Uint8Array(4)
        gl().readPixels(Math.floor(gl().drawingBufferWidth / 2), Math.floor(gl().drawingBufferHeight / 2), 1, 1, gl().RGBA, gl().UNSIGNED_BYTE, pixel)
        resolve([...pixel])
      })
      observer.observe(container)
      requestAnimationFrame(() => (container.style.height = '320px'))
    })
    expect(center[3]).toBeGreaterThan(0)
  })

  describe('queryRenderedFeatures', () => {
    it('finds a name anywhere in its box, not only at its place', () => {
      const { x, y } = map.project([3.4, 6.5])
      // Well right of Lagos's pin, over its name.
      const found = map.queryRenderedFeatures([[x + 30, y - 2], [x + 32, y + 2]], { layers: [names] })
      expect(found.map((feature) => feature.properties.name)).toEqual(['Lagos'])
      expect(map.queryRenderedFeatures([[x + 30, y - 2], [x + 32, y + 2]], { layers: ['pins'] })).toEqual([])
    })

    it('leaves out a name that gave way to another', async () => {
      map.getSource(names)!.setData(places(['Lagos', 3.4, 6.5], ['Ikeja', 3.35, 6.6]))
      await settled()
      expect(map.queryRenderedFeatures({ layers: [names] })).toHaveLength(1)
      expect(map.queryRenderedFeatures({ layers: ['pins'] })).toHaveLength(2)
    })

    it('finds a pin by its outline as well as its circle', () => {
      const { x, y } = map.project([-0.2, 5.6])
      // Radius 5 and an outline of 2: 6 pixels out is on the outline.
      expect(map.queryRenderedFeatures([[x + 6, y], [x + 6, y]], { layers: ['pins'] }).map((feature) => feature.properties.name)).toEqual(['Accra'])
      expect(map.queryRenderedFeatures([[x + 8, y], [x + 8, y]], { layers: ['pins'] })).toEqual([])
    })
  })

  describe('with the device set to reduce motion', () => {
    beforeEach(() => commands.reduceMotion(true))
    afterEach(() => commands.reduceMotion(false))

    it('jumps to where an ease or a flight goes, without moving there', () => {
      map.easeTo({ center: [20, 10], zoom: 4 })
      expect(map.isMoving()).toBe(false)
      expect(map.getCenter().lng).toBeCloseTo(20, 6)
      expect(map.getCenter().lat).toBeCloseTo(10, 6)
      expect(map.getZoom()).toBeCloseTo(4, 6)
      map.flyTo({ center: [-60, -20], zoom: 2 })
      expect(map.isMoving()).toBe(false)
      expect(map.getCenter().lng).toBeCloseTo(-60, 6)
      expect(map.getZoom()).toBeCloseTo(2, 6)
    })

    it('takes an arrow key as a step at once', () => {
      const before = map.getCenter().lng
      map.getCanvasContainer().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
      expect(map.isMoving()).toBe(false)
      expect(map.getCenter().lng).toBeGreaterThan(before)
    })
  })

  it('calls a style image’s onRemove when the map is removed', () => {
    const onRemove = vi.fn()
    map.addImage('animated', { width: 2, height: 2, data: new Uint8Array(16), onRemove })
    map.remove()
    expect(onRemove).toHaveBeenCalledOnce()
  })
})
