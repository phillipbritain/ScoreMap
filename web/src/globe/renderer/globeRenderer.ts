// GlobeRenderer: our own globe renderer (ADR-0042), as the app holds it, a RendererMap. It has only
// what ScoreMap calls on a map (camera, events, GeoJSON sources, layers, images, feature state,
// queries, handlers), with MapLibre's names and behavior, so GlobeMap and everything it builds run on
// it as on MapLibre. The whole globe goes to the GPU once; per frame only the camera changes, and the
// score cards' few circles and the visible names are written. There are no tiles, no worker and no
// symbol buckets. A lost GPU context is waited out and everything put back on the GPU when it
// returns; a new pixel ratio (a window moved to another screen, the browser's zoom) sizes the canvas
// and writes the names again for it.

import { LngLat, LngLatBounds, Point, type LngLatLike, type PointLike } from './geometry'
import { Gestures } from './gestures'
import { clampLat, degreesBetween, fieldOfView, GlobeView, toLngLat, toVec, wrapLng } from './projection'
import { Painter } from './painter'
import type { CameraOptions, CenterZoomBearing, EaseToOptions, GeoJSONSource, MapEventType, PaddingOptions, RendererMap } from './rendererMap'
import { RendererStyle, type StyleHost, type StyleImage } from './style'
import type { CustomLayerInterface, GeoJSONFeature, GeoJSONSourceSpecification, LayerSpecification, MapGeoJSONFeature, ProjectionSpecification, StyleImageInterface, StyleSpecification } from './styleSpec'

export interface GlobeRendererOptions {
  container: HTMLElement
  center: [number, number]
  zoom: number
  minZoom?: number
  maxZoom?: number
}

type Listener = (event: Record<string, unknown> & { type: string }) => void

interface Animation {
  start: number
  duration: number
  zooming: boolean
  data: Record<string, unknown>
  /** Sets the camera this far through, 0 to 1. */
  step: (t: number) => void
}

// MapLibre's default easing for eases, and for the coast after a drag.
const ease = bezier(0.25, 0.1, 0.25, 1)
const inertiaEase = bezier(0, 0, 0.3, 1)

/** Frame timings our renderer keeps for itself, for the badge (see rendererChoice): how long each draw took on the main thread. */
export interface RendererStats {
  frames: number
  drawMs: number
  lastSymbols: number
  lastCircles: number
  namesWritten: number
}

export class GlobeRenderer implements RendererMap, StyleHost {
  private readonly container: HTMLElement
  private readonly canvasContainer: HTMLDivElement
  private readonly canvas: HTMLCanvasElement
  private readonly gl: WebGL2RenderingContext
  private painter: Painter
  /** The GPU context is lost: nothing is drawn until it's restored. */
  private contextLost = false
  /** The pixel ratio the canvas is sized for. */
  private ratio = devicePixelRatioNow()
  private unwatchPixelRatio = () => {}
  private readonly style: RendererStyle
  private readonly gestures: Gestures
  private readonly listeners = new Map<string, Set<Listener>>()
  private readonly sourceHandles = new Map<string, GeoJSONSource>()
  private readonly resizeObserver: ResizeObserver
  private lng: number
  private lat: number
  private zoom: number
  private minZoom: number
  private maxZoom: number
  private width = 0
  private height = 0
  private view: GlobeView
  private projection: ProjectionSpecification = { type: 'globe' }

  private frameId = 0
  private repaintAsked = false
  private cameraChanged = false
  private moveData: Record<string, unknown> = {}
  private moving = false
  private endMove = false
  private animation: Animation | null = null
  private idleFired = false
  private styleLoaded = false
  private loadFired = false
  private removed = false
  private inFrame = false
  private readonly markerWrites = new Set<() => void>()
  readonly stats: RendererStats = { frames: 0, drawMs: 0, lastSymbols: 0, lastCircles: 0, namesWritten: 0 }

  /** The handlers' switches the app sets, as MapLibre's. */
  readonly keyboard = { enabled: true, enable: () => void (this.keyboard.enabled = true), disable: () => void (this.keyboard.enabled = false), disableRotation: () => {} }
  readonly scrollZoom = { wheelZoomRate: 1 / 450, zoomRate: 1 / 100, setWheelZoomRate: (rate: number) => void (this.scrollZoom.wheelZoomRate = rate), setZoomRate: (rate: number) => void (this.scrollZoom.zoomRate = rate) }
  readonly touchZoomRotate = { disableRotation: () => {}, setZoomRate: (_rate: number) => {} }

  constructor({ container, center, zoom, minZoom = 0, maxZoom = 22 }: GlobeRendererOptions) {
    this.container = container
    this.lng = center[0]
    this.lat = clampLat(center[1])
    this.minZoom = minZoom
    this.maxZoom = maxZoom
    this.zoom = zoom
    container.classList.add('maplibregl-map')
    this.canvasContainer = document.createElement('div')
    this.canvasContainer.className = 'maplibregl-canvas-container maplibregl-interactive'
    this.canvasContainer.style.touchAction = 'none'
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'maplibregl-canvas'
    this.canvas.tabIndex = 0
    this.canvas.setAttribute('role', 'region')
    this.canvas.setAttribute('aria-label', 'Map')
    this.canvasContainer.append(this.canvas)
    container.append(this.canvasContainer)
    const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, stencil: true, depth: false })
    if (!gl) throw new Error('Globe renderer: no WebGL2')
    this.gl = gl
    this.painter = new Painter(gl)
    this.canvas.addEventListener('webglcontextlost', this.contextWasLost)
    this.canvas.addEventListener('webglcontextrestored', this.contextWasRestored)
    this.style = new RendererStyle(this)
    this.style.attach(this.painter)
    this.measure()
    this.view = this.makeView()
    this.gestures = new Gestures(this, this.canvasContainer)
    // Drawn again at once, in the frame the page is laid out in: a canvas resized is cleared, and
    // would show blank until the next frame.
    this.resizeObserver = new ResizeObserver(() => {
      if (this.fitToContainer()) this.redraw()
    })
    this.resizeObserver.observe(container)
    this.watchPixelRatio()
  }

  /** The GPU dropped the context (a driver reset, too many contexts, a phone backgrounding the page): wait for it back. */
  private readonly contextWasLost = (event: Event): void => {
    // Without this, the browser never gives it back.
    event.preventDefault()
    this.contextLost = true
    this.style.detach()
  }

  /** The context is back, empty: put the globe, names and all, back on the GPU, and draw it again. */
  private readonly contextWasRestored = (): void => {
    this.contextLost = false
    this.painter = new Painter(this.gl)
    this.style.attach(this.painter)
    this.triggerRepaint()
  }

  /** Hears of the pixel ratio changing, as `resolution` stops matching the one it has now. */
  private watchPixelRatio(): void {
    const query = matchMedia(`(resolution: ${devicePixelRatioNow()}dppx)`)
    const changed = () => {
      this.unwatchPixelRatio()
      if (this.removed) return
      if (this.fitToContainer()) this.redraw()
      this.watchPixelRatio()
    }
    query.addEventListener('change', changed)
    this.unwatchPixelRatio = () => query.removeEventListener('change', changed)
  }

  // Events.

  on<T extends keyof MapEventType>(type: T, listener: (event: MapEventType[T]) => void): this {
    let set = this.listeners.get(type)
    if (!set) this.listeners.set(type, (set = new Set()))
    set.add(listener as Listener)
    return this
  }

  off<T extends keyof MapEventType>(type: T, listener: (event: MapEventType[T]) => void): this {
    this.listeners.get(type)?.delete(listener as Listener)
    return this
  }

  once<T extends keyof MapEventType>(type: T, listener: (event: MapEventType[T]) => void): this
  once<T extends keyof MapEventType>(type: T): Promise<MapEventType[T]>
  once<T extends keyof MapEventType>(type: T, listener?: (event: MapEventType[T]) => void): this | Promise<MapEventType[T]> {
    if (!listener) return new Promise((resolve) => this.once(type, resolve))
    const wrapped = (event: MapEventType[T]) => {
      this.off(type, wrapped)
      listener(event)
    }
    return this.on(type, wrapped)
  }

  fire(type: string | { type: string }, data: Record<string, unknown> = {}): this {
    const name = typeof type === 'string' ? type : type.type
    const event = { ...(typeof type === 'string' ? {} : type), ...data, type: name, target: this }
    for (const listener of [...(this.listeners.get(name) ?? [])]) listener(event)
    return this
  }

  // The page.

  getContainer(): HTMLElement {
    return this.container
  }

  getCanvasContainer(): HTMLElement {
    return this.canvasContainer
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas
  }

  /** The pixel ratio the canvas is drawn at: the device's, as of the last resize. */
  getPixelRatio(): number {
    return this.ratio
  }

  pixelRatio(): number {
    return this.getPixelRatio()
  }

  repaint(): void {
    this.triggerRepaint()
  }

  resize(): this {
    this.fitToContainer()
    return this
  }

  /**
   * Sizes the canvas to the container at the pixel ratio now, if either changed, as a move as
   * MapLibre's does (or within the move going on): whether it changed.
   */
  private fitToContainer(): boolean {
    const before = { width: this.width, height: this.height, ratio: this.ratio }
    this.measure()
    if (before.width === this.width && before.height === this.height && before.ratio === this.ratio) return false
    if (before.ratio !== this.ratio) this.style.setPixelRatio(this.ratio)
    this.setView()
    const moving = this.isMoving()
    if (!moving) this.fire('movestart').fire('move')
    this.fire('resize')
    if (!moving) this.fire('moveend')
    this.triggerRepaint()
    return true
  }

  /** Draws the next frame now, not waiting for the browser's next. */
  private redraw(): void {
    if (this.removed) return
    if (this.frameId) cancelAnimationFrame(this.frameId)
    this.frameId = 0
    this.frame(performance.now())
  }

  private measure(): void {
    this.width = this.container.clientWidth
    this.height = this.container.clientHeight
    const ratio = (this.ratio = devicePixelRatioNow())
    this.canvas.width = Math.max(1, Math.round(this.width * ratio))
    this.canvas.height = Math.max(1, Math.round(this.height * ratio))
    this.canvas.style.width = `${this.width}px`
    this.canvas.style.height = `${this.height}px`
  }

  remove(): void {
    if (this.removed) return
    this.removed = true
    cancelAnimationFrame(this.frameId)
    this.resizeObserver.disconnect()
    this.unwatchPixelRatio()
    this.canvas.removeEventListener('webglcontextlost', this.contextWasLost)
    this.canvas.removeEventListener('webglcontextrestored', this.contextWasRestored)
    this.gestures.destroy()
    this.fire('remove')
    this.style.destroy()
    this.canvasContainer.remove()
    this.container.classList.remove('maplibregl-map')
  }

  // The style.

  setStyle(spec: StyleSpecification): this {
    for (const [id, source] of Object.entries(spec.sources)) this.style.addSource(id, source)
    for (const layer of spec.layers) this.style.addLayer(layer)
    // As MapLibre, the style loads after setStyle returns, so listeners added just after hear of it.
    setTimeout(() => {
      if (this.removed) return
      this.styleLoaded = true
      this.fire('style.load')
      this.triggerRepaint()
    }, 0)
    return this
  }

  getStyle(): StyleSpecification {
    return { version: 8, sources: {}, layers: this.style.specs() }
  }

  isStyleLoaded(): boolean {
    return this.styleLoaded
  }

  setProjection(projection: ProjectionSpecification): this {
    this.projection = projection
    return this
  }

  getProjection(): ProjectionSpecification {
    return this.projection
  }

  addSource(id: string, spec: GeoJSONSourceSpecification): this {
    this.style.addSource(id, spec)
    return this
  }

  getSource(id: string): GeoJSONSource | undefined {
    if (!this.style.sources.has(id)) return undefined
    let handle = this.sourceHandles.get(id)
    if (!handle) {
      handle = { type: 'geojson', setData: (data) => (this.style.setData(id, data), handle), getData: () => this.style.getData(id) }
      this.sourceHandles.set(id, handle)
    }
    return handle
  }

  isSourceLoaded(id: string): boolean {
    return this.style.isSourceLoaded(id)
  }

  addLayer(layer: LayerSpecification | CustomLayerInterface, before?: string): this {
    this.style.addLayer(layer, before)
    return this
  }

  getLayer(id: string): unknown {
    return this.style.getLayer(id)?.spec
  }

  setFilter(id: string, filter: unknown): this {
    this.style.setFilter(id, filter)
    return this
  }

  addImage(id: string, image: StyleImageInterface, options: { pixelRatio?: number; sdf?: boolean } = {}): this {
    const stored: StyleImage = {
      width: image.width,
      height: image.height,
      data: image.data,
      pixelRatio: options.pixelRatio ?? 1,
      sdf: options.sdf ?? false,
    }
    // An animated image's render() writes its next frame into its own data.
    if (image.render) stored.render = () => {
      const changed = image.render!()
      stored.data = image.data
      return changed
    }
    this.style.addImage(id, stored)
    return this
  }

  hasImage(id: string): boolean {
    return this.style.images.has(id)
  }

  getImage(id: string): StyleImage | undefined {
    return this.style.images.get(id)
  }

  setMissingStyleImageResolver(resolve: (id: string) => void): this {
    this.style.missingImage = resolve
    return this
  }

  setFeatureState({ source, id }: { source: string; id?: string | number }, state: Record<string, unknown>): void {
    if (id !== undefined) this.style.setFeatureState(source, id, state)
  }

  getFeatureState({ source, id }: { source: string; id?: string | number }): Record<string, unknown> {
    return id === undefined ? {} : this.style.getFeatureState(source, id)
  }

  querySourceFeatures(source: string): GeoJSONFeature[] {
    return this.style.querySourceFeatures(source)
  }

  queryRenderedFeatures(box: [PointLike, PointLike], options: { layers: string[] }): MapGeoJSONFeature[]
  queryRenderedFeatures(options: { layers: string[] }): MapGeoJSONFeature[]
  queryRenderedFeatures(...args: [[PointLike, PointLike], { layers: string[] }] | [{ layers: string[] }]): MapGeoJSONFeature[] {
    const [box, { layers }] = args.length === 2 ? args : [[[0, 0], [this.width, this.height]] satisfies [PointLike, PointLike], args[0]]
    const [a, b] = box.map((p) => Point.convert(p))
    return this.style.queryRendered(this.view, this.zoom, { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) }, layers)
  }

  // The camera.

  getCenter(): LngLat {
    return new LngLat(this.lng, this.lat)
  }

  getZoom(): number {
    return this.zoom
  }

  getBearing(): number {
    return 0
  }

  getMinZoom(): number {
    return this.minZoom
  }

  getMaxZoom(): number {
    return this.maxZoom
  }

  setMinZoom(zoom: number): this {
    this.minZoom = zoom
    this.setCamera(this.lng, this.lat, this.zoom)
    return this
  }

  setMaxZoom(zoom: number): this {
    this.maxZoom = zoom
    this.setCamera(this.lng, this.lat, this.zoom)
    return this
  }

  getVerticalFieldOfView(): number {
    return fieldOfView
  }

  project(lngLat: LngLatLike): Point {
    const { lng, lat } = LngLat.convert(lngLat)
    const { x, y } = this.view.project(lng, lat)
    return new Point(x, y)
  }

  unproject(point: PointLike): LngLat {
    const { x, y } = Point.convert(point)
    const [lng, lat] = this.view.unproject(x, y).lngLat
    return new LngLat(lng, lat)
  }

  /** Where a place is on screen now, and whether the globe hides it (see GlobeRendererMarker). */
  placeOnScreen(lng: number, lat: number): { x: number; y: number; behind: boolean } {
    const v = toVec(lng, lat)
    const { x, y } = this.view.projectVec(v)
    return { x, y, behind: !this.view.faces(v) }
  }

  isMoving(): boolean {
    return this.moving || this.animation !== null || this.gestures.active()
  }

  isZooming(): boolean {
    return (this.animation?.zooming ?? false) || this.gestures.zooming()
  }

  /** The zoom limits at this latitude: the furthest out is measured at the equator (see zoomLevels.furthestOutZoom). */
  private clampZoom(zoom: number, lat: number): number {
    const lowest = this.minZoom + Math.log2(Math.cos((lat * Math.PI) / 180))
    return Math.max(lowest, Math.min(this.maxZoom, zoom))
  }

  private makeView(): GlobeView {
    return new GlobeView(this.lng, this.lat, this.zoom, this.width, this.height)
  }

  private setView(): void {
    this.view = this.makeView()
  }

  /** Moves the camera now, to be heard of as a move in the next frame. */
  private setCamera(lng: number, lat: number, zoom: number): void {
    const nextLat = clampLat(lat)
    const nextLng = wrapLng(lng)
    const nextZoom = this.clampZoom(zoom, nextLat)
    if (nextLng === this.lng && nextLat === this.lat && nextZoom === this.zoom) return
    this.lng = nextLng
    this.lat = nextLat
    this.zoom = nextZoom
    this.setView()
    this.cameraChanged = true
    this.triggerRepaint()
  }

  /** Turns the globe as a drag by dx, dy pixels does, keeping its size on screen (see zoomLevels.zoomAtEquator). */
  panPixels(dx: number, dy: number, data: Record<string, unknown> = {}): void {
    const r = this.view.radius
    const lat = clampLat(this.lat + ((dy / r) * 180) / Math.PI)
    const lng = this.lng - ((dx / (r * Math.max(0.05, Math.cos((this.lat * Math.PI) / 180)))) * 180) / Math.PI
    const zoom = this.zoom + Math.log2(Math.cos((lat * Math.PI) / 180) / Math.cos((this.lat * Math.PI) / 180))
    this.moveData = data
    this.setCamera(lng, lat, zoom)
  }

  /** Zooms to `zoom`, keeping the place at `point` on screen where it is (unless it's sky). */
  zoomAt(zoom: number, point: { x: number; y: number }, data: Record<string, unknown> = {}): void {
    const { lngLat, hit } = this.view.unproject(point.x, point.y)
    this.moveData = data
    this.setCamera(this.lng, this.lat, zoom)
    if (hit) this.hold(lngLat, point)
  }

  /** Turns the globe until `lngLat` is at `point` on screen, keeping the zoom measured at the equator. */
  private hold(lngLat: [number, number], point: { x: number; y: number }): void {
    for (let i = 0; i < 6; i++) {
      const at = this.view.project(lngLat[0], lngLat[1])
      const dx = point.x - at.x
      const dy = point.y - at.y
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return
      this.panPixels(dx, dy, this.moveData)
    }
  }

  /** The center that puts `lngLat` at `point` on screen at this zoom, the zoom measured at the equator held as it turns. */
  private centerPlacing(lngLat: [number, number], point: { x: number; y: number }, zoom: number): { lng: number; lat: number; zoom: number } {
    const saved = { lng: this.lng, lat: this.lat, zoom: this.zoom, view: this.view, changed: this.cameraChanged }
    this.lng = lngLat[0]
    this.lat = clampLat(lngLat[1])
    this.zoom = this.clampZoom(zoom, this.lat)
    this.view = this.makeView()
    this.hold(lngLat, point)
    const result = { lng: this.lng, lat: this.lat, zoom: this.zoom }
    Object.assign(this, { lng: saved.lng, lat: saved.lat, zoom: saved.zoom, view: saved.view, cameraChanged: saved.changed })
    return result
  }

  jumpTo({ center, zoom }: CameraOptions, data: Record<string, unknown> = {}): this {
    this.stop()
    const c = center ? LngLat.convert(center) : this.getCenter()
    const fire = !this.moving
    this.moveData = data
    this.setCamera(c.lng, c.lat, zoom ?? this.zoom)
    if (this.cameraChanged && fire) {
      this.cameraChanged = false
      this.fire('movestart', data).fire('move', data).fire('moveend', data)
    }
    return this
  }

  easeTo(target: EaseToOptions, data: Record<string, unknown> = {}): this {
    this.stop()
    const from = { lng: this.lng, lat: this.lat, zoom: this.zoom }
    const end = this.endOf(target)
    const around = target.around ? LngLat.convert(target.around) : null
    const aroundPoint = around ? this.view.project(around.lng, around.lat) : null
    const easing = target.easing ?? ease
    const dLng = shortest(end.lng - from.lng)
    let done = 0
    this.animate(target.animate === false ? 0 : (target.duration ?? 500), end.zoom !== from.zoom, data, (t) => {
      const k = easing(t)
      if (around && aroundPoint) {
        // A step at a time, as holding the place still turns the globe, which changes the zoom with the latitude.
        this.setCamera(this.lng, this.lat, this.zoom + (end.zoom - from.zoom) * (k - done))
        this.hold([around.lng, around.lat], aroundPoint)
      } else this.setCamera(from.lng + dLng * k, from.lat + (end.lat - from.lat) * k, from.zoom + (end.zoom - from.zoom) * k)
      done = k
    })
    return this
  }

  flyTo(target: EaseToOptions, data: Record<string, unknown> = {}): this {
    this.stop()
    const from = { lng: this.lng, lat: this.lat, zoom: this.zoom }
    const end = this.endOf(target)
    const a = toVec(from.lng, from.lat)
    const b = toVec(end.lng, end.lat)
    const angle = degreesBetween([from.lng, from.lat], [end.lng, end.lat])
    // Out and back in, by as much as the distance is wide on screen (MapLibre's flight, roughly).
    const across = ((angle * Math.PI) / 180) * this.view.radius
    const dip = Math.max(0, Math.log2(across / Math.max(this.width, this.height)) + 0.5)
    const duration = target.animate === false ? 0 : (target.duration ?? Math.min(2500, 700 + angle * 12))
    this.animate(duration, true, data, (t) => {
      const k = ease(t)
      const [lng, lat] = toLngLat(slerp(a, b, k))
      const zoom = from.zoom + (end.zoom - from.zoom) * k - dip * 4 * k * (1 - k)
      this.setCamera(lng, lat, zoom)
    })
    return this
  }

  panBy(offset: PointLike, options: EaseToOptions = {}, data: Record<string, unknown> = {}): this {
    const { x, y } = Point.convert(offset)
    const [lng, lat] = this.view.unproject(this.width / 2 + x, this.height / 2 + y).lngLat
    const zoom = this.zoom + Math.log2(Math.cos((lat * Math.PI) / 180) / Math.cos((this.lat * Math.PI) / 180))
    return this.easeTo({ ...options, center: [lng, lat], zoom }, data)
  }

  zoomTo(zoom: number, options: EaseToOptions = {}, data: Record<string, unknown> = {}): this {
    return this.easeTo({ ...options, zoom }, data)
  }

  /** Where an ease or flight ends: the center put at the offset from the middle, if one's given. */
  private endOf({ center, zoom, offset }: EaseToOptions): { lng: number; lat: number; zoom: number } {
    const c = center ? LngLat.convert(center) : this.getCenter()
    const z = zoom ?? this.zoom + Math.log2(Math.cos((clampLat(c.lat) * Math.PI) / 180) / Math.cos((this.lat * Math.PI) / 180))
    if (!offset) return { lng: c.lng, lat: clampLat(c.lat), zoom: this.clampZoom(z, clampLat(c.lat)) }
    const { x, y } = Point.convert(offset)
    return this.centerPlacing([c.lng, c.lat], { x: this.width / 2 + x, y: this.height / 2 + y }, z)
  }

  /** The center and zoom that fit these bounds in the view, inside the padding, no closer than maxZoom. */
  cameraForBounds([southWest, northEast]: [LngLatLike, LngLatLike], { padding, maxZoom = this.maxZoom }: { padding?: PaddingOptions; maxZoom?: number; bearing?: number } = {}): CenterZoomBearing {
    const pad = padding ?? { top: 0, bottom: 0, left: 0, right: 0 }
    const bounds = new LngLatBounds(southWest, northEast)
    const sw = bounds.getSouthWest()
    const ne = bounds.getNorthEast()
    const center = bounds.getCenter()
    const corners = [sw, ne, new LngLat(sw.lng, ne.lat), new LngLat(ne.lng, sw.lat)]
    const fits = (zoom: number) => {
      const view = new GlobeView(center.lng, center.lat, zoom, this.width, this.height)
      return corners.every(({ lng, lat }) => {
        const v = toVec(lng, lat)
        if (!view.faces(v)) return false
        const { x, y } = view.projectVec(v)
        return x >= pad.left && x <= this.width - pad.right && y >= pad.top && y <= this.height - pad.bottom
      })
    }
    let low = this.clampZoom(-5, center.lat)
    let high = Math.min(maxZoom, this.maxZoom)
    if (fits(high)) low = high
    for (let i = 0; i < 30 && high - low > 0.001; i++) {
      const mid = (low + high) / 2
      if (fits(mid)) low = mid
      else high = mid
    }
    return { center, zoom: low, bearing: 0 }
  }

  stop(): this {
    if (this.animation) {
      const data = this.animation.data
      this.animation = null
      if (this.moving) {
        this.moving = false
        this.cameraChanged = false
        this.fire('moveend', data)
        this.triggerRepaint()
      }
    }
    return this
  }

  private animate(duration: number, zooming: boolean, data: Record<string, unknown>, step: (t: number) => void): void {
    if (duration <= 0) {
      this.moveData = data
      step(1)
      if (this.cameraChanged) {
        this.cameraChanged = false
        this.fire('movestart', data).fire('move', data).fire('moveend', data)
      }
      return
    }
    this.moveData = data
    this.animation = { start: performance.now(), duration, zooming, data, step }
    this.triggerRepaint()
  }

  /** A gesture's coast after the pointer lets go (MapLibre's inertia): from this velocity, in pixels a second. */
  coast(vx: number, vy: number, data: Record<string, unknown>): void {
    const speed = Math.min(1400, Math.hypot(vx, vy))
    if (speed < 30) {
      this.finishGesture(data)
      return
    }
    const scale = speed / Math.hypot(vx, vy)
    const linearity = 0.3
    const duration = speed / (2500 * linearity)
    const dx = vx * scale * duration * linearity * 0.5
    const dy = vy * scale * duration * linearity * 0.5
    let done = 0
    this.animation = {
      start: performance.now(),
      duration: duration * 1000,
      zooming: false,
      data,
      step: (t) => {
        const k = inertiaEase(t)
        this.panPixels(dx * (k - done), dy * (k - done), data)
        done = k
      },
    }
    this.triggerRepaint()
  }

  /** A gesture changed the camera (see Gestures): heard of as a move in the next frame. */
  gestureMoved(data: Record<string, unknown>): void {
    this.moveData = data
  }

  /** A gesture let go with no coast: the move ends in the next frame. */
  finishGesture(data: Record<string, unknown>): void {
    this.moveData = data
    this.endMove = true
    this.triggerRepaint()
  }

  // Frames.

  triggerRepaint(): void {
    this.repaintAsked = true
    if (!this.frameId && !this.removed) this.frameId = requestAnimationFrame(this.frame)
  }

  /**
   * Pins a page element's new place (see GlobeRendererMarker): written at the end of the frame, after every
   * listener has read the page, so no read mid-frame forces the browser to restyle the score cards;
   * at once outside a frame.
   */
  writeMarker(write: () => void): void {
    if (this.inFrame) this.markerWrites.add(write)
    else write()
  }

  private readonly frame = (now: number): void => {
    this.inFrame = true
    try {
      this.drawFrame(now)
    } finally {
      this.inFrame = false
      for (const write of this.markerWrites) write()
      this.markerWrites.clear()
    }
  }

  private drawFrame(now: number): void {
    this.frameId = 0
    if (this.removed) return
    // Not every change is heard of through matchMedia (see watchPixelRatio): a frame checks too.
    if (devicePixelRatioNow() !== this.ratio) this.fitToContainer()
    let ended: Record<string, unknown> | null = null
    const animation = this.animation
    if (animation) {
      const t = Math.min(1, (now - animation.start) / animation.duration)
      animation.step(t)
      if (t >= 1) {
        this.animation = null
        ended = animation.data
      }
    }
    if (this.cameraChanged) {
      this.cameraChanged = false
      if (!this.moving) {
        this.moving = true
        this.fire('movestart', this.moveData)
      }
      this.fire('move', this.moveData)
    }
    this.repaintAsked = false
    if (this.width > 0 && this.height > 0 && !this.contextLost) {
      const started = performance.now()
      this.painter.begin(this.view, this.ratio)
      this.style.draw(this.view, this.zoom, this.isZooming() ? 'zooming' : this.isMoving() ? 'panning' : 'still')
      this.stats.frames++
      this.stats.drawMs += performance.now() - started
      this.stats.lastSymbols = this.style.counts.symbols
      this.stats.lastCircles = this.style.counts.circles
      this.stats.namesWritten += this.style.counts.namesWritten
    }
    this.idleFired = false
    this.fire('render')
    if (this.styleLoaded && !this.loadFired) {
      this.loadFired = true
      this.fire('load')
    }
    if ((ended || this.endMove) && this.moving && !this.animation && !this.gestures.active()) {
      this.moving = false
      this.endMove = false
      this.fire('moveend', ended ?? this.moveData)
      // A frame at rest, to write the names drawn from near sizes while it moved at their own.
      this.repaintAsked = true
    } else this.endMove = false
    if (this.animation || this.repaintAsked || this.cameraChanged) {
      if (!this.frameId) this.frameId = requestAnimationFrame(this.frame)
      return
    }
    if (!this.moving && !this.gestures.active() && this.styleLoaded && this.style.allLoaded() && !this.idleFired) {
      this.idleFired = true
      this.fire('idle')
      // A listener may have asked for another frame; idle comes again after it.
    }
  }

  /** The point a mouse or touch event is at, from the canvas's top left. */
  pointOf(event: { clientX: number; clientY: number }): Point {
    const rect = this.canvas.getBoundingClientRect()
    return new Point(event.clientX - rect.left, event.clientY - rect.top)
  }

  /** Fires a map mouse event (click, dblclick, contextmenu, mousemove) for this page event. */
  fireMouse(type: string, event: MouseEvent): void {
    const point = this.pointOf(event)
    this.fire(type, { originalEvent: event, point, lngLat: this.unproject(point) })
  }

  viewSize(): { width: number; height: number } {
    return { width: this.width, height: this.height }
  }

  /** How long each fill and line layer's buffers took to make, in milliseconds (see RendererStyle.meshMs). */
  meshTimes(): Record<string, number> {
    return this.style.meshMs
  }

  currentView(): GlobeView {
    return this.view
  }
}

function devicePixelRatioNow(): number {
  return window.devicePixelRatio || 1
}

/** The shorter way round from one longitude to another. */
function shortest(d: number): number {
  return ((((d + 180) % 360) + 360) % 360) - 180
}

function slerp(a: number[], b: number[], t: number): [number, number, number] {
  const d = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
  const omega = Math.acos(d)
  if (omega < 1e-6) return [a[0], a[1], a[2]]
  const s = Math.sin(omega)
  const ka = Math.sin((1 - t) * omega) / s
  const kb = Math.sin(t * omega) / s
  return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb]
}

/** A cubic bezier easing, as CSS's (and MapLibre's). */
function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
  return (x) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let low = 0
    let high = 1
    let t = x
    for (let i = 0; i < 20; i++) {
      const v = at(x1, x2, t)
      if (Math.abs(v - x) < 1e-5) break
      if (v < x) low = t
      else high = t
      t = (low + high) / 2
    }
    return at(y1, y2, t)
  }
}
