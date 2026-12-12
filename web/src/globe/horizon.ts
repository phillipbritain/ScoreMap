import { LngLat, type LngLatLike } from './renderer/geometry'
import type { RendererMap } from './renderer/rendererMap'
import { degreesApart, radians, type GlobePoint } from './geo'
import { cameraDistance } from './zoomLevels'

/** The zooms between which the globe flattens into a flat map as the viewer zooms in. */
export const flatteningZooms = { from: 11, to: 12 } as const

/**
 * True when a place is on the far side of the globe from the viewer, behind its horizon. The map
 * hides what it draws there itself; this is for what goes over the map (score cards) or is laid out
 * around what it draws (place names). For many places in one frame, use behindGlobeTest, which
 * reads the camera once.
 */
export function isBehindGlobe(map: RendererMap, lngLat: LngLatLike): boolean {
  return behindGlobeTest(map)(lngLat)
}

/**
 * isBehindGlobe for the map's view now, for testing many places in one frame: the camera is read
 * once, here, rather than for each place, as laying out the city names tests thousands of cities a
 * frame. Take a new one each frame.
 */
export function behindGlobeTest(map: RendererMap): (lngLat: LngLatLike) => boolean {
  if (map.getZoom() >= flatteningZooms.to) return () => false
  const { center, cameraDistance } = globeView(map)
  return (lngLat) => {
    const { lng: longitude, lat: latitude } = LngLat.convert(lngLat)
    return cameraDistance * Math.cos(degreesApart(center, { longitude, latitude }) * radians) < 1
  }
}

/**
 * Where the viewer looks at the globe from: the point at the center of the view, and how far the
 * camera is from the globe's center, in globe radii.
 */
export interface GlobeView {
  center: GlobePoint
  cameraDistance: number
}

/**
 * The map's view of the globe now. Its height is the container's as the map last measured it, which it
 * sized the canvas from (rounded to the device's pixels), not read from the container again: that read
 * makes the browser restyle the page there and then, the score cards having moved since.
 */
export function globeView(map: RendererMap): GlobeView {
  const { lng: longitude, lat: latitude } = map.getCenter()
  const view = { height: Math.round(map.getCanvas().height / map.getPixelRatio()), fov: map.getVerticalFieldOfView() }
  return { center: { longitude, latitude }, cameraDistance: cameraDistance({ zoom: map.getZoom(), latitude }, view) }
}

/**
 * How much a small patch of the globe at `point` is squashed on screen by facing away from the
 * viewer: 1 facing them square on, falling to 0 at the horizon and below it beyond.
 */
export function foreshortening({ center, cameraDistance: d }: GlobeView, point: GlobePoint): number {
  const toCenter = Math.cos(degreesApart(center, point) * radians)
  return (d * toCenter - 1) / Math.sqrt(d * d - 2 * d * toCenter + 1)
}

/**
 * Between what foreshortening (see foreshortening) place names fade out toward the horizon: shown
 * whole down to `shown`, gone from `gone`.
 */
export const horizonFadeBand = { shown: 0.6, gone: 0.4 } as const

/**
 * How much of a place name at `point` shows, from 1 (all of it) to 0 (none), as it nears the
 * horizon (see horizonFadeBand).
 */
export function horizonFade(view: GlobeView, point: GlobePoint): number {
  const { shown, gone } = horizonFadeBand
  return Math.max(0, Math.min(1, (foreshortening(view, point) - gone) / (shown - gone)))
}
