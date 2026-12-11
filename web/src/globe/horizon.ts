import { LngLat, type LngLatLike } from './renderer/geometry'
import type { RendererMap, MapSourceDataEvent } from './renderer/rendererMap'
import type { ExpressionSpecification, GeoJSONFeature, ProjectionSpecification } from './renderer/styleSpec'
import { degreesApart, radians, type GlobePoint } from './geo'
import { cameraDistance } from './zoomLevels'

/** The zooms between which the globe flattens into a flat map as the viewer zooms in. */
export const flatteningZooms = { from: 11, to: 12 } as const

/**
 * The map's projection: a globe, flattening into a flat map between flatteningZooms. It's MapLibre's
 * own 'globe', spelled out so the horizon knows where the globe is round.
 */
export const globeProjection: ProjectionSpecification = {
  type: ['interpolate', ['linear'], ['zoom'], flatteningZooms.from, 'vertical-perspective', flatteningZooms.to, 'mercator'],
}

/**
 * True when a place is on the far side of the globe from the viewer, behind its horizon. MapLibre
 * hides what it draws there itself; this is for what goes over the map (score cards) or is laid out
 * around what it draws (place names). It's the horizon MapLibre clips against, where the lines from
 * the camera touch the globe, worked out from the map's public camera. A flat map has none.
 * For many places in one frame, use behindGlobeTest, which reads the camera once.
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
  const projection = map.getProjection()?.type
  if (projection === undefined || projection === 'mercator' || map.getZoom() >= flatteningZooms.to) return () => false
  const { center, cameraDistance } = globeView(map)
  return (lngLat) => {
    const { lng: longitude, lat: latitude } = LngLat.convert(lngLat)
    return cameraDistance * Math.cos(degreesApart(center, { longitude, latitude }) * radians) < 1
  }
}

/**
 * Where the viewer looks at the globe from: the point at the center of the view, and how far the
 * camera is from the globe's center, in globe radii. The globe is never tilted (the map tilts only
 * at street zoom, well past where it has flattened), so the camera is straight above the center of
 * the view.
 */
export interface GlobeView {
  center: GlobePoint
  cameraDistance: number
}

/**
 * The map's view of the globe now. Its height is the container's as MapLibre last measured it, which it
 * sized the canvas from (rounded to the device's pixels), not read from the container again: that read
 * makes the browser restyle the page there and then, the score cards having moved since, which several
 * times a frame cost more than all the rest of the globe's own work.
 */
export function globeView(map: RendererMap): GlobeView {
  const { lng: longitude, lat: latitude } = map.getCenter()
  const view = { height: Math.round(map.getCanvas().height / map.getPixelRatio()), fov: map.getVerticalFieldOfView() }
  return { center: { longitude, latitude }, cameraDistance: cameraDistance({ zoom: map.getZoom(), latitude }, view) }
}

/**
 * How much a small patch of the globe at `point` is squashed on screen by facing away from the
 * viewer: 1 facing them square on, falling to 0 at the horizon and below it beyond. It's the cosine
 * of the angle between the ground there and the line to the camera.
 */
export function foreshortening({ center, cameraDistance: d }: GlobeView, point: GlobePoint): number {
  const toCenter = Math.cos(degreesApart(center, point) * radians)
  return (d * toCenter - 1) / Math.sqrt(d * d - 2 * d * toCenter + 1)
}

/**
 * Between what foreshortening (see foreshortening) place names fade out toward the horizon: shown
 * whole down to `shown`, gone from `gone`. Squashed further, they'd crowd into an unreadable pile
 * along the globe's edge. Looking straight down at zoom 3 that's from about 40° to 50° from the center
 * of the view; zoomed in, where less of the globe shows, it comes nearer the center.
 */
export const horizonFadeBand = { shown: 0.6, gone: 0.4 } as const

/**
 * How much of a place name at `point` shows, from 1 (all of it) to 0
 * (none), as it nears the horizon (see horizonFadeBand).
 */
export function horizonFade(view: GlobeView, point: GlobePoint): number {
  const { shown, gone } = horizonFadeBand
  return Math.max(0, Math.min(1, (foreshortening(view, point) - gone) / (shown - gone)))
}

/** The feature state holding how much of a feature shows near the horizon (see fadeNearHorizon). */
const fadeState = 'horizonFade'

/** An opacity times how much of the feature shows near the horizon (all of it until fadeNearHorizon says). */
export function fadedByHorizon(opacity: number | ExpressionSpecification = 1): ExpressionSpecification {
  return ['*', opacity, ['coalesce', ['feature-state', fadeState], 1]]
}

// A change in fade smaller than this isn't worth setting.
const fadeStep = 0.02

/**
 * Fades the features of these GeoJSON sources as they near the horizon, frame by frame (see
 * horizonFade), through a feature state their layers' opacities read (see fadedByHorizon), but for
 * those `whole` says to show whole in this view. Each feature needs an id.
 * Returns a function that stops it.
 */
export function fadeNearHorizon(
  map: RendererMap,
  sources: readonly string[],
  whole: (source: string, id: string | number, view: GlobeView) => boolean = () => false,
): () => void {
  // The fade last set on each feature, by source.
  const set = new Map<string, Map<string | number, number>>(sources.map((source) => [source, new Map()]))
  const fade = () => {
    const view = globeView(map)
    for (const source of sources) {
      if (!map.getSource(source)) continue
      const was = set.get(source)!
      for (const feature of map.querySourceFeatures(source) as GeoJSONFeature[]) {
        const id = feature.id
        if (id === undefined || feature.geometry.type !== 'Point') continue
        const [longitude, latitude] = feature.geometry.coordinates
        const now = whole(source, id, view) ? 1 : horizonFade(view, { longitude, latitude })
        const before = was.get(id)
        if (before !== undefined && (before === now || (Math.abs(before - now) < fadeStep && now !== 0 && now !== 1))) continue
        was.set(id, now)
        map.setFeatureState({ source, id }, { [fadeState]: now })
      }
    }
  }
  // A source's new data is faded as soon as it arrives, before the frame that first draws it: else
  // that frame draws a feature new to the source whole, and one back in it at the fade it last had, so
  // names near the horizon flash in and out.
  const arrived = (event: MapSourceDataEvent) => {
    if (event.tile && sources.includes(event.sourceId)) fade()
  }
  // A new style has fresh sources, with no feature state.
  const forget = () => {
    for (const was of set.values()) was.clear()
  }
  map.on('render', fade)
  map.on('sourcedata', arrived)
  map.on('style.load', forget)
  return () => {
    map.off('render', fade)
    map.off('sourcedata', arrived)
    map.off('style.load', forget)
  }
}
