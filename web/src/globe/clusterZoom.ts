
/** A point on screen, in pixels. */
export interface ScreenPoint {
  x: number
  y: number
}

/**
 * How far apart, on screen, a picked venue is zoomed to from its card cluster's others: well past the
 * 12 px within which pins gather in split view (see scoreCardMarkers' venueSizes), so it shows apart.
 */
const apart = 48

/**
 * How far apart the two parts of a card cluster are zoomed to, so it splits: past the 16 px within which
 * two card clusters' marks gather (their 8 px radius each), with room to spare, as a cluster's mark sits
 * at the middle of its venues rather than at any one.
 */
const split = 24

/** The least a click on a card cluster zooms in, so it always goes somewhere. */
const leastStep = 0.5

/**
 * How far to zoom in on a card cluster in split view so it splits in two, at least one venue showing
 * apart from the rest (see GlobeMap.zoomIntoCluster, which then fits all its venues in view); a click on
 * a card cluster left over does the same again. Venues are given where they lie on the map at zoom 0
 * (512 px across the world, as MapLibre's tiles are), so the camera's tilt doesn't skew them. It splits
 * once the widest gap that holds it together (the longest link of the shortest tree joining its venues)
 * reaches `split` on screen, each zoom level doubling the distances. It zooms in at least `leastStep` and
 * no further than the map can. Venues at the same spot (under a pixel apart even at the map's closest
 * zoom) never split, so they count as one; for a cluster all at one spot it gives null.
 */
export function splitZoom(venues: readonly ScreenPoint[], zoom: number, maxZoom: number): number | null {
  const scale = 2 ** maxZoom
  const spots: ScreenPoint[] = []
  for (const venue of venues) {
    if (!spots.some((spot) => Math.hypot(spot.x - venue.x, spot.y - venue.y) * scale < 1)) spots.push(venue)
  }
  if (spots.length < 2) return null
  return Math.min(maxZoom, Math.max(zoom + leastStep, Math.log2(split / widestLink(spots))))
}

/** The longest link of the shortest tree joining the spots (Prim's): the gap that last holds them together. */
function widestLink(spots: readonly ScreenPoint[]): number {
  const reach = spots.map(() => Infinity)
  const joined = spots.map(() => false)
  reach[0] = 0
  let widest = 0
  for (let step = 0; step < spots.length; step++) {
    let next = -1
    for (let i = 0; i < spots.length; i++) if (!joined[i] && (next < 0 || reach[i] < reach[next])) next = i
    joined[next] = true
    widest = Math.max(widest, reach[next])
    for (let i = 0; i < spots.length; i++) {
      if (!joined[i]) reach[i] = Math.min(reach[i], Math.hypot(spots[i].x - spots[next].x, spots[i].y - spots[next].y))
    }
  }
  return widest
}

/**
 * The zoom that puts one venue `apart` from the nearest of the others in its card cluster, for a pick from
 * the events list in split view (see CameraMoves), so one move takes it there rather than a step at a
 * time. It doesn't zoom out, nor further than the map can. Venues at the same spot never split, so they
 * don't count; with none left, it stays at `zoom`.
 */
export function zoomApart(venue: ScreenPoint, others: readonly ScreenPoint[], zoom: number, maxZoom: number): number {
  let nearest = Infinity
  for (const other of others) {
    const distance = Math.hypot(other.x - venue.x, other.y - venue.y)
    if (distance >= 0.5) nearest = Math.min(nearest, distance)
  }
  if (nearest === Infinity) return zoom
  return Math.min(maxZoom, zoom + Math.max(0, Math.log2(apart / nearest)))
}
