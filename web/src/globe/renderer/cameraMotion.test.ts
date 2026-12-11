import { describe, expect, it } from 'vitest'
import { angleBetween, cameraForBounds, coast, constrain, defaultEasing, ease, flight, keyEasing, keyMove, type Camera, type CameraStep } from './cameraMotion'
import { cases, type Recording } from './mapLibreCameraCases'
import recorded from './mapLibreCamera.json'
import { GlobeView } from './projection'

// Each move ScoreMap makes, replayed on our camera, against what MapLibre's globe camera did with
// it (scripts/recordMapLibreCamera.test.ts). Close to a hundredth of a pixel: the difference left is
// rounding, and the bezier easing's solve.
const mapLibre = recorded as Recording

/** How far apart two cameras put the view's center, in pixels on the first's globe, and their zooms. */
function apart(a: Camera, b: { lng: number; lat: number; zoom: number }, view: { width: number; height: number }) {
  const globe = new GlobeView(a.lng, a.lat, a.zoom, view.width, view.height)
  const { x, y } = globe.project(b.lng, b.lat)
  return { pixels: Math.hypot(x - view.width / 2, y - view.height / 2), zoom: Math.abs(a.zoom - b.zoom) }
}

function replay(start: Camera, step: CameraStep, easing: (t: number) => number, frames: { t: number }[]): Camera[] {
  let camera = start
  return frames.map(({ t }) => (camera = step(camera, easing(t))))
}

function expectSameFrames(ours: Camera[], theirs: { lng: number; lat: number; zoom: number }[], view: { width: number; height: number }) {
  expect(ours).toHaveLength(theirs.length)
  ours.forEach((camera, i) => {
    const { pixels, zoom } = apart(camera, theirs[i], view)
    expect(pixels, `frame ${i + 1}`).toBeLessThan(0.01)
    expect(zoom, `frame ${i + 1}`).toBeLessThan(1e-5)
  })
}

describe('easeTo, as MapLibre eases on the globe', () => {
  cases.eases.forEach((c, i) => {
    it(c.name, () => {
      const motion = ease(c.start, c.viewport, c.target)
      const frames = replay(c.start, motion.step, defaultEasing, mapLibre.eases[i].frames)
      expectSameFrames(frames, mapLibre.eases[i].frames, c.viewport)
      expect(motion.zooming).toBe(mapLibre.eases[i].zooming)
    })
  })
})

describe('flyTo, along MapLibre\'s curve', () => {
  cases.flights.forEach((c, i) => {
    it(c.name, () => {
      const motion = flight(c.start, c.viewport, c.target)
      expect(motion).not.toBeNull()
      expect(motion!.duration).toBeCloseTo(mapLibre.flights[i].duration, 6)
      const frames = replay(c.start, motion!.step, defaultEasing, mapLibre.flights[i].frames)
      expectSameFrames(frames, mapLibre.flights[i].frames, c.viewport)
    })
  })

  it('zooms out and back in on a long flight, and not on a short one', () => {
    const [far, near] = [cases.flights[0], cases.flights[4]]
    const lowest = (c: typeof far) => Math.min(...replay(c.start, flight(c.start, c.viewport, c.target)!.step, defaultEasing, cases.times.map((t) => ({ t }))).map((f) => f.zoom))
    expect(lowest(far)).toBeLessThan(Math.min(far.start.zoom, far.target.zoom))
    expect(lowest(near)).toBeGreaterThan(near.start.zoom)
  })

  it('has nothing to fly when the camera is already there', () => {
    const start = { lng: 5, lat: 5, zoom: 3 }
    expect(flight(start, cases.flights[0].viewport, { center: [5, 5], zoom: 3 })).toBeNull()
  })
})

describe('the coast after a drag, as MapLibre\'s inertia', () => {
  cases.coasts.forEach((c, i) => {
    it(c.name, () => {
      const ours = coast(c.samples, c.now, c.start)
      const theirs = mapLibre.coasts[i].result
      if (!theirs) {
        expect(ours).toBeNull()
        return
      }
      expect(ours).not.toBeNull()
      expect(angleBetween(ours!.center[0], theirs.center[0])).toBeCloseTo(0, 9)
      expect(ours!.center[1]).toBeCloseTo(theirs.center[1], 9)
      expect(ours!.duration).toBeCloseTo(theirs.duration, 9)
    })
  })
})

describe('keys, as MapLibre\'s keyboard', () => {
  cases.keys.forEach((c, i) => {
    it(c.name, () => {
      const target = keyMove(c.key, c.shiftKey, c.start)
      expect(target).not.toBeNull()
      expect(mapLibre.keys[i].duration).toBe(300)
      const frames = replay(c.start, ease(c.start, c.viewport, target!).step, keyEasing, mapLibre.keys[i].frames)
      expectSameFrames(frames, mapLibre.keys[i].frames, c.viewport)
    })
  })

  it('does nothing for Shift and an arrow, which turns the map there', () => {
    expect(keyMove('ArrowLeft', true, { lng: 0, lat: 0, zoom: 3 })).toBeNull()
  })
})

describe('cameraForBounds, as MapLibre fits a box on the globe', () => {
  cases.bounds.forEach((c, i) => {
    it(c.name, () => {
      const ours = cameraForBounds(c.start, c.viewport, c.bounds, c.padding, c.maxZoom)
      const theirs = mapLibre.bounds[i].result!
      expect(ours).not.toBeNull()
      expect(angleBetween(ours!.lng, theirs.lng)).toBeCloseTo(0, 6)
      expect(ours!.lat).toBeCloseTo(theirs.lat, 6)
      expect(ours!.zoom).toBeCloseTo(theirs.zoom, 6)
    })
  })
})

describe('project and unproject, as MapLibre\'s globe', () => {
  cases.projections.forEach((c, i) => {
    it(c.name, () => {
      const view = new GlobeView(c.start.lng, c.start.lat, c.start.zoom, c.viewport.width, c.viewport.height)
      c.places.forEach(([lng, lat], j) => {
        const { x, y } = view.project(lng, lat)
        const [ex, ey] = mapLibre.projections[i].projected[j]
        expect(Math.hypot(x - ex, y - ey)).toBeLessThan(0.01)
      })
      c.points.forEach(([x, y], j) => {
        const [lng, lat] = view.unproject(x, y).lngLat
        const [elng, elat] = mapLibre.projections[i].unprojected[j]
        expect(Math.abs(angleBetween(lng, elng))).toBeLessThan(1e-6)
        expect(lat).toBeCloseTo(elat, 6)
      })
    })
  })
})

describe('the camera\'s limits', () => {
  const viewport = { width: 800, height: 600, minZoom: 1.6, maxZoom: 6 }

  it('keeps the center within 85.05° of the equator', () => {
    expect(constrain({ lng: 0, lat: 89, zoom: 3 }, viewport).lat).toBeCloseTo(85.051129, 6)
  })

  it('measures the furthest-out zoom at the equator, so the globe is never smaller than at minZoom there', () => {
    expect(constrain({ lng: 0, lat: 60, zoom: 0 }, viewport).zoom).toBeCloseTo(1.6 + Math.log2(0.5), 9)
    expect(constrain({ lng: 0, lat: 0, zoom: 9 }, viewport).zoom).toBe(6)
  })
})
