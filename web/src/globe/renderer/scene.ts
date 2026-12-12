// The globe's scene as the renderer keeps it (ADR-0043): an ordered list of typed layers (sea,
// static fill/line meshes, circles, labels, sprites, obstacles, and custom WebGL2 hooks). Meshes
// are fetched and decoded once by URL and uploaded to the GPU; circles, labels, sprites and
// obstacles are placed and drawn each frame, with labels and obstacles sharing one collision pass
// in reverse layer order (top first).

import type { FeatureCollection } from 'geojson'
import { Atlas, CollisionIndex, TextSprites, type TextLook } from './labels'
import {
  atZoom,
  rgba,
  type CircleHit,
  type CircleItem,
  type CustomLayer,
  type GlobeLayer,
  type LabelHit,
  type LabelItem,
  type LabelsLayer,
  type ObstacleItem,
  type SpriteImage,
  type SpriteItem,
} from './layers'
import { decodeMeshes, layerFill, layerLine, type Meshes } from './meshes'
import { Painter, QuadBatch, circleQuad, circleStride, premultiplied, spriteQuad, spriteStride, type GpuFill, type GpuLine } from './painter'
import { toVec, type GlobeView, type Vec3 } from './projection'
import type { CameraMotion } from './spriteCache'

interface IndexedCircle {
  item: CircleItem
  vec: Vec3
}

interface IndexedLabel {
  item: LabelItem
  vec: Vec3
}

interface IndexedSprite {
  item: SpriteItem
  vec: Vec3
}

interface IndexedObstacle {
  item: ObstacleItem
  vec: Vec3
}

interface PlacedLabel {
  item: LabelItem
  vec: Vec3
}

interface SceneLayer {
  id: string
  spec: GlobeLayer
  loaded: boolean
  pending: number
  /** Uploaded static mesh for fill/line layers. */
  gpu?: GpuFill | GpuLine
  meshes?: Meshes
  meshBuilt?: boolean
  /** Indexed dynamic items, each with its unit-sphere vector computed once on update. */
  circles?: IndexedCircle[]
  labels?: IndexedLabel[]
  sprites?: IndexedSprite[]
  obstacles?: IndexedObstacle[]
  /** Placed quads built in the collision pass, drawn in this layer's turn. */
  spriteBatch?: QuadBatch
  textBatch?: QuadBatch
  dotBatch?: QuadBatch
  placedLabels?: PlacedLabel[]
}

export interface StoredImage {
  width: number
  height: number
  data: Uint8Array | Uint8ClampedArray
  pixelRatio: number
  render?: () => boolean
  onRemove?: () => void
  at?: { x: number; y: number } | null
}

export interface SceneHost {
  repaint(): void
  fire(type: string, data?: Record<string, unknown>): void
  pixelRatio(): number
}

/** What a frame of drawing counts (see GlobeRenderer.stats). */
export interface FrameCounts {
  symbols: number
  circles: number
  namesWritten: number
}

// Foreshortening band over which labels with fadeNearHorizon fade out (matches horizon.ts).
const horizonFadeShown = 0.6
const horizonFadeGone = 0.4

export class RendererScene {
  layers: SceneLayer[] = []
  readonly images = new Map<string, StoredImage>()
  private readonly host: SceneHost
  private painter: Painter | null = null
  private texts: TextSprites | null = null
  private icons: Atlas | null = null
  private readonly collisions = new CollisionIndex()
  private readonly circleBatch = new QuadBatch(circleStride)
  missingImage: ((id: string) => void) | null = null
  counts: FrameCounts = { symbols: 0, circles: 0, namesWritten: 0 }
  readonly meshMs: Record<string, number> = {}
  /** Each mesh file fetched and decoded once, shared across layers that read it (e.g. land, lakes, coastline). */
  private readonly readMeshes = new Map<string, Promise<Meshes>>()

  constructor(host: SceneHost) {
    this.host = host
  }

  /** Puts the scene on the GPU: names, icons and static meshes are uploaded as drawn, custom layers attached. */
  attach(painter: Painter): void {
    this.painter = painter
    this.texts = new TextSprites(painter.gl, this.host.pixelRatio())
    this.icons = new Atlas(painter.gl, 1024)
    for (const layer of this.layers) {
      if (layer.spec.kind === 'custom') layer.spec.onAdd?.(this.host as never, painter.gl)
    }
  }

  /** Releases GPU handles after a lost context; rebuilt on the next attach(). */
  detach(): void {
    this.painter = null
    this.texts = null
    this.icons = null
    for (const layer of this.layers) {
      layer.gpu = undefined
      layer.meshBuilt = false
      layer.spriteBatch?.clear()
      layer.textBatch?.clear()
      layer.dotBatch?.clear()
    }
    for (const image of this.images.values()) image.at = undefined
  }

  /** Writes names afresh at this pixel ratio. */
  setPixelRatio(ratio: number): void {
    if (!this.painter) return
    this.texts?.destroy()
    this.texts = new TextSprites(this.painter.gl, ratio)
    this.host.repaint()
  }

  // Layers.

  setLayers(specs: readonly GlobeLayer[]): void {
    for (const layer of this.layers) {
      if (layer.spec.kind === 'custom' && this.painter) layer.spec.onRemove?.(this.host as never, this.painter.gl)
      if (layer.gpu) this.painter?.release(layer.gpu)
    }
    this.layers = []
    for (const spec of specs) this.addLayer(spec)
  }

  addLayer(spec: GlobeLayer, before?: string): void {
    const layer: SceneLayer = { id: spec.id, spec, loaded: true, pending: 0 }
    if (spec.kind === 'custom') {
      if (this.painter) spec.onAdd?.(this.host as never, this.painter.gl)
    } else if (spec.kind === 'fill' || spec.kind === 'line') {
      if (spec.meshUrl) this.loadMesh(layer, spec.meshUrl)
    } else if (spec.kind === 'circles') {
      layer.circles = indexCircles(spec.items ?? [])
    } else if (spec.kind === 'labels') {
      if (spec.itemsUrl) this.loadLabels(layer, spec.itemsUrl)
      else layer.labels = indexLabels(spec.items ?? [])
    } else if (spec.kind === 'sprites') {
      layer.sprites = indexSprites(spec.items ?? [])
    } else if (spec.kind === 'obstacles') {
      layer.obstacles = indexObstacles(spec.items ?? [])
    }
    const at = before === undefined ? -1 : this.layers.findIndex((l) => l.id === before)
    if (at < 0) this.layers.push(layer)
    else this.layers.splice(at, 0, layer)
    this.host.repaint()
  }

  hasLayer(id: string): boolean {
    return this.layers.some((l) => l.id === id)
  }

  layerIds(): string[] {
    return this.layers.map((l) => l.id)
  }

  isLayerLoaded(id: string): boolean {
    return this.layers.find((l) => l.id === id)?.loaded ?? false
  }

  allLoaded(): boolean {
    return this.layers.every((layer) => layer.loaded)
  }

  setMeshUrl(layerId: string, url: string): void {
    const layer = this.layers.find((l) => l.id === layerId)
    if (!layer || (layer.spec.kind !== 'fill' && layer.spec.kind !== 'line')) return
    this.loadMesh(layer, url)
  }

  setCircles(layerId: string, items: readonly CircleItem[]): void {
    const layer = this.layers.find((l) => l.id === layerId)
    if (!layer || layer.spec.kind !== 'circles') return
    layer.circles = indexCircles(items)
    layer.loaded = true
    this.host.repaint()
  }

  setLabels(layerId: string, items: readonly LabelItem[]): void {
    const layer = this.layers.find((l) => l.id === layerId)
    if (!layer || layer.spec.kind !== 'labels') return
    layer.pending++
    layer.labels = indexLabels(items)
    layer.loaded = true
    this.host.repaint()
  }

  setLabelsUrl(layerId: string, url: string): void {
    const layer = this.layers.find((l) => l.id === layerId)
    if (!layer || layer.spec.kind !== 'labels') return
    this.loadLabels(layer, url)
  }

  setSprites(layerId: string, items: readonly SpriteItem[]): void {
    const layer = this.layers.find((l) => l.id === layerId)
    if (!layer || layer.spec.kind !== 'sprites') return
    layer.sprites = indexSprites(items)
    layer.loaded = true
    this.host.repaint()
  }

  setObstacles(layerId: string, items: readonly ObstacleItem[]): void {
    const layer = this.layers.find((l) => l.id === layerId)
    if (!layer || layer.spec.kind !== 'obstacles') return
    layer.obstacles = indexObstacles(items)
    layer.loaded = true
    this.host.repaint()
  }

  private loadMesh(layer: SceneLayer, url: string): void {
    const ticket = ++layer.pending
    layer.loaded = false
    this.meshesFrom(url, layer.id).then(
      (meshes) => {
        if (ticket !== layer.pending || !this.layers.includes(layer)) return
        layer.meshes = meshes
        layer.meshBuilt = false
        layer.loaded = true
        this.host.repaint()
      },
      (error: unknown) => this.host.fire('error', { error, layerId: layer.id }),
    )
  }

  private meshesFrom(url: string, layerId: string): Promise<Meshes> {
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
          this.meshMs[`${layerId} file`] = Math.round(performance.now() - started)
          return read
        })
      meshes.catch(() => this.readMeshes.delete(url))
      this.readMeshes.set(url, meshes)
    }
    return meshes
  }

  private loadLabels(layer: SceneLayer, url: string): void {
    const ticket = ++layer.pending
    layer.loaded = false
    const spec = layer.spec as LabelsLayer
    void fetch(url)
      .then((response) => response.json())
      .then((json: unknown) => {
        if (ticket !== layer.pending || !this.layers.includes(layer)) return
        const items = spec.mapFeatures ? spec.mapFeatures(json as FeatureCollection) : []
        layer.labels = indexLabels(items)
        layer.loaded = true
        this.host.repaint()
      })
      .catch((error: unknown) => this.host.fire('error', { error, layerId: layer.id }))
  }

  // Images.

  addImage(id: string, image: SpriteImage): void {
    this.images.get(id)?.onRemove?.()
    const stored: StoredImage = {
      width: image.width,
      height: image.height,
      data: image.data,
      pixelRatio: image.pixelRatio ?? 1,
      onRemove: image.onRemove,
    }
    if (image.render) {
      stored.render = () => {
        const changed = image.render!()
        stored.data = image.data
        return changed
      }
    }
    this.images.set(id, stored)
    this.host.repaint()
  }

  private image(id: string): StoredImage | undefined {
    if (!this.images.has(id)) this.missingImage?.(id)
    return this.images.get(id)
  }

  private placedImage(image: StoredImage): { u0: number; v0: number; u1: number; v1: number } | null {
    const atlas = this.icons!
    if (image.at === undefined) {
      image.at = atlas.allocate(image.width, image.height)
      if (image.at) atlas.upload(image.at.x, image.at.y, image)
    } else if (image.at && image.render?.()) {
      atlas.upload(image.at.x, image.at.y, image)
    }
    if (!image.at) return null
    return atlas.uvOf({ ...image.at, width: image.width, height: image.height })
  }

  // Drawing.

  draw(view: GlobeView, zoom: number, camera: CameraMotion): void {
    const painter = this.painter!
    const texts = this.texts!
    texts.written = 0
    this.counts = { symbols: 0, circles: 0, namesWritten: 0 }
    this.placeAll(view, zoom, camera)
    for (const layer of this.layers) {
      const spec = layer.spec
      if (spec.kind === 'custom') {
        painter.gl.bindVertexArray(null)
        ;(spec as CustomLayer).render(painter.gl)
        painter.restoreState()
        continue
      }
      if (!visibleAt(spec, zoom)) continue
      switch (spec.kind) {
        case 'sea':
          painter.drawSea(rgba(spec.color))
          break
        case 'fill': {
          const gpu = this.meshFor(layer, 'fill')
          if (gpu) painter.drawFill(gpu as GpuFill, rgba(spec.color))
          break
        }
        case 'line': {
          const gpu = this.meshFor(layer, 'line')
          if (gpu) painter.drawLine(gpu as GpuLine, rgba(spec.color), atZoom(spec.width, zoom), spec.dash ?? null)
          break
        }
        case 'circles':
          this.drawCircles(layer, view)
          break
        case 'labels':
          if (layer.dotBatch && layer.dotBatch.length > 0) painter.drawCircles(layer.dotBatch)
          if (layer.textBatch && layer.textBatch.length > 0) painter.drawSprites(layer.textBatch, texts.atlas.texture)
          break
        case 'sprites':
          if (layer.spriteBatch && layer.spriteBatch.length > 0) painter.drawSprites(layer.spriteBatch, this.icons!.texture)
          break
        case 'obstacles':
          break
      }
    }
    this.counts.namesWritten = texts.written
  }

  private meshFor(layer: SceneLayer, kind: 'fill' | 'line'): GpuFill | GpuLine | null {
    if (!layer.loaded || !layer.meshes) return layer.gpu ?? null
    if (!layer.meshBuilt) {
      if (layer.gpu) this.painter!.release(layer.gpu)
      layer.gpu = undefined
      layer.meshBuilt = true
      const spec = layer.spec as Extract<GlobeLayer, { kind: 'fill' | 'line' }>
      const passesFilter = spec.filter ?? (() => true)
      const started = performance.now()
      layer.gpu =
        kind === 'fill'
          ? this.painter!.uploadFill(layerFill(layer.meshes, passesFilter))
          : this.painter!.uploadLine(layerLine(layer.meshes, passesFilter))
      this.meshMs[layer.id] = Math.round(performance.now() - started)
    }
    return layer.gpu ?? null
  }

  private drawCircles(layer: SceneLayer, view: GlobeView): void {
    const items = layer.circles
    if (!items || items.length === 0) return
    const batch = this.circleBatch
    batch.clear()
    const visible: IndexedCircle[] = []
    let needsSort = false
    for (const entry of items) {
      if (!view.faces(entry.vec)) continue
      if (entry.item.sortKey !== undefined && entry.item.sortKey !== 0) needsSort = true
      visible.push(entry)
    }
    if (needsSort) visible.sort((a, b) => (a.item.sortKey ?? 0) - (b.item.sortKey ?? 0))
    for (const { item, vec } of visible) {
      const { x, y } = view.projectVec(vec)
      const fill = premultiplied(rgba(item.color), item.opacity ?? 1)
      const stroke = premultiplied(rgba(item.strokeColor ?? '#000'), item.strokeOpacity ?? 1)
      circleQuad(batch, x, y, item.radius, item.strokeWidth ?? 0, item.blur ?? 0, fill, stroke)
      this.counts.circles++
    }
    this.painter!.drawCircles(batch)
  }

  /**
   * Runs the collision pass over labels, sprites and obstacles in reverse layer order (top layer first),
   * building each layer's sprite/text/dot batches for this frame.
   */
  private placeAll(view: GlobeView, zoom: number, camera: CameraMotion): void {
    this.collisions.clear()
    const texts = this.texts!
    texts.beginFrame(camera)
    const ratio = this.host.pixelRatio()
    const snap = (v: number) => Math.round(v * ratio) / ratio
    const pad = 2

    for (let li = this.layers.length - 1; li >= 0; li--) {
      const layer = this.layers[li]
      const spec = layer.spec

      if (spec.kind === 'obstacles') {
        if (!visibleAt(spec, zoom)) continue
        for (const { item, vec } of layer.obstacles ?? []) {
          if (!view.faces(vec)) continue
          const { x, y } = view.projectVec(vec)
          if (x < -200 || y < -200 || x > view.width + 200 || y > view.height + 200) continue
          const perspective = view.perspective(vec)
          const w = item.width * perspective
          const h = item.height * perspective
          const [ox, oy] = item.offset ?? [0, 0]
          const cx = x + ox * perspective
          const cy = y + oy * perspective + (item.anchor === 'bottom' ? -h / 2 : item.anchor === 'top' ? h / 2 : 0)
          this.collisions.insert(cx - w / 2 - pad, cy - h / 2 - pad, cx + w / 2 + pad, cy + h / 2 + pad)
        }
        continue
      }

      if (spec.kind === 'sprites') {
        layer.spriteBatch ??= new QuadBatch(spriteStride)
        layer.spriteBatch.clear()
        if (!visibleAt(spec, zoom)) continue
        for (const { item, vec } of layer.sprites ?? []) {
          if (!view.faces(vec)) continue
          const { x, y } = view.projectVec(vec)
          if (x < -200 || y < -200 || x > view.width + 200 || y > view.height + 200) continue
          const image = this.image(item.image)
          if (!image) continue
          const scale = (item.size ?? 1) * view.perspective(vec)
          const w = (image.width / image.pixelRatio) * scale
          const h = (image.height / image.pixelRatio) * scale
          const [ox, oy] = item.offset ?? [0, 0]
          const cx = x + ox * scale
          const cy = y + oy * scale + (item.anchor === 'bottom' ? -h / 2 : item.anchor === 'top' ? h / 2 : 0)
          const box = { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 }
          if (!spec.allowOverlap && this.collisions.collides(box.x0 - pad, box.y0 - pad, box.x1 + pad, box.y1 + pad)) continue
          if (!spec.ignorePlacement) this.collisions.insert(box.x0 - pad, box.y0 - pad, box.x1 + pad, box.y1 + pad)
          this.counts.symbols++
          const opacity = item.opacity ?? 1
          if (opacity > 0) {
            const uv = this.placedImage(image)
            if (uv) spriteQuad(layer.spriteBatch, box, uv, opacity)
          }
        }
        continue
      }

      if (spec.kind !== 'labels') continue
      layer.textBatch ??= new QuadBatch(spriteStride)
      layer.dotBatch ??= new QuadBatch(circleStride)
      layer.textBatch.clear()
      layer.dotBatch.clear()
      const placed: PlacedLabel[] = (layer.placedLabels = [])
      if (!visibleAt(spec, zoom)) continue
      const items = layer.labels
      if (!items || items.length === 0) continue

      const candidates: IndexedLabel[] = []
      let needsSort = false
      for (const entry of items) {
        if (entry.item.minZoom !== undefined && zoom < entry.item.minZoom) continue
        if (!view.faces(entry.vec)) continue
        if (entry.item.rank !== undefined && entry.item.rank !== 0) needsSort = true
        candidates.push(entry)
      }
      if (needsSort) candidates.sort((a, b) => (a.item.rank ?? 0) - (b.item.rank ?? 0))

      const baseSize = atZoom(spec.size, zoom)
      const baseLook: TextLook = {
        family: spec.font.family,
        weight: spec.font.weight,
        color: spec.color,
        haloColor: spec.haloColor ?? 'rgba(0,0,0,0)',
        haloWidth: spec.haloWidth ?? 0,
        letterSpacing: spec.letterSpacing ?? 0,
        maxWidth: spec.maxWidth ?? 10,
        justify: spec.justify ?? 'center',
      }
      const [oxEm, oyEm] = spec.offset ?? [0, 0]
      const anchor = spec.anchor ?? 'center'

      for (const { item, vec } of candidates) {
        const { x, y } = view.projectVec(vec)
        if (x < -200 || y < -200 || x > view.width + 200 || y > view.height + 200) continue
        const perspective = view.perspective(vec)
        const shown = baseSize * perspective
        const words = spec.uppercase ? item.text.toUpperCase() : item.text
        const look = item.color && item.color !== baseLook.color ? { ...baseLook, color: item.color } : baseLook
        const sprite = texts.sprite(words, look, shown)
        if (!sprite) continue
        const k = sprite.size === texts.sizeFor(shown) ? 1 : shown / sprite.size
        const w = (sprite.width - 2 * sprite.pad) * k
        const h = (sprite.height - 2 * sprite.pad) * k
        const ox = oxEm * shown
        const oy = oyEm * shown
        const x0 = snap(anchor === 'left' ? x + ox : anchor === 'right' ? x + ox - w : x + ox - w / 2)
        // Centers the label on its glyphs' metrics, matching the earlier MapLibre baseline.
        const y0 = snap(y + oy - h / 2 + 0.11 * shown)
        const box = { x0, y0, x1: x0 + w, y1: y0 + h }

        const dot = item.dot
        const dotExtent = dot ? (dot.radius + dot.haloWidth) * perspective : 0
        if (!spec.allowOverlap) {
          if (this.collisions.collides(box.x0 - pad, box.y0 - pad, box.x1 + pad, box.y1 + pad)) continue
          if (dot && this.collisions.collides(x - dotExtent - pad, y - dotExtent - pad, x + dotExtent + pad, y + dotExtent + pad)) continue
        }
        if (!spec.ignorePlacement) {
          this.collisions.insert(box.x0 - pad, box.y0 - pad, box.x1 + pad, box.y1 + pad)
          if (dot) this.collisions.insert(x - dotExtent - pad, y - dotExtent - pad, x + dotExtent + pad, y + dotExtent + pad)
        }
        this.counts.symbols++
        placed.push({ item, vec })

        let opacity = item.opacity ?? 1
        const fade = item.fadeNearHorizon ?? spec.fadeNearHorizon ?? false
        if (fade && opacity > 0) {
          opacity *= Math.max(0, Math.min(1, (view.foreshortening(vec) - horizonFadeGone) / (horizonFadeShown - horizonFadeGone)))
        }
        if (opacity <= 0) continue

        if (dot) {
          const fill = premultiplied(rgba(dot.color), opacity)
          const stroke = premultiplied(rgba(dot.haloColor), opacity)
          circleQuad(layer.dotBatch, x, y, dot.radius * perspective, dot.haloWidth * perspective, 0, fill, stroke)
        }
        const padding = sprite.pad * k
        const quad = { x0: box.x0 - padding, y0: box.y0 - padding, x1: box.x1 + padding, y1: box.y1 + padding }
        spriteQuad(layer.textBatch, quad, sprite.uv, opacity)
      }
    }
    texts.copyWritten()
    if (texts.behind) this.host.repaint()
  }

  /** Circles of `layerIds` whose drawn disc intersects `box`, top layer first. */
  hitCircles(view: GlobeView, box: { x0: number; y0: number; x1: number; y1: number }, layerIds: readonly string[]): CircleHit[] {
    const found: CircleHit[] = []
    for (let li = this.layers.length - 1; li >= 0; li--) {
      const layer = this.layers[li]
      if (layer.spec.kind !== 'circles' || !layerIds.includes(layer.id)) continue
      for (const { item, vec } of layer.circles ?? []) {
        if (!view.faces(vec)) continue
        const { x, y } = view.projectVec(vec)
        const r = item.radius + (item.strokeWidth ?? 0)
        if (x + r < box.x0 || x - r > box.x1 || y + r < box.y0 || y - r > box.y1) continue
        found.push({ layerId: layer.id, item, x, y })
      }
    }
    return found
  }

  /** Labels placed in the last frame for `layerIds`, top layer first. */
  renderedLabels(view: GlobeView, layerIds: readonly string[]): LabelHit[] {
    const found: LabelHit[] = []
    for (let li = this.layers.length - 1; li >= 0; li--) {
      const layer = this.layers[li]
      if (layer.spec.kind !== 'labels' || !layerIds.includes(layer.id)) continue
      for (const { item, vec } of layer.placedLabels ?? []) {
        if (!view.faces(vec)) continue
        const { x, y } = view.projectVec(vec)
        found.push({ layerId: layer.id, item, x, y })
      }
    }
    return found
  }

  destroy(): void {
    for (const layer of this.layers) {
      if (layer.spec.kind === 'custom' && this.painter) layer.spec.onRemove?.(this.host as never, this.painter.gl)
      if (layer.gpu) this.painter?.release(layer.gpu)
    }
    for (const image of this.images.values()) image.onRemove?.()
    this.images.clear()
    this.texts?.destroy()
    this.icons?.destroy()
  }
}

function visibleAt(spec: { minZoom?: number; maxZoom?: number }, zoom: number): boolean {
  return (spec.minZoom === undefined || zoom >= spec.minZoom) && (spec.maxZoom === undefined || zoom < spec.maxZoom)
}

function indexCircles(items: readonly CircleItem[]): IndexedCircle[] {
  return items.map((item) => ({ item, vec: toVec(item.lngLat[0], item.lngLat[1]) }))
}

function indexLabels(items: readonly LabelItem[]): IndexedLabel[] {
  return items.map((item) => ({ item, vec: toVec(item.lngLat[0], item.lngLat[1]) }))
}

function indexSprites(items: readonly SpriteItem[]): IndexedSprite[] {
  return items.map((item) => ({ item, vec: toVec(item.lngLat[0], item.lngLat[1]) }))
}

function indexObstacles(items: readonly ObstacleItem[]): IndexedObstacle[] {
  return items.map((item) => ({ item, vec: toVec(item.lngLat[0], item.lngLat[1]) }))
}
