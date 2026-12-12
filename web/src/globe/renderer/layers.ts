// The globe renderer's own layer API (ADR-0043): typed layers owned directly by the renderer,
// replacing MapLibre's style language, GeoJSON sources, filters, expressions and feature state.

import type { FeatureCollection } from 'geojson'
import type { RendererMap } from './rendererMap.ts'

/** A number, or one interpolated across zoom stops (linear when base is 1 or omitted, exponential otherwise). */
export type ZoomValue = number | { stops: readonly (readonly [number, number])[]; base?: number }

/** Evaluates a ZoomValue at `zoom`. */
export function atZoom(value: ZoomValue, zoom: number): number {
  if (typeof value === 'number') return value
  const { stops, base = 1 } = value
  if (stops.length === 0) return 0
  if (zoom <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) {
    const [z0, v0] = stops[i - 1]
    const [z1, v1] = stops[i]
    if (zoom > z1) continue
    const t = base === 1 ? (zoom - z0) / (z1 - z0) : (base ** (zoom - z0) - 1) / (base ** (z1 - z0) - 1)
    return v0 + (v1 - v0) * t
  }
  return stops[stops.length - 1][1]
}

/** A layer drawn from `minZoom` up to (not at) `maxZoom`. */
interface BaseLayer {
  id: string
  minZoom?: number
  maxZoom?: number
}

/** The sea disc behind the globe's land and lines. */
export interface SeaLayer extends BaseLayer {
  kind: 'sea'
  color: string
}

/** A filled polygon mesh built ahead of time (see meshes.ts). */
export interface FillLayer extends BaseLayer {
  kind: 'fill'
  meshUrl?: string
  filter?: (properties: Record<string, unknown>) => boolean
  color: string
}

/** A stroked line mesh built ahead of time (see meshes.ts). */
export interface LineLayer extends BaseLayer {
  kind: 'line'
  meshUrl?: string
  filter?: (properties: Record<string, unknown>) => boolean
  color: string
  width: ZoomValue
  dash?: readonly [number, number]
}

/** One circle drawn on the globe (venue clusters, card clusters, small pins, selected pin ring). */
export interface CircleItem {
  id?: string
  lngLat: readonly [number, number]
  radius: number
  color: string
  opacity?: number
  blur?: number
  strokeWidth?: number
  strokeColor?: string
  strokeOpacity?: number
  sortKey?: number
  data?: Record<string, unknown>
}

/** A layer of circles updated directly as typed items. */
export interface CirclesLayer extends BaseLayer {
  kind: 'circles'
  items?: readonly CircleItem[]
}

/** A circle drawn beside a label (a city's dot). */
export interface LabelDot {
  radius: number
  color: string
  haloColor: string
  haloWidth: number
}

/** One text label placed on the globe (place names, card cluster counts). */
export interface LabelItem {
  id?: string
  lngLat: readonly [number, number]
  text: string
  /** Minimum zoom at which this individual label shows (e.g. ranked country/state names). */
  minZoom?: number
  /** Lower rank is placed first. */
  rank?: number
  /** Overrides the layer's default text color. */
  color?: string
  /** Multiplies the label's opacity (default 1). */
  opacity?: number
  /** Optional circle dot drawn at the label's anchor point (e.g. a city dot). */
  dot?: LabelDot
  /** Overrides the layer's fadeNearHorizon for this label (e.g. games' cities stay whole). */
  fadeNearHorizon?: boolean
  data?: Record<string, unknown>
}

/** A layer of text labels, taking part in the collision pass in reverse layer order (top first). */
export interface LabelsLayer extends BaseLayer {
  kind: 'labels'
  items?: readonly LabelItem[]
  /** Optional URL to fetch a GeoJSON FeatureCollection from, converted by `mapFeatures`. */
  itemsUrl?: string
  mapFeatures?: (collection: FeatureCollection) => LabelItem[]
  font: { family: string; weight: number }
  size: ZoomValue
  color: string
  haloColor?: string
  haloWidth?: number
  letterSpacing?: number
  maxWidth?: number
  justify?: 'left' | 'center' | 'right'
  anchor?: 'center' | 'left' | 'right'
  /** Offset from the projected point, in ems of the shown text size. */
  offset?: readonly [number, number]
  uppercase?: boolean
  allowOverlap?: boolean
  ignorePlacement?: boolean
  /** Fades labels out near the globe's horizon (foreshortening 0.6 down to 0.4). */
  fadeNearHorizon?: boolean
}

/** An image drawn by a sprites layer, as RGBA pixels; animated ones update `data` when `render()` returns true. */
export interface SpriteImage {
  width: number
  height: number
  data: Uint8Array | Uint8ClampedArray
  pixelRatio?: number
  render?: () => boolean
  onRemove?: () => void
}

/** One sprite drawn on the globe (hot indicators on pins and card clusters). */
export interface SpriteItem {
  lngLat: readonly [number, number]
  image: string
  size?: number
  opacity?: number
  anchor?: 'center' | 'top' | 'bottom'
  offset?: readonly [number, number]
}

/** A layer of RGBA sprites drawn from images registered on the map. */
export interface SpritesLayer extends BaseLayer {
  kind: 'sprites'
  items?: readonly SpriteItem[]
  allowOverlap?: boolean
  ignorePlacement?: boolean
}

/** A screen-space box anchored to a place on the globe that lower-priority labels avoid (draws nothing). */
export interface ObstacleItem {
  lngLat: readonly [number, number]
  width: number
  height: number
  anchor?: 'center' | 'top' | 'bottom'
  /** Offset from the projected point, in CSS pixels. */
  offset?: readonly [number, number]
}

/** A layer of invisible avoidance boxes participating in the label collision pass (replaces blankImage footprints). */
export interface ObstaclesLayer extends BaseLayer {
  kind: 'obstacles'
  items?: readonly ObstacleItem[]
}

/** A layer drawn directly with WebGL2 in its turn among the scene's layers (trails, ADR-0010). */
export interface CustomLayer {
  id: string
  kind: 'custom'
  onAdd?(map: RendererMap, gl: WebGL2RenderingContext): void
  onRemove?(map: RendererMap, gl: WebGL2RenderingContext): void
  render(gl: WebGL2RenderingContext): void
}

export type GlobeLayer =
  | SeaLayer
  | FillLayer
  | LineLayer
  | CirclesLayer
  | LabelsLayer
  | SpritesLayer
  | ObstaclesLayer
  | CustomLayer

/** A circle matched by `hitCircles`. */
export interface CircleHit {
  layerId: string
  item: CircleItem
  x: number
  y: number
}

/** A label placed in the last frame, returned by `renderedLabels`. */
export interface LabelHit {
  layerId: string
  item: LabelItem
  x: number
  y: number
}

const colors = new Map<string, readonly [number, number, number, number]>()
let colorContext: CanvasRenderingContext2D | null = null

/** A CSS color as RGBA floats (0 to 1), as the page reads it. */
export function rgba(color: string | undefined): readonly [number, number, number, number] {
  const key = color ?? 'transparent'
  const known = colors.get(key)
  if (known) return known
  if (key === 'transparent') {
    const t: readonly [number, number, number, number] = [0, 0, 0, 0]
    colors.set(key, t)
    return t
  }
  colorContext ??= document.createElement('canvas').getContext('2d')!
  colorContext.fillStyle = '#000'
  colorContext.fillStyle = key
  const read = String(colorContext.fillStyle)
  let parsed: [number, number, number, number]
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(read)
  if (hex) parsed = [parseInt(hex[1], 16) / 255, parseInt(hex[2], 16) / 255, parseInt(hex[3], 16) / 255, 1]
  else {
    const [r = 0, g = 0, b = 0, a = 1] = (read.match(/[\d.]+/g) ?? []).map(Number)
    parsed = [r / 255, g / 255, b / 255, a]
  }
  colors.set(key, parsed)
  return parsed
}
