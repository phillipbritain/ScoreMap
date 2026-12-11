// PROTOTYPE (?globeProto=1): ScoreMap's own globe renderer, measured against MapLibre. Throwaway.
//
// The globe's style as the renderer keeps it: GeoJSON sources, and the layers drawn from them in
// order (background, fill, line, circle, symbol and custom), each made from the same style
// specification MapLibre takes (globeStyle, gameLayers, placeNameLayers), with the expressions they
// use (see expressions.ts). Fills and lines are made into static buffers when their source's data
// arrives; circles and symbols are placed and written each frame, symbols giving way to those placed
// before them as MapLibre's do.

import type { CustomLayerInterface, LayerSpecification } from 'maplibre-gl'
import type { Feature, FeatureCollection, Geometry } from 'geojson'
import { globeFonts } from '../../theme/globeFonts'
import { evaluate, isFeatureDependent, rgba, type ExpressionContext } from './expressions'
import { CollisionIndex, TextSprites, Atlas, type TextLook } from './labels'
import { fillMesh, lineMesh } from './meshes'
import { toVec, type GlobeView, type Vec3 } from './projection'
import { Renderer, QuadBatch, circleQuad, circleStride, premultiplied, spriteQuad, spriteStride, type GpuFill, type GpuLine } from './renderer'

export interface ProtoFeature {
  id?: string | number
  geometry: Geometry
  properties: Record<string, unknown>
  /** A point's place on the unit sphere. */
  vec?: Vec3
}

interface Source {
  id: string
  features: ProtoFeature[]
  /** Bumped with each new data, so layers know to make their buffers again. */
  version: number
  loaded: boolean
  /** The data last given, for a fetch that comes back after newer data was given. */
  pending: number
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

/** What a frame of drawing counts, for the prototype's own measurements. */
export interface FrameCounts {
  symbols: number
  circles: number
  namesWritten: number
}

export class GlobeStyle {
  readonly sources = new Map<string, Source>()
  layers: Layer[] = []
  readonly images = new Map<string, StyleImage>()
  private readonly state = new Map<string, Map<string | number, Record<string, unknown>>>()
  private readonly host: StyleHost
  private renderer: Renderer | null = null
  private texts: TextSprites | null = null
  private icons: Atlas | null = null
  private readonly collisions = new CollisionIndex()
  private readonly circles = new QuadBatch(circleStride)
  missingImage: ((id: string) => void) | null = null
  counts: FrameCounts = { symbols: 0, circles: 0, namesWritten: 0 }
  /** How long each fill and line layer's buffers took to make, in milliseconds, on the main thread. */
  readonly meshMs: Record<string, number> = {}

  constructor(host: StyleHost) {
    this.host = host
  }

  attach(renderer: Renderer): void {
    this.renderer = renderer
    this.texts = new TextSprites(renderer.gl, this.host.pixelRatio())
    this.icons = new Atlas(renderer.gl, 1024)
    for (const layer of this.layers) if (layer.custom) layer.custom.onAdd?.(this.host as never, renderer.gl)
  }

  // Sources.

  addSource(id: string, spec: { type: string; data?: unknown }): void {
    if (spec.type !== 'geojson') throw new Error(`globeProto: source type '${spec.type}' isn't supported`)
    const source: Source = { id, features: [], version: 0, loaded: false, pending: 0 }
    this.sources.set(id, source)
    this.setData(id, spec.data ?? { type: 'FeatureCollection', features: [] })
  }

  setData(id: string, data: unknown): void {
    const source = this.sources.get(id)
    if (!source) return
    const ticket = ++source.pending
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

  private load(source: Source, data: unknown): void {
    const collection = data as FeatureCollection | Feature
    const features = collection.type === 'FeatureCollection' ? collection.features : [collection as Feature]
    source.features = features.map((feature) => {
      const g = feature.geometry
      return {
        id: feature.id,
        geometry: g,
        properties: (feature.properties ?? {}) as Record<string, unknown>,
        vec: g.type === 'Point' ? toVec(g.coordinates[0], g.coordinates[1]) : undefined,
      }
    })
    source.version++
    source.loaded = true
    this.host.fire('sourcedata', { sourceId: source.id, isSourceLoaded: true, dataType: 'source', tile: {} })
    this.host.repaint()
  }

  isSourceLoaded(id: string): boolean {
    return this.sources.get(id)?.loaded ?? false
  }

  allLoaded(): boolean {
    return [...this.sources.values()].every((source) => source.loaded)
  }

  querySourceFeatures(id: string): Feature[] {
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
      if (this.renderer) layer.custom.onAdd?.(this.host as never, this.renderer.gl)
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
    const s = atlas.size
    return { u0: image.at.x / s, v0: image.at.y / s, u1: (image.at.x + image.width) / s, v1: (image.at.y + image.height) / s }
  }

  // Drawing.

  /** Draws every layer for this camera, placing the symbols first. */
  draw(view: GlobeView, zoom: number): void {
    const renderer = this.renderer!
    const texts = this.texts!
    texts.written = 0
    this.counts = { symbols: 0, circles: 0, namesWritten: 0 }
    this.placeSymbols(view, zoom)
    for (const layer of this.layers) {
      if (layer.custom) {
        renderer.gl.bindVertexArray(null)
        layer.custom.render(renderer.gl, {} as never)
        renderer.restoreState()
        continue
      }
      const spec = layer.spec as LayerSpecification
      if (!visibleAt(spec, zoom)) continue
      const paint = (spec as { paint?: Record<string, unknown> }).paint ?? {}
      const at = (value: unknown) => evaluate(value, { zoom, properties: {}, state: emptyState })
      switch (spec.type) {
        case 'background':
          renderer.drawSea(rgba(at(paint['background-color'])))
          break
        case 'fill': {
          const gpu = this.meshFor(layer, 'fill')
          if (gpu) renderer.drawFill(gpu as GpuFill, rgba(at(paint['fill-color'])))
          break
        }
        case 'line': {
          const gpu = this.meshFor(layer, 'line')
          const dash = paint['line-dasharray'] as [number, number] | undefined
          if (gpu) renderer.drawLine(gpu as GpuLine, rgba(at(paint['line-color'])), Number(at(paint['line-width'] ?? 1)), dash ?? null)
          break
        }
        case 'circle':
          this.drawCircles(layer, view, zoom)
          break
        case 'symbol':
          if (layer.icons && layer.icons.length > 0) renderer.drawSprites(layer.icons, this.icons!.texture)
          if (layer.texts && layer.texts.length > 0) renderer.drawSprites(layer.texts, texts.atlas.texture)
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
      if (layer.gpu) this.renderer!.release(layer.gpu)
      const started = performance.now()
      const features = source.features.filter((f) => passes(spec.filter, { zoom: 0, properties: f.properties, state: emptyState })).map(asGeoJson)
      layer.gpu = kind === 'fill' ? this.renderer!.uploadFill(fillMesh(features)) : this.renderer!.uploadLine(lineMesh(features))
      layer.builtFor = source.version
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
    const shown: { feature: ProtoFeature; context: ExpressionContext; key: number }[] = []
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
    this.renderer!.drawCircles(batch)
  }

  /**
   * Places every symbol layer's names and icons for this camera: the top layer's first, each layer's
   * in its sort key's order, each giving way to those placed before it unless it may overlap, as
   * MapLibre places them.
   */
  private placeSymbols(view: GlobeView, zoom: number): void {
    this.collisions.clear()
    const texts = this.texts!
    for (let li = this.layers.length - 1; li >= 0; li--) {
      const layer = this.layers[li]
      const spec = layer.spec as LayerSpecification & { source: string; filter?: unknown; layout?: Record<string, unknown>; paint?: Record<string, unknown> }
      if (spec.type !== 'symbol') continue
      layer.icons ??= new QuadBatch(spriteStride)
      layer.texts ??= new QuadBatch(spriteStride)
      layer.icons.clear()
      layer.texts.clear()
      if (!visibleAt(spec, zoom)) continue
      const source = this.sources.get(spec.source)
      if (!source) continue
      const layout = spec.layout ?? {}
      const paint = spec.paint ?? {}
      const sortKey = layout['symbol-sort-key']
      const candidates: { feature: ProtoFeature; context: ExpressionContext; key: number }[] = []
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
          let sprite = texts.sprite(words, look, size)
          if (!sprite) {
            texts.clear()
            this.host.repaint()
            sprite = texts.sprite(words, look, size)
          }
          if (sprite) {
            const shown = size * perspective
            const k = shown / sprite.size
            const w = (sprite.width - 2 * sprite.pad) * k
            const h = (sprite.height - 2 * sprite.pad) * k
            const [ox, oy] = (l('text-offset', [0, 0]) as [number, number]).map((v) => v * shown)
            const anchor = l('text-anchor', 'center') as string
            const x0 = anchor === 'left' ? x + ox : anchor === 'right' ? x + ox - w : x + ox - w / 2
            // MapLibre centers a name on its glyphs' metrics, which sits it this much lower than the em box's middle.
            const y0 = y + oy - h / 2 + 0.11 * shown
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
  }

  /** The features of these circle layers drawn within this box on screen. */
  queryRendered(view: GlobeView, zoom: number, box: { x0: number; y0: number; x1: number; y1: number }, layerIds: readonly string[]): (Feature & { layer: { id: string }; source: string })[] {
    const found: (Feature & { layer: { id: string }; source: string })[] = []
    for (let li = this.layers.length - 1; li >= 0; li--) {
      const layer = this.layers[li]
      if (!layerIds.includes(layer.id) || layer.custom) continue
      const spec = layer.spec as LayerSpecification & { source: string; filter?: unknown; paint?: Record<string, unknown> }
      const source = this.sources.get(spec.source)
      if (!source) continue
      for (const feature of source.features) {
        if (!feature.vec || !view.faces(feature.vec)) continue
        const context = { zoom, properties: feature.properties, state: this.stateOf(source.id, feature.id) }
        if (!passes(spec.filter, context)) continue
        const { x, y } = view.projectVec(feature.vec)
        const r = spec.type === 'circle' ? Number(evaluate(spec.paint?.['circle-radius'] ?? 5, context)) : 0
        if (x + r < box.x0 || x - r > box.x1 || y + r < box.y0 || y - r > box.y1) continue
        found.push({ ...asGeoJson(feature), layer: { id: layer.id }, source: source.id })
      }
    }
    return found
  }

  destroy(): void {
    for (const layer of this.layers) {
      if (layer.custom && this.renderer) layer.custom.onRemove?.(this.host as never, this.renderer.gl)
      if (layer.gpu) this.renderer?.release(layer.gpu)
    }
  }
}

function passes(filter: unknown, context: ExpressionContext): boolean {
  return filter === undefined || !!evaluate(filter, context)
}

function visibleAt(spec: LayerSpecification, zoom: number): boolean {
  const { minzoom, maxzoom } = spec as { minzoom?: number; maxzoom?: number }
  return (minzoom === undefined || zoom >= minzoom) && (maxzoom === undefined || zoom < maxzoom)
}

function asGeoJson(feature: ProtoFeature): Feature {
  return { type: 'Feature', id: feature.id, geometry: feature.geometry, properties: feature.properties }
}

/** A text look from a layer's fonts: the first the app knows (see globeFonts), else the last named family. */
function textLook(fonts: readonly string[], rest: Omit<TextLook, 'family' | 'weight'>): TextLook {
  const known = fonts.map((name) => globeFonts.get(name)).find((font) => font !== undefined)
  if (known) return { family: known.family, weight: known.weight, ...rest }
  const name = fonts[0] ?? 'Open Sans'
  return { family: fonts[fonts.length - 1] ?? name, weight: /Bold$/.test(name) ? 700 : 400, ...rest }
}
