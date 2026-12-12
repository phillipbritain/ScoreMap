// RendererMap: the seam between the app and our globe renderer (GlobeRenderer, ADR-0042, ADR-0043).
// The app holds a RendererMap, never the renderer's own type.
//
// It and the types it names import with `.ts`, as the page scripts read them too (tsconfig.scripts.json).

import type { LngLat, LngLatLike, Point, PointLike } from './geometry.ts'
import type {
  CircleHit,
  CircleItem,
  GlobeLayer,
  LabelHit,
  LabelItem,
  ObstacleItem,
  SpriteImage,
  SpriteItem,
} from './layers.ts'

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

/** The events the app listens for, by type. */
export interface MapEventType {
  click: MapMouseEvent
  dblclick: MapMouseEvent
  contextmenu: MapMouseEvent
  mousemove: MapMouseEvent
  movestart: MapMovementEvent
  move: MapMovementEvent
  moveend: MapMovementEvent
  load: MapEvent
  render: MapEvent
  idle: MapEvent
  resize: MapEvent
  remove: MapEvent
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

  // Layers (ADR-0043).
  setLayers(layers: readonly GlobeLayer[]): this
  addLayer(layer: GlobeLayer, before?: string): this
  hasLayer(id: string): boolean
  layerIds(): string[]
  isLayerLoaded(id: string): boolean
  setMeshUrl(layerId: string, url: string): this
  setCircles(layerId: string, items: readonly CircleItem[]): this
  setLabels(layerId: string, items: readonly LabelItem[]): this
  setLabelsUrl(layerId: string, url: string): this
  setSprites(layerId: string, items: readonly SpriteItem[]): this
  setObstacles(layerId: string, items: readonly ObstacleItem[]): this
  addImage(id: string, image: SpriteImage): this
  hasImage(id: string): boolean
  /** Asks for an icon a sprites layer names that hasn't been registered yet. */
  setMissingImageResolver(resolve: (id: string) => void): this
  /** Circles drawn within `box` on screen, top layer first. */
  hitCircles(box: [PointLike, PointLike], layerIds: readonly string[]): CircleHit[]
  /** Labels placed in the last frame for these layers, top layer first. */
  renderedLabels(layerIds: readonly string[]): LabelHit[]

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
