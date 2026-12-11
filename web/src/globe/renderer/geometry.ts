// Places on the globe and points on screen, as the app and our renderer pass them about: our own
// `LngLat`, `Point` and `LngLatBounds`, with only what ScoreMap uses of MapLibre's. MapLibre's own
// are the same shape, so values pass either way on its path (see RendererMap).

/** A place as [longitude, latitude], or anything with `lng` and `lat`. */
export type LngLatLike = LngLat | { lng: number; lat: number } | [number, number]

/** A point on screen as [x, y], or anything with `x` and `y`. */
export type PointLike = Point | { x: number; y: number } | [number, number]

/** A place on the globe, in degrees. */
export class LngLat {
  readonly lng: number
  readonly lat: number

  constructor(lng: number, lat: number) {
    if (Number.isNaN(lng) || Number.isNaN(lat)) throw new Error(`Invalid LngLat object: (${lng}, ${lat})`)
    this.lng = lng
    this.lat = lat
    if (lat > 90 || lat < -90) throw new Error('Invalid LngLat latitude value: must be between -90 and 90')
  }

  /** The same place with its longitude in -180 to 180. */
  wrap(): LngLat {
    return new LngLat(wrapLongitude(this.lng), this.lat)
  }

  toArray(): [number, number] {
    return [this.lng, this.lat]
  }

  static convert(input: LngLatLike): LngLat {
    if (input instanceof LngLat) return input
    if (Array.isArray(input)) return new LngLat(Number(input[0]), Number(input[1]))
    return new LngLat(Number(input.lng), Number(input.lat))
  }
}

/** A longitude in -180 to 180. */
function wrapLongitude(lng: number): number {
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180
  return wrapped === -180 ? 180 : wrapped
}

/** A point on screen, in CSS pixels from the map's top left. */
export class Point {
  x: number
  y: number

  constructor(x: number, y: number) {
    this.x = x
    this.y = y
  }

  clone(): Point {
    return new Point(this.x, this.y)
  }

  add(other: { x: number; y: number }): Point {
    return new Point(this.x + other.x, this.y + other.y)
  }

  sub(other: { x: number; y: number }): Point {
    return new Point(this.x - other.x, this.y - other.y)
  }

  mult(k: number): Point {
    return new Point(this.x * k, this.y * k)
  }

  div(k: number): Point {
    return new Point(this.x / k, this.y / k)
  }

  dist(other: { x: number; y: number }): number {
    return Math.hypot(other.x - this.x, other.y - this.y)
  }

  equals(other: { x: number; y: number }): boolean {
    return this.x === other.x && this.y === other.y
  }

  static convert(input: PointLike): Point {
    if (input instanceof Point) return input
    if (Array.isArray(input)) return new Point(Number(input[0]), Number(input[1]))
    return new Point(Number(input.x), Number(input.y))
  }
}

/** The box from a south-west corner to a north-east one. */
export class LngLatBounds {
  private sw: LngLat
  private ne: LngLat

  constructor(sw: LngLatLike, ne: LngLatLike) {
    this.sw = LngLat.convert(sw)
    this.ne = LngLat.convert(ne)
  }

  /** Grows the box to hold this place too. */
  extend(place: LngLatLike): this {
    const { lng, lat } = LngLat.convert(place)
    this.sw = new LngLat(Math.min(this.sw.lng, lng), Math.min(this.sw.lat, lat))
    this.ne = new LngLat(Math.max(this.ne.lng, lng), Math.max(this.ne.lat, lat))
    return this
  }

  getSouthWest(): LngLat {
    return this.sw
  }

  getNorthEast(): LngLat {
    return this.ne
  }

  getCenter(): LngLat {
    return new LngLat((this.sw.lng + this.ne.lng) / 2, (this.sw.lat + this.ne.lat) / 2)
  }

  /** The corners as [south-west, north-east], the form MapLibre's own calls take too. */
  toArray(): [[number, number], [number, number]] {
    return [this.sw.toArray(), this.ne.toArray()]
  }
}

/**
 * Where a place is on the Web Mercator square, each axis 0 to 1 from the top left, as MapLibre's
 * `MercatorCoordinate.fromLngLat` has it.
 */
export function mercatorCoordinate({ lng, lat }: { lng: number; lat: number }): { x: number; y: number } {
  const x = (180 + lng) / 360
  const y = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360
  return { x, y }
}
