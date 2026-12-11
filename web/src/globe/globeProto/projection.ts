// PROTOTYPE (?globeProto=1): ScoreMap's own globe renderer, measured against MapLibre. Throwaway.
//
// The globe's camera, as MapLibre's globe ('vertical-perspective') has it, so every place lands on the
// same pixel as it would there (see zoomLevels.ts): a sphere whose radius in pixels is 512 * 2^zoom / 2π,
// over the cosine of the latitude the view is centered at, seen straight down by a perspective camera
// 1.5 view heights above the middle of the view (MapLibre's field of view, about 36.87°). It never tilts
// or turns: north is up.

export type Vec3 = [number, number, number]

/** MapLibre's vertical field of view, in degrees (see zoomLevels.fieldOfView). */
export const fieldOfView = (Math.atan(0.75) * 180) / Math.PI
/** The furthest from the equator the view centers, as MapLibre's. */
export const maxLatitude = 85.051129
const radians = Math.PI / 180

/** A place on the unit sphere: x east at 0° longitude... (0, 0) is +z, the north pole +y. */
export function toVec(lng: number, lat: number): Vec3 {
  const l = lng * radians
  const p = lat * radians
  const c = Math.cos(p)
  return [c * Math.sin(l), Math.sin(p), c * Math.cos(l)]
}

export function toLngLat([x, y, z]: Vec3): [number, number] {
  return [Math.atan2(x, z) / radians, Math.asin(Math.max(-1, Math.min(1, y))) / radians]
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** The camera at one moment, and where it puts things on screen. */
export class GlobeView {
  readonly lng: number
  readonly lat: number
  readonly zoom: number
  readonly width: number
  readonly height: number
  /** The globe's radius on screen, in pixels. */
  readonly radius: number
  /** How far the camera is above the middle of the view, in pixels (its focal length too). */
  readonly cameraHeight: number
  /** How far the camera is from the globe's center, in globe radii. */
  readonly distance: number
  /** Toward the camera from the globe's center, east and north at the center of the view. */
  readonly c: Vec3
  readonly r: Vec3
  readonly u: Vec3

  constructor(lng: number, lat: number, zoom: number, width: number, height: number) {
    this.lng = lng
    this.lat = lat
    this.zoom = zoom
    this.width = width
    this.height = height
    this.radius = (512 * 2 ** zoom) / (2 * Math.PI * Math.cos(lat * radians))
    this.cameraHeight = (0.5 / Math.tan((fieldOfView * radians) / 2)) * height
    this.distance = 1 + this.cameraHeight / this.radius
    const l = lng * radians
    const p = lat * radians
    this.c = toVec(lng, lat)
    this.r = [Math.cos(l), 0, -Math.sin(l)]
    this.u = [-Math.sin(p) * Math.sin(l), Math.cos(p), -Math.sin(p) * Math.cos(l)]
  }

  /** How much MapLibre scales a symbol at this place: 1 at the view's center, less farther away. */
  perspective(p: Vec3): number {
    const ratio = 0.5 + (0.5 * (this.distance - 1)) / (this.distance - dot(p, this.c))
    return Math.min(4, Math.max(0, ratio))
  }

  /** Whether a place on the unit sphere faces the camera (is in front of the globe's horizon). */
  faces(p: Vec3): boolean {
    return dot(p, this.c) * this.distance > 1
  }

  /** Where a place on the unit sphere lands on screen, in pixels from the view's top left. */
  projectVec(p: Vec3): { x: number; y: number } {
    const xc = dot(p, this.r)
    const yc = dot(p, this.u)
    const zc = this.distance - dot(p, this.c)
    const f = this.cameraHeight
    return { x: this.width / 2 + (f * xc) / zc, y: this.height / 2 - (f * yc) / zc }
  }

  project(lng: number, lat: number): { x: number; y: number } {
    return this.projectVec(toVec(lng, lat))
  }

  /** The place on the globe at a point on screen, or the nearest on its rim for a point in the sky. */
  unproject(x: number, y: number): { lngLat: [number, number]; hit: boolean } {
    const { r, u, c, radius: R, cameraHeight: h, distance: D } = this
    const dx = (x - this.width / 2) / R
    const dy = (y - this.height / 2) / R
    const dz = h / R
    const d: Vec3 = [r[0] * dx - u[0] * dy - c[0] * dz, r[1] * dx - u[1] * dy - c[1] * dz, r[2] * dx - u[2] * dy - c[2] * dz]
    const e: Vec3 = [c[0] * D, c[1] * D, c[2] * D]
    const a = dot(d, d)
    const b = 2 * dot(e, d)
    const k = D * D - 1
    const disc = b * b - 4 * a * k
    const t = disc >= 0 ? (-b - Math.sqrt(disc)) / (2 * a) : -b / (2 * a)
    const q: Vec3 = [e[0] + t * d[0], e[1] + t * d[1], e[2] + t * d[2]]
    const n = Math.hypot(...q)
    return { lngLat: toLngLat([q[0] / n, q[1] / n, q[2] / n]), hit: disc >= 0 }
  }

  /**
   * The matrix taking a place on the unit sphere to clip space (column-major, for WebGL): x and y
   * scaled so x/w and y/w are the view's normalized coordinates, z left at 0.
   */
  matrix(): Float32Array {
    const { r, u, c, distance: D } = this
    const f = this.cameraHeight
    const sx = (2 * f) / this.width
    const sy = (2 * f) / this.height
    // Rows: clip.x = sx r·p, clip.y = sy u·p, clip.z = 0, clip.w = D - c·p.
    return new Float32Array([
      sx * r[0], sy * u[0], 0, -c[0],
      sx * r[1], sy * u[1], 0, -c[1],
      sx * r[2], sy * u[2], 0, -c[2],
      0, 0, 0, D,
    ])
  }
}

/** Wraps a longitude into -180 to 180. */
export function wrapLng(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180
}

export function clampLat(lat: number): number {
  return Math.max(-maxLatitude, Math.min(maxLatitude, lat))
}

/** The angle between two places, in degrees. */
export function degreesBetween(a: [number, number], b: [number, number]): number {
  const d = dot(toVec(a[0], a[1]), toVec(b[0], b[1]))
  return Math.acos(Math.max(-1, Math.min(1, d))) / radians
}
