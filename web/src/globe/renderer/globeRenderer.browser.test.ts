import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commands } from 'vitest/browser'
import { GlobeRenderer } from './globeRenderer'
import type { CircleItem, CustomLayer, GlobeLayer, LabelItem } from './layers'

const names = 'names'

function circlePlaces(...at: [name: string, longitude: number, latitude: number][]): CircleItem[] {
  return at.map(([name, longitude, latitude]) => ({
    id: name,
    lngLat: [longitude, latitude],
    radius: 5,
    color: '#f4c430',
    strokeWidth: 2,
    strokeColor: '#ffffff',
    data: { name },
  }))
}

function labelPlaces(...at: [name: string, longitude: number, latitude: number][]): LabelItem[] {
  return at.map(([name, longitude, latitude]) => ({
    id: name,
    lngLat: [longitude, latitude],
    text: name,
    data: { name },
  }))
}

const initialPlaces: [string, number, number][] = [
  ['Lagos', 3.4, 6.5],
  ['Accra', -0.2, 5.6],
  ['Libreville', 9.5, 0.4],
]

/** The sea, a few pins and their names, as the app's layers draw them. */
const layers: GlobeLayer[] = [
  { id: 'background', kind: 'sea', color: '#0b1526' },
  { id: 'pins', kind: 'circles', items: circlePlaces(...initialPlaces) },
  {
    id: names,
    kind: 'labels',
    items: labelPlaces(...initialPlaces),
    font: { family: 'sans-serif', weight: 400 },
    size: 14,
    anchor: 'left',
    offset: [0.6, 0],
    color: '#ffffff',
    haloColor: '#000000',
    haloWidth: 1.5,
  },
]

let container: HTMLElement
let map: GlobeRenderer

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
  map.setLayers(layers)
  await map.once('load')
  await settled()
})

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

function differing(a: Uint8Array, b: Uint8Array): number {
  let count = 0
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) count++
  return count
}

const canvasEvent = (type: string) => new Promise((resolve) => map.getCanvas().addEventListener(type, resolve, { once: true }))

describe('GlobeRenderer', () => {
  it('draws the globe again as it was, names and custom layers too, once a lost GPU context is restored', async () => {
    const added: WebGL2RenderingContext[] = []
    const custom: CustomLayer = { id: 'custom', kind: 'custom', onAdd: (_map, context) => void added.push(context), render: () => {} }
    map.addLayer(custom)
    await settled()
    const before = await nextFrame()
    expect(before.some((value) => value > 0)).toBe(true)

    const lose = gl().getExtension('WEBGL_lose_context')!
    const lost = canvasEvent('webglcontextlost')
    lose.loseContext()
    await lost
    map.jumpTo({ center: [5, 4] })
    map.jumpTo({ center: [4, 4] })
    await new Promise((resolve) => setTimeout(resolve, 50))
    const restored = canvasEvent('webglcontextrestored')
    lose.restoreContext()
    await restored
    await settled()

    const after = await nextFrame()
    expect(differing(before, after)).toBe(0)
    expect(added).toEqual([gl(), gl()])
  })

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
      const observer = new ResizeObserver(([entry]) => {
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

  describe('hitCircles and renderedLabels', () => {
    it('leaves out a name that gave way to another', async () => {
      map.setLabels(names, labelPlaces(['Lagos', 3.4, 6.5], ['Ikeja', 3.35, 6.6]))
      map.setCircles('pins', circlePlaces(['Lagos', 3.4, 6.5], ['Ikeja', 3.35, 6.6]))
      await settled()
      expect(map.renderedLabels([names])).toHaveLength(1)
      expect(map.hitCircles([[0, 0], [400, 300]], ['pins'])).toHaveLength(2)
    })

    it('finds a pin by its outline as well as its circle', () => {
      const { x, y } = map.project([-0.2, 5.6])
      // Radius 5 and an outline of 2: 6 pixels out is on the outline.
      expect(map.hitCircles([[x + 6, y], [x + 6, y]], ['pins']).map((hit) => hit.item.id)).toEqual(['Accra'])
      expect(map.hitCircles([[x + 8, y], [x + 8, y]], ['pins'])).toEqual([])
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

  it('calls a sprite image’s onRemove when the map is removed', () => {
    const onRemove = vi.fn()
    map.addImage('animated', { width: 2, height: 2, data: new Uint8Array(16), onRemove })
    map.remove()
    expect(onRemove).toHaveBeenCalledOnce()
  })
})
