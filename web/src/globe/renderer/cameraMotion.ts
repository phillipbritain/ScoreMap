// The camera's moves, as MapLibre's globe ('vertical-perspective') makes them: eases, the fly curve,
// the coast after a drag, the keyboard's steps and fitting bounds. Pure math on a camera (center and
// zoom, north up) and the view's size, so it's tested in Node against MapLibre's own results
// (cameraMotion.test.ts); GlobeRenderer runs them frame by frame.

import { clampLat, GlobeView, maxLatitude, toVec, type Vec3 } from './projection'

export interface Camera {
  lng: number
  lat: number
  zoom: number
}

/** The view a camera moves in: its size in pixels and its zoom limits. */
export interface Viewport {
  width: number
  height: number
  minZoom: number
  maxZoom: number
}

/** One frame of a move: the camera at `k` (eased, 0 to 1), from the camera as it is now. */
export type CameraStep = (now: Camera, k: number) => Camera

const radians = Math.PI / 180

/** A cubic bezier easing, as CSS's (and MapLibre's). */
export function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
  const slope = (a: number, b: number, t: number) => 3 * a * (1 - t) ** 2 + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t * t
  return (x) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    // Newton's method, then halving if it wanders, to find the t whose x is x.
    let t = x
    for (let i = 0; i < 8; i++) {
      const error = at(x1, x2, t) - x
      if (Math.abs(error) < 1e-7) return at(y1, y2, t)
      const d = slope(x1, x2, t)
      if (Math.abs(d) < 1e-6) break
      t -= error / d
    }
    let low = 0
    let high = 1
    t = x
    for (let i = 0; i < 40 && high - low > 1e-9; i++) {
      const v = at(x1, x2, t)
      if (v < x) low = t
      else high = t
      t = (low + high) / 2
    }
    return at(y1, y2, t)
  }
}

/** MapLibre's easing for eases and flights. */
export const defaultEasing = bezier(0.25, 0.1, 0.25, 1)
/** MapLibre's easing for the coast after a drag. */
export const inertiaEasing = bezier(0, 0, 0.3, 1)
/** MapLibre's keyboard easing. */
export const keyEasing = (t: number): number => t * (2 - t)

/** How much the zoom changes to keep the globe the same size on screen when the center moves from one latitude to another. */
export function zoomAdjustment(fromLat: number, toLat: number): number {
  const scale = (lat: number) => Math.cos(Math.min(Math.abs(lat), maxLatitude) * radians)
  return Math.log2(scale(toLat) / scale(fromLat))
}

/**
 * The camera held in its limits: the latitude within 85.05° (MapLibre lets it reach about 88.9° when
 * zoomed out), the zoom between the limits, the furthest out measured at the equator.
 */
export function constrain({ lng, lat, zoom }: Camera, { minZoom, maxZoom }: Viewport): Camera {
  const lowest = minZoom + zoomAdjustment(0, lat)
  return { lng, lat: clampLat(lat), zoom: Math.max(lowest, Math.min(maxZoom, zoom)) }
}

function viewOf(camera: Camera, viewport: Viewport): GlobeView {
  return new GlobeView(camera.lng, camera.lat, camera.zoom, viewport.width, viewport.height)
}

/** The shorter way round from one angle to another, in degrees: -180 to 180. */
export function angleBetween(from: number, to: number): number {
  const a = mod(from, 360)
  const b = mod(to, 360)
  const d = b - a
  const other = b > a ? d - 360 : d + 360
  return Math.abs(d) < Math.abs(other) ? d : other
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m
}

/** Wraps a longitude into -180 to 180, as MapLibre's LngLat.wrap does (-180 becomes 180). */
function wrapLng(lng: number): number {
  const wrapped = mod(lng + 180, 360) - 180
  return wrapped === -180 ? 180 : wrapped
}

function remapSaturate(value: number, fromLow: number, fromHigh: number, toLow: number, toHigh: number): number {
  const t = Math.max(0, Math.min(1, (value - fromLow) / (fromHigh - fromLow)))
  return toLow + (toHigh - toLow) * t
}

/**
 * Steps from `start` toward a latitude and longitude change, `t` of the way: the longitude goes at a
 * rate of 1 / cos(latitude), as panning does, so a move across latitudes curves as MapLibre's does.
 */
export function interpolateCenter(start: { lng: number; lat: number }, dLng: number, dLat: number, t: number): { lng: number; lat: number } {
  const lat = Math.max(-90, Math.min(90, start.lat + dLat * t))
  const startLat = Math.max(-maxLatitude, Math.min(maxLatitude, start.lat))
  const endLat = Math.max(-maxLatitude, Math.min(maxLatitude, start.lat + dLat))
  if (Math.abs(endLat - startLat) <= 1) return { lng: start.lng + dLng * t, lat }
  const integrateSec = (x: number) => Math.log(Math.sin(x / 2) + Math.cos(x / 2)) - Math.log(Math.cos(x / 2) - Math.sin(x / 2))
  const from = (Math.sign(endLat) !== Math.sign(startLat) ? -Math.abs(startLat) : Math.abs(startLat)) * radians
  const to = Math.abs(endLat) * radians
  const k = (integrateSec(from + t * (to - from)) - integrateSec(from)) / (integrateSec(to) - integrateSec(from))
  return { lng: start.lng + dLng * k, lat }
}

function rotateY([x, y, z]: Vec3, angle: number): Vec3 {
  const s = Math.sin(angle)
  const c = Math.cos(angle)
  return [z * s + x * c, y, z * c - x * s]
}

function rotateX([x, y, z]: Vec3, angle: number): Vec3 {
  const s = Math.sin(angle)
  const c = Math.cos(angle)
  return [x, y * c - z * s, y * s + z * c]
}

/** The angle to turn the 2D vector a by to point along b, signed. */
function angleToTurn(ax: number, ay: number, bx: number, by: number): number {
  const la = Math.hypot(ax, ay)
  const lb = Math.hypot(bx, by)
  const angle = Math.acos((ax * bx + ay * by) / (la * lb))
  return (-ay * bx + ax * by) / (la * lb) > 0 ? angle : -angle
}

function radiansApart(a: number, b: number): number {
  const d = mod(a, 2 * Math.PI) - mod(b, 2 * Math.PI)
  return Math.min(Math.abs(d), Math.abs(d + 2 * Math.PI), Math.abs(d - 2 * Math.PI))
}

/**
 * The camera that puts a place at a point on screen, the globe kept the same size (MapLibre's
 * setLocationAtPoint), or null if no turn of the globe can.
 */
export function placeAtPoint(camera: Camera, viewport: Viewport, lngLat: [number, number], point: { x: number; y: number }): Camera | null {
  const [pointLng, pointLat] = viewOf(camera, viewport).unproject(point.x, point.y).lngLat
  let pixel = rotateY(toVec(pointLng, pointLat), -camera.lng * radians)
  pixel = rotateX(pixel, camera.lat * radians)
  const target = toVec(lngLat[0], lngLat[1])
  const ringSquared = target[0] * target[0] + target[2] * target[2]
  if (ringSquared < pixel[0] * pixel[0]) return null
  const solutions = [1, -1].map((side) => {
    const lng = angleToTurn(target[0], target[2], pixel[0], side * Math.sqrt(ringSquared - pixel[0] * pixel[0]))
    const turned = rotateY(target, -lng)
    return { lng, lat: angleToTurn(turned[1], turned[2], pixel[1], pixel[2]) }
  })
  const valid = solutions.filter(({ lat }) => lat >= -Math.PI / 2 && lat <= Math.PI / 2)
  if (valid.length === 0) return null
  const distance = ({ lng, lat }: { lng: number; lat: number }) => radiansApart(lng, camera.lng * radians) + radiansApart(lat, camera.lat * radians)
  const best = valid.length === 2 && distance(valid[1]) <= distance(valid[0]) ? valid[1] : valid[0]
  const lng = best.lng / radians
  const lat = Math.max(-90, Math.min(90, best.lat / radians))
  const moved = lng !== camera.lng || lat !== camera.lat
  const at = moved ? constrainTwice({ lng, lat, zoom: camera.zoom }, viewport) : camera
  const zoom = constrain({ ...at, zoom: at.zoom + zoomAdjustment(camera.lat, at.lat) }, viewport).zoom
  if (zoom !== at.zoom) return constrainTwice({ ...at, zoom }, viewport)
  return moved ? at : null
}

/** MapLibre's getConstrainedCamera: the center held, then the zoom held again at that center. */
function constrainTwice(camera: Camera, viewport: Viewport): Camera {
  const held = constrain(camera, viewport)
  return { ...held, zoom: constrain(held, viewport).zoom }
}

/** Sets the center, then holds the camera in its limits (MapLibre's setCenter). */
function withCenter(camera: Camera, viewport: Viewport, lng: number, lat: number): Camera {
  if (lng === camera.lng && lat === camera.lat) return camera
  return constrainTwice({ ...camera, lng, lat }, viewport)
}

/** Sets the zoom, then holds the camera in its limits (MapLibre's setZoom). */
function withZoom(camera: Camera, viewport: Viewport, zoom: number): Camera {
  const held = constrain({ ...camera, zoom }, viewport).zoom
  if (held === camera.zoom) return camera
  return constrainTwice({ ...camera, zoom: held }, viewport)
}

export interface EaseTarget {
  center?: [number, number]
  zoom?: number
  /** Where the center ends up, from the middle of the view, in pixels. */
  offset?: [number, number]
  /** A place held still at its point on screen while the zoom changes. */
  around?: [number, number]
}

export interface Ease {
  step: CameraStep
  zooming: boolean
}

/**
 * MapLibre's globe easeTo: the zoom eased as measured at the equator, so the globe's size changes
 * evenly, and the center along the latitude-weighted path, faster at first when zooming out.
 */
export function ease(start: Camera, viewport: Viewport, { center, zoom, offset, around }: EaseTarget): Ease {
  const asked = center ? { lng: center[0], lat: center[1] } : { lng: start.lng, lat: start.lat }
  const held = constrain({ ...asked, zoom: zoom ?? start.zoom }, viewport)
  const target = { lng: held.lng, lat: held.lat }
  // MapLibre's normalizeCenter: the shorter way round.
  if (target.lng - start.lng > 180) target.lng -= 360
  else if (target.lng - start.lng < -180) target.lng += 360
  let endCenter = target
  if (offset && Math.hypot(offset[0], offset[1]) > 0) {
    let end = withCenter(start, viewport, target.lng, target.lat)
    end = withZoom(end, viewport, zoom ?? start.zoom + zoomAdjustment(start.lat, asked.lat))
    const point = {
      x: Math.max(0, Math.min(viewport.width, viewport.width / 2 + offset[0])),
      y: Math.max(0, Math.min(viewport.height, viewport.height / 2 + offset[1])),
    }
    endCenter = placeAtPoint(end, viewport, [target.lng, target.lat], point) ?? end
  }
  const endZoom = zoom ?? start.zoom + zoomAdjustment(start.lat, endCenter.lat)
  const fromZoom = start.zoom + zoomAdjustment(start.lat, 0)
  const toZoom = endZoom + zoomAdjustment(endCenter.lat, 0)
  const dLng = angleBetween(start.lng, endCenter.lng)
  const dLat = angleBetween(start.lat, endCenter.lat)
  const scale = 2 ** (toZoom - fromZoom)
  const zooming = endZoom !== start.zoom
  const aroundPoint = around ? viewOf(start, viewport).project(around[0], around[1]) : null
  const base = toZoom > fromZoom ? Math.min(2, scale) : Math.max(0.5, scale)
  return {
    zooming,
    step: (now, k) => {
      let frame = now
      if (around && aroundPoint) frame = placeAtPoint(frame, viewport, around, aroundPoint) ?? frame
      else {
        const c = interpolateCenter(start, dLng, dLat, k * base ** (1 - k))
        frame = withCenter(frame, viewport, wrapLng(c.lng), c.lat)
      }
      if (zooming) frame = withZoom(frame, viewport, fromZoom + (toZoom - fromZoom) * k + zoomAdjustment(0, frame.lat))
      if (k === 1 && !around) frame = withCenter(frame, viewport, wrapLng(endCenter.lng), endCenter.lat)
      return frame
    },
  }
}

export interface FlightTarget {
  center: [number, number]
  zoom?: number
  offset?: [number, number]
  /** In milliseconds; by default, from MapLibre's speed (1.2 screenfuls a second along the curve). */
  duration?: number
}

export interface Flight {
  /** In milliseconds. */
  duration: number
  step: CameraStep
}

/**
 * MapLibre's flyTo on the globe: van Wijk and Nuij's curve ("Smooth and efficient zooming and panning",
 * 2003), out and back in by as much as the distance asks, its duration from the curve's length. Null
 * when the camera's already there and the zoom's the same: MapLibre eases instead.
 */
export function flight(start: Camera, viewport: Viewport, { center, zoom, offset = [0, 0], duration }: FlightTarget): Flight | null {
  const curve = 1.42
  const speed = 1.2
  const held = constrain({ lng: center[0], lat: center[1], zoom: zoom ?? start.zoom }, viewport)
  const targetZoom = zoom ?? start.zoom + zoomAdjustment(start.lat, held.lat)
  let end = withCenter(start, viewport, held.lng, held.lat)
  end = withZoom(end, viewport, targetZoom)
  const point = {
    x: Math.max(0, Math.min(viewport.width, viewport.width / 2 + offset[0])),
    y: Math.max(0, Math.min(viewport.height, viewport.height / 2 + offset[1])),
  }
  const target = placeAtPoint(end, viewport, [held.lng, held.lat], point) ?? end
  const targetCenter = { lng: target.lng, lat: target.lat }
  if (targetCenter.lng - start.lng > 180) targetCenter.lng -= 360
  else if (targetCenter.lng - start.lng < -180) targetCenter.lng += 360

  // How far the flight goes, in pixels at the start, and the zooms measured at the equator.
  const a = toVec(start.lng, start.lat)
  const b = toVec(targetCenter.lng, targetCenter.lat)
  const angle = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))
  const u1 = angle * viewOf(start, viewport).radius
  const fromZoom = start.zoom + zoomAdjustment(start.lat, 0)
  const toZoom = targetZoom + zoomAdjustment(targetCenter.lat, 0)
  const minZoom = constrain({ ...targetCenter, zoom: Math.min(viewport.minZoom + zoomAdjustment(targetCenter.lat, 0), fromZoom, toZoom) + zoomAdjustment(0, targetCenter.lat) }, viewport).zoom
  const lowestZoom = minZoom + zoomAdjustment(targetCenter.lat, 0)

  const w0 = Math.max(viewport.width, viewport.height)
  const w1 = w0 / 2 ** (toZoom - fromZoom)
  const wMax = w0 / 2 ** (lowestZoom - fromZoom)
  const rho = Math.min(curve, Math.sqrt((wMax / u1) * 2))
  const rho2 = rho * rho
  const zoomOutFactor = (descent: boolean) => {
    const b = (w1 * w1 - w0 * w0 + (descent ? -1 : 1) * rho2 * rho2 * u1 * u1) / (2 * (descent ? w1 : w0) * rho2 * u1)
    return Math.log(Math.sqrt(b * b + 1) - b)
  }
  const r0 = zoomOutFactor(false)
  let w = (s: number) => Math.cosh(r0) / Math.cosh(r0 + rho * s)
  let u = (s: number) => (w0 * ((Math.cosh(r0) * Math.tanh(r0 + rho * s) - Math.sinh(r0)) / rho2)) / u1
  let S = (zoomOutFactor(true) - r0) / rho
  if (Math.abs(u1) < 0.000002 || !Number.isFinite(S)) {
    if (Math.abs(w0 - w1) < 0.000001) return null
    const k = w1 < w0 ? -1 : 1
    S = Math.abs(Math.log(w1 / w0)) / rho
    u = () => 0
    w = (s) => Math.exp(k * rho * s)
  }

  const dLng = angleBetween(start.lng, targetCenter.lng)
  const dLat = angleBetween(start.lat, targetCenter.lat)
  return {
    duration: duration ?? (1000 * S) / speed,
    step: (now, k) => {
      const s = k * S
      const c = k === 1 ? targetCenter : interpolateCenter(start, dLng, dLat, u(s))
      let frame = withCenter(now, viewport, wrapLng(c.lng), c.lat)
      frame = withZoom(frame, viewport, k === 1 ? targetZoom : fromZoom + Math.log2(1 / w(s)) + zoomAdjustment(0, c.lat))
      if (k === 1) frame = withCenter(frame, viewport, wrapLng(targetCenter.lng), targetCenter.lat)
      return frame
    },
  }
}

/** A drag's movement in one frame, in pixels, and when, in milliseconds. */
export interface DragSample {
  time: number
  dx: number
  dy: number
}

export interface Coast {
  center: [number, number]
  /** In milliseconds. */
  duration: number
}

/**
 * The coast after a drag lets go (MapLibre's pan inertia): how fast the last moments of the drag went,
 * slowed by MapLibre's deceleration, as an ease to where it stops. Null when the drag had stopped.
 */
export function coast(samples: readonly DragSample[], now: number, camera: Camera): Coast | null {
  const linearity = 0.3
  const deceleration = 2500
  const maxSpeed = 1400
  const recent = samples.filter(({ time }) => now - time <= 160)
  let first = Math.max(0, recent.length - 2)
  while (first > 0 && recent[first - 1].time >= now - 60) first--
  const entries = recent.slice(first)
  if (entries.length < 2) return null
  let dx = 0
  let dy = 0
  for (const sample of entries.slice(1)) {
    dx += sample.dx
    dy += sample.dy
  }
  const distance = Math.hypot(dx, dy)
  if (!distance) return null
  const seconds = (now - entries[0].time) / 1000
  const speed = Math.max(-maxSpeed, Math.min(maxSpeed, (distance * linearity) / seconds))
  const duration = Math.abs(speed) / (deceleration * linearity)
  const amount = speed * (duration / 2)
  const pan = { x: (dx * amount) / distance, y: (dy * amount) / distance }

  // MapLibre's computeGlobePanCenter: the longitude goes faster away from the equator, less so zoomed out.
  const equatorZoom = camera.zoom + zoomAdjustment(camera.lat, 0)
  const scale = (lat: number) => Math.cos(Math.min(Math.abs(lat), maxLatitude) * radians)
  const t = remapSaturate(equatorZoom, 7, 3, 0, 1)
  const lngSpeed = (1 - t) / scale(camera.lat) + t / scale(Math.min(Math.abs(camera.lat), 60))
  const degreesPerPixel = 360 / (2 * Math.PI * ((512 * 2 ** camera.zoom) / (2 * Math.PI) / scale(camera.lat)))
  let lng = camera.lng - pan.x * degreesPerPixel * lngSpeed
  const lat = Math.max(-90, Math.min(90, camera.lat + pan.y * degreesPerPixel))
  // Never more than half the way round, which would coast the wrong way.
  if (Math.abs(lng - camera.lng) > 180) lng = camera.lng + 179.5 * Math.sign(lng - camera.lng)
  return { center: [lng, lat], duration: duration * 1000 }
}

/**
 * MapLibre's keyboard steps, as eases: arrows turn the globe 100 pixels, + and - zoom 1 (2 with Shift).
 * Shift and an arrow, which turns or tilts the map there, does nothing, as ScoreMap turns rotation off.
 */
export function keyMove(key: string, shiftKey: boolean, camera: Camera): EaseTarget | null {
  const step = 100
  const zoomBy = shiftKey ? 2 : 1
  const at: [number, number] = [camera.lng, camera.lat]
  switch (key) {
    case '=':
    case '+':
      return { center: at, zoom: camera.zoom + zoomBy }
    case '-':
    case '_':
      return { center: at, zoom: camera.zoom - zoomBy }
    case 'ArrowLeft':
      return shiftKey ? null : { center: at, zoom: camera.zoom, offset: [step, 0] }
    case 'ArrowRight':
      return shiftKey ? null : { center: at, zoom: camera.zoom, offset: [-step, 0] }
    case 'ArrowUp':
      return shiftKey ? null : { center: at, zoom: camera.zoom, offset: [0, step] }
    case 'ArrowDown':
      return shiftKey ? null : { center: at, zoom: camera.zoom, offset: [0, -step] }
    default:
      return null
  }
}

export interface Padding {
  top: number
  bottom: number
  left: number
  right: number
}

/**
 * MapLibre's cameraForBounds on the globe: the box fitted on a flat (Mercator) map first, for its
 * center and a first zoom, then the zoom brought down until the box's corners and edge midpoints fit
 * inside the padding on the globe. Null when they can't.
 */
export function cameraForBounds(
  camera: Camera,
  viewport: Viewport,
  [southWest, northEast]: [[number, number], [number, number]],
  padding: Padding = { top: 0, bottom: 0, left: 0, right: 0 },
  maxZoom = viewport.maxZoom,
): Camera | null {
  // MapLibre's adjustAntiMeridian: a box whose west is east of its east goes over 180°.
  const west = southWest[0]
  const east = northEast[0] < west ? northEast[0] + 360 : northEast[0]
  const south = Math.min(southWest[1], northEast[1])
  const north = Math.max(southWest[1], northEast[1])

  const mercatorX = (lng: number) => (180 + lng) / 360
  const mercatorY = (lat: number) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * radians) / 2))) / 360
  const latOf = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(((180 - y * 360) * Math.PI) / 180)) - 90
  const clampedLat = (lat: number) => Math.max(-maxLatitude, Math.min(maxLatitude, lat))
  const x0 = mercatorX(west)
  const x1 = mercatorX(east)
  const y0 = mercatorY(clampedLat(north))
  const y1 = mercatorY(clampedLat(south))
  const width = viewport.width - padding.left - padding.right
  const height = viewport.height - padding.top - padding.bottom
  const scaleX = width / ((x1 - x0) * 512)
  const scaleY = height / ((y1 - y0) * 512)
  if (scaleX < 0 || scaleY < 0) return null
  const flatZoom = Math.min(Math.log2(Math.min(scaleX, scaleY)), maxZoom)
  // The padding's offset, at the zoom the box is fitted at.
  const shift = 512 * 2 ** flatZoom
  const middleX = (mercatorX(west) + mercatorX(east)) / 2 - (padding.left - padding.right) / 2 / shift
  const middleY = (mercatorY(north) + mercatorY(south)) / 2 - (padding.top - padding.bottom) / 2 / shift
  const center = { lng: middleX * 360 - 180, lat: latOf(middleY) }

  let fitted = withCenter(camera, viewport, center.lng, center.lat)
  fitted = withZoom(fitted, viewport, flatZoom)
  const view = viewOf(fitted, viewport)
  // The view's projection as rows (see GlobeView.matrix), kept in full precision.
  const sx = (2 * view.cameraHeight) / viewport.width
  const sy = (2 * view.cameraHeight) / viewport.height
  const rows = {
    x: [sx * view.r[0], sx * view.r[1], sx * view.r[2], 0],
    y: [sy * view.u[0], sy * view.u[1], sy * view.u[2], 0],
    w: [-view.c[0], -view.c[1], -view.c[2], view.distance],
  }
  const left = (padding.left / viewport.width) * 2 - 1
  const right = ((viewport.width - padding.right) / viewport.width) * 2 - 1
  const top = (padding.top / viewport.height) * -2 + 1
  const bottom = ((viewport.height - padding.bottom) / viewport.height) * -2 + 1

  const flip = angleBetween(west, east) < 0
  const lngWest = flip ? east : west
  const lngEast = flip ? west : east
  const lngMid = lngWest + angleBetween(lngWest, lngEast) * 0.5
  const latMid = north + angleBetween(north, south) * 0.5
  const tests = [
    [west, north], [east, north], [west, south], [east, south],
    [lngEast, latMid], [lngWest, latMid], [lngMid, north], [lngMid, south],
  ].map(([lng, lat]) => toVec(lng, lat))
  const toCenter = toVec(center.lng, center.lat)
  let smallest = Number.POSITIVE_INFINITY
  const lesser = (scale: number | null) => {
    if (scale !== null && scale >= 0 && scale < smallest) smallest = scale
  }
  for (const v of tests) {
    if (left < 0) lesser(solveVectorScale(v, toCenter, rows.x, rows.w, left))
    if (right > 0) lesser(solveVectorScale(v, toCenter, rows.x, rows.w, right))
    if (top > 0) lesser(solveVectorScale(v, toCenter, rows.y, rows.w, top))
    if (bottom < 0) lesser(solveVectorScale(v, toCenter, rows.y, rows.w, bottom))
  }
  if (!Number.isFinite(smallest) || smallest === 0) return null
  return { lng: center.lng, lat: center.lat, zoom: Math.min(fitted.zoom + Math.log2(smallest), maxZoom) }
}

/**
 * How much to scale the globe (moving the camera along `toCenter` as zooming does) for a place to land
 * at `value` in clip space on the axis of `row` (`w` the clip w row). MapLibre's solveVectorScale.
 */
function solveVectorScale(v: Vec3, toCenter: Vec3, row: number[], w: number[], value: number): number | null {
  const dot = (a: Vec3, r: number[]) => a[0] * r[0] + a[1] * r[1] + a[2] * r[2]
  const vRow = dot(v, row)
  const vW = dot(v, w)
  const cRow = dot(toCenter, row)
  const cW = dot(toCenter, w)
  if (cRow + value * vW === vRow + value * cW || w[3] * (vRow - cRow) + row[3] * (cW - vW) + vRow * cW === cRow * vW) return null
  return (cRow + row[3] - value * cW - value * w[3]) / (cRow - vRow - value * cW + value * vW)
}
