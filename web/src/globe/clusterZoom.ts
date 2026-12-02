
/** A point on screen, in pixels. */
export interface ScreenPoint {
  x: number
  y: number
}

/**
 * How far apart, on screen, a card cluster's venues are zoomed to: well past the 12 px within which their
 * pins gather in split view (see scoreCardMarkers' venueSizes), so each shows apart once there.
 */
const apart = 48

/**
 * Where to zoom in on a card cluster in split view, so it splits apart (see GlobeMap.openMarker): the
 * middle of its venues on screen, and the zoom that puts the two nearest of them `apart`. Each zoom level
 * doubles the distances on screen. It zooms in at least one level, so a click always goes somewhere,
 * and no further than the map can; venues at the same spot never split, so those zoom in all the way.
 */
export function clusterZoom(venues: readonly ScreenPoint[], zoom: number, maxZoom: number): { middle: ScreenPoint; zoom: number } {
  const middle = {
    x: venues.reduce((sum, { x }) => sum + x, 0) / venues.length,
    y: venues.reduce((sum, { y }) => sum + y, 0) / venues.length,
  }
  let nearest = Infinity
  for (let i = 0; i < venues.length; i++) {
    for (let j = i + 1; j < venues.length; j++) {
      nearest = Math.min(nearest, Math.hypot(venues[i].x - venues[j].x, venues[i].y - venues[j].y))
    }
  }
  const levels = nearest === Infinity ? 1 : Math.log2(apart / nearest)
  return { middle, zoom: Math.min(maxZoom, zoom + Math.max(1, levels)) }
}
