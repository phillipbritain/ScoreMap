// The globe's style as the renderer keeps it: GeoJSON sources, and the layers drawn from them in
// order (background, fill, line, circle, symbol and custom), each made from the same style
// specification MapLibre takes (globeStyle, gameLayers, placeNameLayers), with the expressions they
// use (see expressions.ts). Fills and lines are drawn from the mesh files built ahead of time for the
// GeoJSON files a source names (see meshes.ts), uploaded once when they arrive; circles and symbols are placed and written each frame, symbols giving way to those placed
// before them as MapLibre's do.

import type { Feature, FeatureCollection, Geometry } from 'geojson'
import { globeFonts } from '../../theme/globeFonts'
import { evaluate, isFeatureDependent, rgba, type ExpressionContext } from './expressions'
import { CollisionIndex, TextSprites, Atlas, type TextLook } from './labels'
import type { CameraMotion } from './spriteCache'
import { decodeMeshes, layerFill, layerLine, type Meshes } from './meshes'
import { toVec, type GlobeView, type Vec3 } from './projection'
import type { CustomLayerInterface, GeoJSONFeature, GeoJSONSourceSpecification, LayerSpecification, MapGeoJSONFeature } from './styleSpec'
import { Painter, QuadBatch, circleQuad, circleStride, premultiplied, spriteQuad, spriteStride, type GpuFill, type GpuLine } from './painter'

export interface StyleFeature {
  id?: string | number
  geometry: Geometry
  properties: Record<string, unknown>
  /** A point's place on the unit sphere. */
  vec?: Vec3
}

interface Source {
  id: string
  features: StyleFeature[]
  /** Bumped with each new data, so layers know to make their buffers again. */
  version: number
  loaded: boolean
  /** The data last given, for a fetch that comes back after newer data was given. */
  pending: number
  /** Those waiting for its data to arrive (see getData). */
  arrivals: (() => void)[]
  /** The property that is each feature's id, if not the feature's own (see GeoJSONSourceSpecification.promoteId). */
  promoteId?: string
  /** Its fills and lines, when its data is a GeoJSON file with a mesh file built for it (see RendererStyle.meshFiles); it then has no features. */
  meshes?: Meshes
}

interface Layer {
  id: string
  spec: LayerSpecification | CustomLayerInterface
  custom?: CustomLayerInterface
  gpu?: GpuFill | GpuLine
  builtFor?: number
  /** Symbols placed this frame, drawn in this layer's turn. */
  icons?: QuadBatch
  texts?: QuadBatch
  /** The text sprites and icon images this frame's symbols drew from. */
  iconAtlas?: boolean
  /** The symbols placed in the last frame, each with its box on screen from its place, for queries. */
  placed?: PlacedSymbol[]
}

interface PlacedSymbol {
  feature: StyleFeature
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface StyleImage {
  width: number
  height: number
  data: Uint8Array | Uint8ClampedArray
  pixelRatio: number
  sdf: boolean
  render?: () => boolean
  at?: { x: number; y: number } | null
}

export interface StyleHost {
  repaint(): void
  fire(type: string, data?: Record<string, unknown>): void
  pixelRatio(): number
}

const emptyState: Record<string, unknown> = {}

/** What a frame of drawing counts, for the badge's measurements (see rendererChoice). */
export interface FrameCounts {
  symbols: number
  circles: number
  namesWritten: number
}

export class RendererStyle {
  readonly sources = new Map<string, Source>()
  layers: Layer[] = []
  readonly images = new Map<string, StyleImage>()
  private readonly state = new Map<string, Map<string | number, Record<string, unknown>>>()
  private readonly host: StyleHost
  private painter: Painter | null = null
  private texts: TextSprites | null = null
  private icons: Atlas | null = null
  private readonly collisions = new CollisionIndex()
  private readonly circles = new QuadBatch(circleStride)
  missingImage: ((id: string) => void) | null = null
  counts: FrameCounts = { symbols: 0, circles: 0, namesWritten: 0 }
  /**
   * How long each fill and line layer's buffers took to make, and each mesh file to read (keyed
   * `<source> file`), in milliseconds, on the main thread.
   */
  readonly meshMs: Record<string, number> = {}
  /** The mesh file built for each GeoJSON file, by the GeoJSON file's URL: fills and lines are drawn only from these. */
  private readonly meshFiles: Readonly<Record<string, string>>
  /** Each mesh file as read, by its URL, so a style set again doesn't read it again. */
  private readonly readMeshes = new Map<string, Promise<Meshes>>()

  constructor(host: StyleHost, meshFiles: Readonly<Record<string, string>> = {}) {
    this.host = host
    this.meshFiles = meshFiles
  }

  /** Puts the style on the GPU: names and icons are written, and land and lines made, as they're drawn. */
  attach(painter: Painter): void {
    this.painter = painter
    this.texts = new TextSprites(painter.gl, this.host.pixelRatio())
    this.icons = new Atlas(painter.gl, 1024)
    for (const layer of this.layers) if (layer.custom) layer.custom.onAdd?.(this.host as never, painter.gl)
  }

  /**
   * Lets go of all it had on the GPU, which lost its context: none of it can be used or deleted now.
   * Attached again once the context is back, everything is made afresh, custom layers too.
   */
  detach(): void {
    this.painter = null
    this.texts = null
    this.icons = null
    for (const layer of this.layers) {
      layer.gpu = undefined
      layer.builtFor = undefined
      layer.icons?.clear()
      layer.texts?.clear()
    }
    for (const image of this.images.values()) image.at = undefined
  }

  /** Writes names afresh at this pixel ratio, as a screen's or the browser's zoom changed it. */
  setPixelRatio(ratio: number): void {
    if (!this.painter) return
    this.texts?.destroy()
    this.texts = new TextSprites(this.painter.gl, ratio)
    this.host.repaint()
  }

  // Sources.

  addSource(id: string, spec: GeoJSONSourceSpecification): void {
    const source: Source = { id, features: [], version: 0, loaded: false, pending: 0, arrivals: [], promoteId: spec.promoteId }
    this.sources.set(id, source)
    this.setData(id, spec.data ?? { type: 'FeatureCollection', features: [] })
  }

  setData(id: string, data: unknown): void {
    const source = this.sources.get(id)
    if (!source) return
    const ticket = ++source.pending
    const meshFile = typeof data === 'string' ? this.meshFiles[data] : undefined
    if (meshFile) {
      source.loaded = false
      this.meshesFrom(meshFile, source.id).then(
        (meshes) => {
          if (ticket === source.pending && this.sources.get(id) === source) this.loaded(source, [], meshes)
        },
        (error: unknown) => this.host.fire('error', { error, sourceId: id }),
      )
      return
    }
    if (typeof data === 'string') {
      source.loaded = false
      void fetch(data)
        .then((response) => response.json())
        .then((json: unknown) => {
          if (ticket === source.pending && this.sources.get(id) === source) this.load(source, json)
        })
      return
    }
    this.load(source, data)
  }

  /** A mesh file, fetched and read once. */
  private meshesFrom(url: string, sourceId: string): Promise<Meshes> {
    let meshes = this.readMeshes.get(url)
    if (!meshes) {
      meshes = fetch(url)
        .then((response) => {
          if (!response.ok) throw new Error(`Globe renderer: fetching ${url} failed: ${response.status}`)
          return response.arrayBuffer()
        })
        .then((file) => {
          const started = performance.now()
          const read = decodeMeshes(file)
          this.meshMs[`${sourceId} file`] = Math.round(performance.now() - started)
          return read
        })
      // A failed fetch is tried again when the source's data is set again.
      meshes.catch(() => this.readMeshes.delete(url))
      this.readMeshes.set(url, meshes)
    }
    return meshes
  }

  private load(source: Source, data: unknown): void {
    const collection = data as FeatureCollection | Feature
    const features = collection.type === 'FeatureCollection' ? collection.features : [collection as Feature]
    this.loaded(
      source,
      features.map((feature) => {
        const g = feature.geometry
        return {
          id: source.promoteId === undefined ? feature.id : (feature.properties?.[source.promoteId] as string | number | undefined),
          geometry: g,
          properties: (feature.properties ?? {}) as Record<string, unknown>,
          vec: g.type === 'Point' ? toVec(g.coordinates[0], g.coordinates[1]) : undefined,
        }
      }),
    )
  }

  private loaded(source: Source, features: StyleFeature[], meshes?: Meshes): void {
    source.features = features
    source.meshes = meshes
    source.version++
    source.loaded = true
    for (const arrived of source.arrivals.splice(0)) arrived()
    this.host.fire('sourcedata', { sourceId: source.id, isSourceLoaded: true, dataType: 'source', tile: {} })
    this.host.repaint()
  }

  /** A source's features as GeoJSON, once its data has arrived. */
  async getData(id: string): Promise<FeatureCollection> {
    const source = this.sources.get(id)
    if (!source) throw new Error(`Globe renderer: no source '${id}'`)
    if (!source.loaded) await new Promise<void>((resolve) => source.arrivals.push(resolve))
    return { type: 'FeatureCollection', features: source.features.map((feature) => asGeoJson(feature) as Feature) }
  }

  isSourceLoaded(id: string): boolean {
    return this.sources.get(id)?.loaded ?? false
  }

  allLoaded(): boolean {
    return [...this.sources.values()].every((source) => source.loaded)
  }

  querySourceFeatures(id: string): GeoJSONFeature[] {
    return (this.sources.get(id)?.features ?? []).map(asGeoJson)
  }

  // Feature state.

  setFeatureState(source: string, id: string | number, change: Record<string, unknown>): void {
    let states = this.state.get(source)
    if (!states) this.state.set(source, (states = new Map()))
    states.set(id, { ...states.get(id), ...change })
    this.host.repaint()
  }

  getFeatureState(source: string, id: string | number): Record<string, unknown> {
    return this.state.get(source)?.get(id) ?? {}
  }

  private stateOf(source: string, id: string | number | undefined): Record<string, unknown> {
    if (id === undefined) return emptyState
    return this.state.get(source)?.get(id) ?? emptyState
  }

  // Layers.

  addLayer(spec: LayerSpecification | CustomLayerInterface, before?: string): void {
    const layer: Layer = { id: spec.id, spec }
    if (spec.type === 'custom') {
      layer.custom = spec as CustomLayerInterface
      if (this.painter) layer.custom.onAdd?.(this.host as never, this.painter.gl)
    }
    const at = before === undefined ? -1 : this.layers.findIndex((l) => l.id === before)
    if (at < 0) this.layers.push(layer)
    else this.layers.splice(at, 0, layer)
    this.host.repaint()
  }

  getLayer(id: string): Layer | undefined {
    return this.layers.find((l) => l.id === id)
  }

  setFilter(id: string, filter: unknown): void {
    const layer = this.getLayer(id)
    if (!layer || layer.custom) return
    layer.spec = { ...(layer.spec as LayerSpecification), filter } as LayerSpecification
    this.host.repaint()
  }

  specs(): LayerSpecification[] {
    return this.layers.filter((l) => !l.custom).map((l) => l.spec as LayerSpecification)
  }

  // Images.

  addImage(id: string, image: StyleImage): void {
    this.images.set(id, image)
    this.host.repaint()
  }

  private image(id: string): StyleImage | undefined {
    if (!this.images.has(id)) {
      this.missingImage?.(id)
      if (!this.images.has(id)) this.host.fire('styleimagemissing', { id })
    }
    return this.images.get(id)
  }

  /** The image's place in the icon atlas, uploading it (or its next frame, for an animated one) as needed. */
  private placedImage(image: StyleImage): { u0: number; v0: number; u1: number; v1: number } | null {
    const atlas = this.icons!
    if (image.at === undefined) {
      image.at = atlas.allocate(image.width, image.height)
      if (image.at) atlas.upload(image.at.x, image.at.y, image)
    } else if (image.at && image.render?.()) atlas.upload(image.at.x, image.at.y, image)
    if (!image.at) return null
    return atlas.uvOf({ ...image.at, width: image.width, height: image.height })
  }

  // Drawing.

  /** Draws every layer for this camera, as it does this, placing the symbols first. */
  draw(view: GlobeView, zoom: number, camera: CameraMotion): void {
    const painter = this.painter!
    const texts = this.texts!
    texts.written = 0
    this.counts = { symbols: 0, circles: 0, namesWritten: 0 }
    this.placeSymbols(view, zoom, camera)
    for (const layer of this.layers) {
      if (layer.custom) {
        painter.gl.bindVertexArray(null)
        layer.custom.render(painter.gl)
        painter.restoreState()
        continue
      }
      const spec = layer.spec as LayerSpecification
      if (!visibleAt(spec, zoom)) continue
      const paint = (spec as { paint?: Record<string, unknown> }).paint ?? {}
      const at = (value: unknown) => evaluate(value, { zoom, properties: {}, state: emptyState })
      switch (spec.type) {
        case 'background':
          painter.drawSea(rgba(at(paint['background-color'])))
          break
        case 'fill': {
          const gpu = this.meshFor(layer, 'fill')
          if (gpu) painter.drawFill(gpu as GpuFill, rgba(at(paint['fill-color'])))
          break
        }
        case 'line': {
          const gpu = this.meshFor(layer, 'line')
          const dash = paint['line-dasharray'] as [number, number] | undefined
          if (gpu) painter.drawLine(gpu as GpuLine, rgba(at(paint['line-color'])), Number(at(paint['line-width'] ?? 1)), dash ?? null)
          break
        }
        case 'circle':
          this.drawCircles(layer, view, zoom)
          break
        case 'symbol':
          if (layer.icons && layer.icons.length > 0) painter.drawSprites(layer.icons, this.icons!.texture)
          if (layer.texts && layer.texts.length > 0) painter.drawSprites(layer.texts, texts.atlas.texture)
          break
        default:
          break
      }
    }
    this.counts.namesWritten = texts.written
  }

  private meshFor(layer: Layer, kind: 'fill' | 'line'): GpuFill | GpuLine | null {
    const spec = layer.spec as LayerSpecification & { source: string; filter?: unknown }
    const source = this.sources.get(spec.source)
    if (!source?.loaded) return layer.gpu ?? null
    if (layer.builtFor !== source.version) {
      if (layer.gpu) this.painter!.release(layer.gpu)
      layer.gpu = undefined
      layer.builtFor = source.version
      // A source without a mesh file has no fills or lines to draw.
      if (!source.meshes) return null
      const started = performance.now()
      const passesFilter = (properties: Record<string, unknown>) => passes(spec.filter, { zoom: 0, properties, state: emptyState })
      layer.gpu = kind === 'fill' ? this.painter!.uploadFill(layerFill(source.meshes, passesFilter)) : this.painter!.uploadLine(layerLine(source.meshes, passesFilter))
      this.meshMs[layer.id] = Math.round(performance.now() - started)
    }
    return layer.gpu ?? null
  }

  private drawCircles(layer: Layer, view: GlobeView, zoom: number): void {
    const spec = layer.spec as LayerSpecification & { source: string; filter?: unknown; paint?: Record<string, unknown>; layout?: Record<string, unknown> }
    const source = this.sources.get(spec.source)
    if (!source) return
    const paint = spec.paint ?? {}
    const batch = this.circles
    batch.clear()
    const shown: { feature: StyleFeature; context: ExpressionContext; key: number }[] = []
    for (const feature of source.features) {
      if (!feature.vec || !view.faces(feature.vec)) continue
      const context = { zoom, properties: feature.properties, state: this.stateOf(source.id, feature.id) }
      if (!passes(spec.filter, context)) continue
      shown.push({ feature, context, key: Number(evaluate(spec.layout?.['circle-sort-key'] ?? 0, context)) })
    }
    shown.sort((a, b) => a.key - b.key)
    for (const { feature, context } of shown) {
      const at = (name: string, fallback: unknown) => evaluate(paint[name] ?? fallback, context)
      const { x, y } = view.projectVec(feature.vec!)
      const radius = Number(at('circle-radius', 5))
      const stroke = Number(at('circle-stroke-width', 0))
      const fill = premultiplied(rgba(at('circle-color', '#000')), Number(at('circle-opacity', 1)))
      const strokeColor = premultiplied(rgba(at('circle-stroke-color', '#000')), Number(at('circle-stroke-opacity', 1)))
      circleQuad(batch, x, y, radius, stroke, Number(at('circle-blur', 0)), fill, strokeColor)
      this.counts.circles++
    }
    this.painter!.drawCircles(batch)
  }

  /**
   * Places every symbol layer's names and icons for this camera: the top layer's first, each layer's
   * in its sort key's order, each giving way to those placed before it unless it may overlap, as
   * MapLibre places them.
   */
  private placeSymbols(view: GlobeView, zoom: number, camera: CameraMotion): void {
    this.collisions.clear()
    const texts = this.texts!
    texts.beginFrame(camera)
    // Names sit on whole device pixels, so one drawn at its own size is drawn as written, unblurred.
    const ratio = this.host.pixelRatio()
    const snap = (v: number) => Math.round(v * ratio) / ratio
    for (let li = this.layers.length - 1; li >= 0; li--) {
      const layer = this.layers[li]
      const spec = layer.spec as LayerSpecification & { source: string; filter?: unknown; layout?: Record<string, unknown>; paint?: Record<string, unknown> }
      if (spec.type !== 'symbol') continue
      layer.icons ??= new QuadBatch(spriteStride)
      layer.texts ??= new QuadBatch(spriteStride)
      layer.icons.clear()
      layer.texts.clear()
      const placed: PlacedSymbol[] = (layer.placed = [])
      if (!visibleAt(spec, zoom)) continue
      const source = this.sources.get(spec.source)
      if (!source) continue
      const layout = spec.layout ?? {}
      const paint = spec.paint ?? {}
      const sortKey = layout['symbol-sort-key']
      const candidates: { feature: StyleFeature; context: ExpressionContext; key: number }[] = []
      for (const feature of source.features) {
        if (!feature.vec || !view.faces(feature.vec)) continue
        const context = { zoom, properties: feature.properties, state: this.stateOf(source.id, feature.id) }
        if (!passes(spec.filter, context)) continue
        candidates.push({ feature, context, key: sortKey === undefined ? 0 : Number(evaluate(sortKey, context)) })
      }
      if (sortKey !== undefined) candidates.sort((a, b) => a.key - b.key)
      // Values the same for every feature at this zoom are worked out once.
      const constant = new Map<string, unknown>()
      const value = (name: string, from: Record<string, unknown>, fallback: unknown, context: ExpressionContext) => {
        const v = from[name]
        if (v === undefined) return fallback
        if (isFeatureDependent(v)) return evaluate(v, context)
        if (!constant.has(name)) constant.set(name, evaluate(v, context))
        return constant.get(name)
      }
      for (const { feature, context } of candidates) {
        const { x, y } = view.projectVec(feature.vec!)
        if (x < -200 || y < -200 || x > view.width + 200 || y > view.height + 200) continue
        const l = (name: string, fallback: unknown) => value(name, layout, fallback, context)
        const p = (name: string, fallback: unknown) => value(name, paint, fallback, context)
        // MapLibre shrinks a symbol the farther its place is from the camera than the view's center.
        const perspective = view.perspective(feature.vec!)

        // The icon's box.
        const imageId = l('icon-image', undefined) as string | undefined
        let icon: { x0: number; y0: number; x1: number; y1: number; image: StyleImage; scale: number } | null = null
        if (imageId) {
          const image = this.image(imageId)
          if (image) {
            const scale = Number(l('icon-size', 1)) * perspective
            const w = (image.width / image.pixelRatio) * scale
            const h = (image.height / image.pixelRatio) * scale
            const [ox, oy] = ((l('icon-offset', [0, 0]) as [number, number]) ?? [0, 0]).map((v) => v * scale)
            const anchor = l('icon-anchor', 'center') as string
            const cx = x + ox
            const cy = y + oy + (anchor === 'bottom' ? -h / 2 : anchor === 'top' ? h / 2 : 0)
            icon = { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2, image, scale }
          }
        }

        // The text's box.
        const field = l('text-field', undefined)
        let text: { box: { x0: number; y0: number; x1: number; y1: number }; sprite: NonNullable<ReturnType<TextSprites['sprite']>>; k: number } | null = null
        if (field !== undefined && field !== null && field !== '') {
          let words = String(field)
          if (l('text-transform', 'none') === 'uppercase') words = words.toUpperCase()
          const size = Number(l('text-size', 16))
          const look = textLook(l('text-font', ['Open Sans Variable Regular']) as string[], {
            color: String(p('text-color', '#000')),
            haloColor: String(p('text-halo-color', 'rgba(0,0,0,0)')),
            haloWidth: Number(p('text-halo-width', 0)),
            letterSpacing: Number(l('text-letter-spacing', 0)),
            maxWidth: Number(l('text-max-width', 10)),
            justify: (l('text-justify', 'center') as TextLook['justify']) ?? 'center',
          })
          const shown = size * perspective
          const sprite = texts.sprite(words, look, shown)
          if (sprite) {
            // Drawn as written when written at this size; scaled from another until it's written at its own,
            // or while the camera moves (see SpriteCache).
            const k = sprite.size === texts.sizeFor(shown) ? 1 : shown / sprite.size
            const w = (sprite.width - 2 * sprite.pad) * k
            const h = (sprite.height - 2 * sprite.pad) * k
            const [ox, oy] = (l('text-offset', [0, 0]) as [number, number]).map((v) => v * shown)
            const anchor = l('text-anchor', 'center') as string
            const x0 = snap(anchor === 'left' ? x + ox : anchor === 'right' ? x + ox - w : x + ox - w / 2)
            // MapLibre centers a name on its glyphs' metrics, which sits it this much lower than the em box's middle.
            const y0 = snap(y + oy - h / 2 + 0.11 * shown)
            text = { box: { x0, y0, x1: x0 + w, y1: y0 + h }, sprite, k }
          }
        }
        if (!icon && !text) continue

        // Placed only if neither collides, unless it may overlap.
        const pad = 2
        const textOverlap = l('text-allow-overlap', false) === true
        const iconOverlap = l('icon-allow-overlap', false) === true
        if (text && !textOverlap && this.collisions.collides(text.box.x0 - pad, text.box.y0 - pad, text.box.x1 + pad, text.box.y1 + pad)) continue
        if (icon && !iconOverlap && this.collisions.collides(icon.x0 - pad, icon.y0 - pad, icon.x1 + pad, icon.y1 + pad)) continue
        if (text && l('text-ignore-placement', false) !== true) this.collisions.insert(text.box.x0 - pad, text.box.y0 - pad, text.box.x1 + pad, text.box.y1 + pad)
        if (icon && l('icon-ignore-placement', false) !== true) this.collisions.insert(icon.x0 - pad, icon.y0 - pad, icon.x1 + pad, icon.y1 + pad)
        this.counts.symbols++
        const boxes = [icon, text?.box].filter((box) => !!box)
        placed.push({
          feature,
          x0: Math.min(...boxes.map((b) => b.x0)) - x,
          y0: Math.min(...boxes.map((b) => b.y0)) - y,
          x1: Math.max(...boxes.map((b) => b.x1)) - x,
          y1: Math.max(...boxes.map((b) => b.y1)) - y,
        })

        if (icon) {
          const opacity = Number(p('icon-opacity', 1))
          if (opacity > 0) {
            const uv = this.placedImage(icon.image)
            if (uv) {
              if (icon.image.sdf) {
                const fill = premultiplied(rgba(p('icon-color', '#000')), opacity)
                const halo = premultiplied(rgba(p('icon-halo-color', 'rgba(0,0,0,0)')), opacity)
                spriteQuad(layer.icons, icon, uv, fill, halo, [1, icon.scale / icon.image.pixelRatio, Number(p('icon-halo-width', 0))])
              } else spriteQuad(layer.icons, icon, uv, [0, 0, 0, opacity])
            }
          }
        }
        if (text) {
          const opacity = Number(p('text-opacity', 1))
          if (opacity > 0) {
            const { sprite, k, box } = text
            const padding = sprite.pad * k
            const quad = { x0: box.x0 - padding, y0: box.y0 - padding, x1: box.x1 + padding, y1: box.y1 + padding }
            spriteQuad(layer.texts, quad, sprite.uv, [0, 0, 0, opacity])
          }
        }
      }
    }
    texts.copyWritten()
    // Names drawn from another size, or not yet written, are written in the next frame.
    if (texts.behind) this.host.repaint()
  }

  /**
   * The features of these layers drawn within this box on screen: circles by their size, outline and
   * all, and symbols as placed in the last frame, by their names' and icons' boxes, where they are now.
   */
  queryRendered(view: GlobeView, zoom: number, box: { x0: number; y0: number; x1: number; y1: number }, layerIds: readonly string[]): MapGeoJSONFeature[] {
    const found: MapGeoJSONFeature[] = []
    for (let li = this.layers.length - 1; li >= 0; li--) {
      const layer = this.layers[li]
      if (!layerIds.includes(layer.id) || layer.custom) continue
      const spec = layer.spec as LayerSpecification & { source: string; filter?: unknown; paint?: Record<string, unknown> }
      const source = this.sources.get(spec.source)
      if (!source) continue
      const hit = (feature: StyleFeature, x0: number, y0: number, x1: number, y1: number) => {
        if (!feature.vec || !view.faces(feature.vec)) return
        const { x, y } = view.projectVec(feature.vec)
        if (x + x1 < box.x0 || x + x0 > box.x1 || y + y1 < box.y0 || y + y0 > box.y1) return
        found.push({ ...asGeoJson(feature), layer: { id: layer.id }, source: source.id })
      }
      if (spec.type === 'symbol') {
        // Not one the source's data has since replaced.
        const current = new Set(source.features)
        for (const { feature, x0, y0, x1, y1 } of layer.placed ?? []) if (current.has(feature)) hit(feature, x0, y0, x1, y1)
        continue
      }
      if (spec.type !== 'circle') continue
      for (const feature of source.features) {
        if (!feature.vec) continue
        const context = { zoom, properties: feature.properties, state: this.stateOf(source.id, feature.id) }
        if (!passes(spec.filter, context)) continue
        const r = Number(evaluate(spec.paint?.['circle-radius'] ?? 5, context)) + Number(evaluate(spec.paint?.['circle-stroke-width'] ?? 0, context))
        hit(feature, -r, -r, r, r)
      }
    }
    return found
  }

  destroy(): void {
    for (const layer of this.layers) {
      if (layer.custom && this.painter) layer.custom.onRemove?.(this.host as never, this.painter.gl)
      if (layer.gpu) this.painter?.release(layer.gpu)
    }
    this.texts?.destroy()
    this.icons?.destroy()
  }
}

function passes(filter: unknown, context: ExpressionContext): boolean {
  return filter === undefined || !!evaluate(filter, context)
}

function visibleAt(spec: LayerSpecification, zoom: number): boolean {
  const { minzoom, maxzoom } = spec as { minzoom?: number; maxzoom?: number }
  return (minzoom === undefined || zoom >= minzoom) && (maxzoom === undefined || zoom < maxzoom)
}

function asGeoJson(feature: StyleFeature): GeoJSONFeature {
  return { type: 'Feature', id: feature.id, geometry: feature.geometry, properties: feature.properties }
}

/** A text look from a layer's fonts: the first the app knows (see globeFonts), else the last named family. */
function textLook(fonts: readonly string[], rest: Omit<TextLook, 'family' | 'weight'>): TextLook {
  const known = fonts.map((name) => globeFonts.get(name)).find((font) => font !== undefined)
  if (known) return { family: known.family, weight: known.weight, ...rest }
  const name = fonts[0] ?? 'Open Sans'
  return { family: fonts[fonts.length - 1] ?? name, weight: /Bold$/.test(name) ? 700 : 400, ...rest }
}
