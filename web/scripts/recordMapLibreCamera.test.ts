// Records MapLibre's globe camera making the moves ScoreMap asks of it (eases, flights, the coast after
// a drag, the keyboard's steps, fitting bounds) to src/globe/renderer/mapLibreCamera.json, which our
// renderer's camera is tested against (cameraMotion.test.ts). MapLibre's own Camera runs here in Node,
// from the source maplibre-gl ships, with time stepped by hand. Skipped unless RECORD_MAPLIBRE_CAMERA
// is set; while maplibre-gl is installed, rerun it after changing a case below:
//
//   RECORD_MAPLIBRE_CAMERA=1 npx vitest run --project unit scripts/recordMapLibreCamera.test.ts
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'vitest'
import { cases, type Recording } from '../src/globe/renderer/mapLibreCameraCases'

const output = fileURLToPath(new URL('../src/globe/renderer/mapLibreCamera.json', import.meta.url))
const source = '../node_modules/maplibre-gl/src'

test.skipIf(!process.env.RECORD_MAPLIBRE_CAMERA)('records MapLibre\'s globe camera', async () => {
  const { Camera } = await import(/* @vite-ignore */ `${source}/ui/camera.ts`)
  const { TaskQueue } = await import(/* @vite-ignore */ `${source}/util/task_queue.ts`)
  const { createMapStore } = await import(/* @vite-ignore */ `${source}/ui/map_state.ts`)
  const { createProjectionFromName } = await import(/* @vite-ignore */ `${source}/geo/projection/projection_factory.ts`)
  const { setNow, restoreNow } = await import(/* @vite-ignore */ `${source}/util/time_control.ts`)
  const { HandlerInertia } = await import(/* @vite-ignore */ `${source}/ui/handler_inertia.ts`)
  const { KeyboardHandler } = await import(/* @vite-ignore */ `${source}/ui/handler/keyboard.ts`)
  const { browser } = await import(/* @vite-ignore */ `${source}/util/browser.ts`)
  const { getCameraMath } = await import(/* @vite-ignore */ `${source}/camera/camera_math_factory.ts`)
  const { LngLat } = await import(/* @vite-ignore */ `${source}/geo/lng_lat.ts`)
  const Point = (await import('@mapbox/point-geometry')).default
  Object.defineProperty(browser, 'prefersReducedMotion', { value: false })

  type Viewport = { width: number; height: number; minZoom: number; maxZoom: number }
  type Start = { lng: number; lat: number; zoom: number }

  const globeCamera = (viewport: Viewport, start: Start) => {
    const queue = new TaskQueue()
    const camera = new Camera({
      store: createMapStore(),
      minZoom: viewport.minZoom,
      maxZoom: viewport.maxZoom,
      minPitch: 0,
      maxPitch: 60,
      bearingSnap: 7,
      zoomSnap: 0,
      renderWorldCopies: true,
      centerClampedToGround: false,
      terrain: null,
      renderLoop: { requestRenderFrame: (callback: () => void) => queue.add(callback), cancelRenderFrame: (id: number) => queue.remove(id) },
    })
    camera.resize(viewport.width, viewport.height, true)
    const { projection, cameraProjection } = createProjectionFromName('globe', {})
    camera.migrateProjection(cameraProjection, projection.worldCoordinateHelper)
    camera.jumpTo({ center: [start.lng, start.lat], zoom: start.zoom })
    return { camera, queue }
  }

  const read = (camera: InstanceType<typeof Camera>) => {
    const { lng, lat } = camera.getCenter()
    return { lng, lat, zoom: camera.getZoom() }
  }

  // Runs a move from time 0, reading the camera at each fraction of its duration.
  const frames = (camera: InstanceType<typeof Camera>, queue: InstanceType<typeof TaskQueue>, duration: number, times: number[], move: () => void) => {
    setNow(0)
    move()
    return times.map((t) => {
      setNow(t * duration)
      queue.run()
      return { t, ...read(camera) }
    })
  }

  const recording: Recording = { eases: [], flights: [], coasts: [], keys: [], bounds: [], projections: [] }
  try {
    for (const c of cases.eases) {
      const { camera, queue } = globeCamera(c.viewport, c.start)
      const options: Record<string, unknown> = { duration: 1000 }
      if (c.target.center) options.center = c.target.center
      if (c.target.zoom !== undefined) options.zoom = c.target.zoom
      if (c.target.offset) options.offset = c.target.offset
      if (c.target.around) options.around = c.target.around
      const result = frames(camera, queue, 1000, cases.times, () => camera.easeTo(options))
      recording.eases.push({ name: c.name, frames: result, zooming: camera.isZooming() || result.some((f) => f.zoom !== c.start.zoom) })
    }

    for (const c of cases.flights) {
      const options: Record<string, unknown> = { center: c.target.center, zoom: c.target.zoom }
      if (c.target.offset) options.offset = c.target.offset
      if (c.target.duration !== undefined) options.duration = c.target.duration
      // The duration MapLibre gives the flight, from its scheduler, to read it at the same fractions.
      const probe = globeCamera(c.viewport, c.start)
      setNow(0)
      probe.camera.flyTo(options)
      const duration: number = probe.camera._scheduler._currentSegment.options.duration
      const { camera, queue } = globeCamera(c.viewport, c.start)
      const result = frames(camera, queue, duration, cases.times, () => camera.flyTo(options))
      recording.flights.push({ name: c.name, duration, frames: result })
    }

    for (const c of cases.coasts) {
      const { camera } = globeCamera(c.viewport, c.start)
      const inertia = new HandlerInertia(camera)
      for (const sample of c.samples) {
        setNow(sample.time)
        inertia.record({ panDelta: new Point(sample.dx, sample.dy) })
      }
      setNow(c.now)
      const ease = inertia._onMoveEnd()
      recording.coasts.push({
        name: c.name,
        result: ease ? { center: [ease.center.lng, ease.center.lat], duration: ease.duration } : null,
      })
    }

    for (const c of cases.keys) {
      const { camera, queue } = globeCamera(c.viewport, c.start)
      const handler = new KeyboardHandler(camera)
      handler.disableRotation()
      const keyCodes: Record<string, number> = { '+': 187, '-': 189, ArrowLeft: 37, ArrowRight: 39, ArrowUp: 38, ArrowDown: 40 }
      const event = { keyCode: keyCodes[c.key], shiftKey: c.shiftKey, altKey: false, ctrlKey: false, metaKey: false, preventDefault: () => {} }
      const result = handler.keydown(event as unknown as KeyboardEvent)
      const ease = result ? result.easeTo : null
      const moved = ease ? frames(camera, queue, ease.duration, cases.times, () => camera.easeTo(ease)) : []
      recording.keys.push({ name: c.name, frames: moved, duration: ease?.duration ?? 0 })
    }

    for (const c of cases.bounds) {
      const { camera } = globeCamera(c.viewport, c.start)
      const result = camera.cameraForBounds(c.bounds, { padding: c.padding, maxZoom: c.maxZoom, bearing: 0 })
      recording.bounds.push({ name: c.name, result: result ? { lng: result.center.lng, lat: result.center.lat, zoom: result.zoom } : null })
    }

    for (const c of cases.projections) {
      const { camera } = globeCamera(c.viewport, c.start)
      const projectedCamera = camera.projectedCamera
      const math = getCameraMath(projectedCamera)
      const helper = camera.context.worldCoordinateHelper
      const projected = c.places.map(([lng, lat]) => {
        const { x, y } = math.locationToScreenPoint(projectedCamera, helper, new LngLat(lng, lat))
        return [x, y]
      })
      const unprojected = c.points.map(([x, y]) => {
        const { lng, lat } = math.screenPointToLocation(projectedCamera, helper, new Point(x, y))
        return [lng, lat]
      })
      recording.projections.push({ name: c.name, projected, unprojected })
    }
  } finally {
    restoreNow()
  }
  writeFileSync(output, `${JSON.stringify(recording, null, 1)}\n`)
}, 120_000)
