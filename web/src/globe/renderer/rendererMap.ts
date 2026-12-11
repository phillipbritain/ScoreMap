// RendererMap: the seam between the app and whatever draws the globe. It's the part of MapLibre's
// `Map` the app calls, with the same names and behavior, and no more: our renderer (GlobeRenderer)
// implements it, and MapLibre's `Map` is taken as one on its path (mapLibre.ts) until the switch
// (ADR-0042, "How it lands"). The app holds a RendererMap, never either renderer's own type.
//
// It and the types it names import with `.ts`, as the page scripts read them too (tsconfig.scripts.json).

import type { FeatureCollection, Feature } from 'geojson'
import type { LngLat, LngLatLike, Point, PointLike } from './geometry.ts'
import type {
  CustomLayerInterface,
  GeoJSONFeature,
  GeoJSONSourceSpecification,
  LayerSpecification,
  MapGeoJSONFeature,
  ProjectionSpecification,
  StyleImageInterface,
  StyleSpecification,
} from './styleSpec.ts'

/** Every event the map fires: its type and the map. */
export interface MapEvent {
  type: string
  target: RendererMap
}

/** A click, double click, right click or mouse move on the map. */
export interface MapMouseEvent extends MapEvent {
  originalEvent: MouseEvent
  /** Where on the map, from its top left. */
  point: Point
  /** The place on the globe there. */
  lngLat: LngLat
}

/**
 * The camera starting to move, moving, or coming to rest. `originalEvent` is the page event of a
 * gesture that moved it, none for a move the app made; the app's own data given to the move is on it too.
 */
export interface MapMovementEvent extends MapEvent {
  originalEvent?: Event
  [data: string]: unknown
}

/** A source's data arriving. */
export interface MapSourceDataEvent extends MapEvent {
  sourceId: string
  isSourceLoaded: boolean
  dataType: 'source'
  tile?: unknown
}

/** An icon the style names that the map hasn't been given. */
export interface MapStyleImageMissingEvent extends MapEvent {
  id: string
}

/** The events the app listens for, by type. */
export interface MapEventType {
  click: MapMouseEvent
  dblclick: MapMouseEvent
  contextmenu: MapMouseEvent
  mousemove: MapMouseEvent
  movestart: MapMovementEvent
  move: MapMovementEvent
  moveend: MapMovementEvent
  sourcedata: MapSourceDataEvent
  styleimagemissing: MapStyleImageMissingEvent
  'style.load': MapEvent
  load: MapEvent
  render: MapEvent
  idle: MapEvent
  resize: MapEvent
  remove: MapEvent
}

/** A GeoJSON source, whose data the app replaces. */
export interface GeoJSONSource {
  type: 'geojson'
  setData(data: FeatureCollection | Feature | string): unknown
  /** The data it was last given, once it has arrived. */
  getData(): Promise<FeatureCollection | Feature | string>
}

/** Padding inside the view, in pixels. */
export interface PaddingOptions {
  top: number
  bottom: number
  left: number
  right: number
}

/** Where the camera goes: any of its center, zoom and bearing, and how. */
export interface CameraOptions {
  center?: LngLatLike
  zoom?: number
  bearing?: number
  padding?: Partial<PaddingOptions>
  /** Puts the center this far from the middle of the view. */
  offset?: PointLike
  /** Holds this place still on screen through a zoom. */
  around?: LngLatLike
}

/** A camera move over time. */
export interface EaseToOptions extends CameraOptions {
  /** In milliseconds. */
  duration?: number
  /** Off to make the move at once, as a jump. */
  animate?: boolean
  easing?: (t: number) => number
}

/** The center and zoom fitting given bounds (see cameraForBounds). */
export interface CenterZoomBearing {
  center?: LngLat
  zoom?: number
  bearing?: number
}

/** The app's own data for a move, heard on its movement events (see MapMovementEvent). */
type MoveData = Record<string, unknown>

/** The handlers' switches and rates the app sets. */
export interface KeyboardHandler {
  enable(): void
  disable(): void
  disableRotation(): void
}

export interface ScrollZoomHandler {
  setWheelZoomRate(rate: number): void
  setZoomRate(rate: number): void
}

export interface TouchZoomRotateHandler {
  disableRotation(): void
  setZoomRate(rate: number): void
}

export interface RendererMap {
  // Events.
  on<T extends keyof MapEventType>(type: T, listener: (event: MapEventType[T]) => void): this
  off<T extends keyof MapEventType>(type: T, listener: (event: MapEventType[T]) => void): this
  once<T extends keyof MapEventType>(type: T, listener: (event: MapEventType[T]) => void): this
  once<T extends keyof MapEventType>(type: T): Promise<MapEventType[T]>

  // The page.
  getContainer(): HTMLElement
  getCanvasContainer(): HTMLElement
  getCanvas(): HTMLCanvasElement
  getPixelRatio(): number
  resize(): this
  triggerRepaint(): void
  remove(): void
  readonly keyboard: KeyboardHandler
  readonly scrollZoom: ScrollZoomHandler
  readonly touchZoomRotate: TouchZoomRotateHandler

  // The style.
  setStyle(style: StyleSpecification): this
  getStyle(): StyleSpecification
  isStyleLoaded(): boolean | void
  setProjection(projection: ProjectionSpecification): this
  getProjection(): ProjectionSpecification | undefined
  addSource(id: string, source: GeoJSONSourceSpecification): this
  getSource(id: string): GeoJSONSource | undefined
  isSourceLoaded(id: string): boolean
  addLayer(layer: LayerSpecification | CustomLayerInterface, before?: string): this
  getLayer(id: string): unknown
  setFilter(layer: string, filter: LayerFilter): this
  addImage(id: string, image: StyleImageInterface, options?: { pixelRatio?: number; sdf?: boolean }): this
  hasImage(id: string): boolean
  /** Asks for an icon the style names but hasn't been given, before the map says it's missing (see MapStyleImageMissingEvent). */
  setMissingStyleImageResolver(resolve: (id: string) => void): this
  setFeatureState(feature: { source: string; id?: string | number }, state: Record<string, unknown>): void
  getFeatureState(feature: { source: string; id?: string | number }): Record<string, unknown>
  querySourceFeatures(source: string): GeoJSONFeature[]
  /** The features of these layers drawn within the box on screen, or anywhere on it. */
  queryRenderedFeatures(box: [PointLike, PointLike], options: { layers: string[] }): MapGeoJSONFeature[]
  queryRenderedFeatures(options: { layers: string[] }): MapGeoJSONFeature[]

  // The camera.
  getCenter(): LngLat
  getZoom(): number
  getBearing(): number
  getMinZoom(): number
  getMaxZoom(): number
  setMinZoom(zoom: number): this
  setMaxZoom(zoom: number): this
  getVerticalFieldOfView(): number
  project(place: LngLatLike): Point
  unproject(point: PointLike): LngLat
  isMoving(): boolean
  isZooming(): boolean
  jumpTo(options: CameraOptions, data?: MoveData): this
  easeTo(options: EaseToOptions, data?: MoveData): this
  flyTo(options: EaseToOptions, data?: MoveData): this
  panBy(offset: PointLike, options?: EaseToOptions, data?: MoveData): this
  zoomTo(zoom: number, options?: EaseToOptions, data?: MoveData): this
  /** The camera fitting these bounds, given as [south-west, north-east] (see LngLatBounds.toArray). */
  cameraForBounds(bounds: [LngLatLike, LngLatLike], options?: { padding?: PaddingOptions; bearing?: number; maxZoom?: number }): CenterZoomBearing | undefined
  stop(): this
}

/** A layer's filter, or none to draw every feature. */
type LayerFilter = NonNullable<Extract<LayerSpecification, { filter?: unknown }>['filter']> | null
