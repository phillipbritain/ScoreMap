// The MapLibre path: the globe drawn by MapLibre GL, the default until the switch to our renderer
// (ADR-0042, "How it lands"). The only module that imports maplibre-gl: the app takes MapLibre's
// `Map` as a RendererMap, whose types are our own, and MapLibre reads the same values (see geometry
// and styleSpec), so nothing else knows which renderer draws the globe.

import { Map as MapLibreMap, Marker as MapLibreMarker, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { PlacedMarker } from './marker'
import type { RendererMap } from './rendererMap'
import type { StyleSpecification } from './styleSpec'

// MapLibre's default worker path doesn't survive Vite's bundling.
setWorkerUrl(workerUrl)

export interface MapLibreOptions {
  container: HTMLElement
  center: [number, number]
  zoom: number
  minZoom?: number
  maxZoom?: number
  /** A style to start with, as the browser tests give one; the app sets its own after (see GlobeMap). */
  style?: StyleSpecification
  /** Place names placed afresh every frame (0), as the app has them, or faded in and out over this many milliseconds. */
  fadeDuration?: number
  /** Off unless asked, as the app has its own (see zoomOnDoubleGestures). */
  doubleClickZoom?: boolean
}

/**
 * MapLibre's map, as the app holds it: north up, never tilted, with no attribution control, and the
 * app's own double-click zoom in place of MapLibre's.
 */
export function mapLibreMap({ style, fadeDuration = 0, doubleClickZoom = false, ...options }: MapLibreOptions): RendererMap {
  const map = new MapLibreMap({
    ...options,
    // Its own style types are MapLibre's whole language; ours is the part both renderers draw.
    style: style as ConstructorParameters<typeof MapLibreMap>[0]['style'],
    attributionControl: false,
    // Place names are placed afresh every frame, not once each fade has played: between placements
    // they turn with the globe, so names gone over the horizon were still written at its edge.
    // They pop in and out (score cards fade).
    fadeDuration,
    // North stays up, and the globe never tilts.
    dragRotate: false,
    touchPitch: false,
    // The globe's own zoom gestures go a whole zoom step (see zoomOnDoubleGestures).
    doubleClickZoom,
  })
  return map as unknown as RendererMap
}

/** The class of MapLibre's map, for the browser tests that spy on its methods. */
export const MapLibreMapClass = MapLibreMap

/** Whether a RendererMap is MapLibre's. */
export function isMapLibreMap(map: RendererMap): boolean {
  return (map as unknown) instanceof MapLibreMap
}

export interface MarkerOptions {
  element?: HTMLElement
  anchor?: 'center' | 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
  subpixelPositioning?: boolean
}

/** A MapLibre marker, for a MapLibre map (see Marker). */
export function mapLibreMarker(options: MarkerOptions): PlacedMarker {
  return new MapLibreMarker(options) as unknown as PlacedMarker
}
