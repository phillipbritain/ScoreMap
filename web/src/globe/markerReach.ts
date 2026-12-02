import type { ScreenPoint } from './clusterZoom'

/**
 * How far from a small pin or card cluster's middle a click or tap still picks it, in pixels: wider than
 * the drawn dot, so it needn't be hit exactly, and wider still for a finger.
 */
export const mouseReach = 14
export const touchReach = 24

/** The marker whose middle is nearest the point, if any is within reach of it. */
export function nearestWithin<Marker extends ScreenPoint>(point: ScreenPoint, markers: readonly Marker[], reach: number): Marker | undefined {
  let nearest: Marker | undefined
  let nearestDistance = reach
  for (const marker of markers) {
    const distance = Math.hypot(marker.x - point.x, marker.y - point.y)
    if (distance <= nearestDistance) {
      nearest = marker
      nearestDistance = distance
    }
  }
  return nearest
}
