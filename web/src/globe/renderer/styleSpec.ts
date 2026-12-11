// The globe's style as the app writes it: sources, layers, filters and expressions in MapLibre's
// style language, but only the part our renderer draws (ADR-0042, "How it lands"), so a property,
// layer type or expression it doesn't draw is a type error rather than something that's quietly
// missing from it. MapLibre reads the same values on its path.
//
// A few properties MapLibre draws and our renderer leaves out, until the switch, are kept so its path
// looks as it did; each says so.

import type { FeatureCollection, Feature, Geometry } from 'geojson'
import type { RendererMap } from './rendererMap.ts'

/** A value read from a feature, its state or the zoom: the expressions our renderer evaluates (see expressions.ts). */
export type ExpressionSpecification =
  | ['get', string]
  | ['has', string]
  | ['feature-state', string]
  | ['zoom']
  | ['literal', unknown]
  | ['!', ExpressionInput]
  | ['==' | '!=' | '>=' | '<=' | '>' | '<', ExpressionInput, ExpressionInput]
  | ['all' | 'any', ...ExpressionInput[]]
  | ['to-string', ExpressionInput]
  | ['boolean', ExpressionInput, ...ExpressionInput[]]
  | ['coalesce', ...ExpressionInput[]]
  | ['case', ...ExpressionInput[]]
  | ['match', ExpressionInput, ...(ExpressionInput | readonly (string | number)[])[]]
  | ['*' | '+', ...ExpressionInput[]]
  | ['/', ExpressionInput, ExpressionInput]
  | ['-', ExpressionInput]
  | ['-', ExpressionInput, ExpressionInput]
  | ['interpolate', ['linear'] | ['exponential', number], ExpressionInput, ...ExpressionInput[]]

/** An expression's argument: a constant, or another expression. */
export type ExpressionInput = ExpressionSpecification | string | number | boolean

/** Which features a layer draws. */
export type FilterSpecification = ExpressionSpecification | boolean

/** A property's value: a constant, or an expression giving one for each feature (or zoom). */
export type DataDrivenPropertyValueSpecification<T> = T | ExpressionSpecification

type Value<T> = DataDrivenPropertyValueSpecification<T>

/** A source: GeoJSON, given in full or as the address to fetch it from. */
export interface GeoJSONSourceSpecification {
  type: 'geojson'
  data: FeatureCollection | Feature | string
  /** The property each feature's id is taken from, for feature state, in place of the feature's own id. */
  promoteId?: string
}

/** What every layer has: drawn from `minzoom` up to (not at) `maxzoom`. */
interface Layer<Type extends string> {
  id: string
  type: Type
  minzoom?: number
  maxzoom?: number
}

/** A layer drawing a source's features, those `filter` passes. */
interface SourceLayer<Type extends string> extends Layer<Type> {
  source: string
  filter?: FilterSpecification
}

export interface BackgroundLayerSpecification extends Layer<'background'> {
  layout?: never
  paint?: { 'background-color'?: string }
}

export interface FillLayerSpecification extends SourceLayer<'fill'> {
  layout?: never
  paint?: {
    'fill-color'?: Value<string>
    /** Off: our renderer never antialiases a fill's edge, as MapLibre doesn't with this. */
    'fill-antialias'?: false
  }
}

export interface LineLayerSpecification extends SourceLayer<'line'> {
  layout?: {
    /** MapLibre's path only, until the switch: our renderer's lines have no caps or joins of their own. */
    'line-cap'?: 'round'
    /** MapLibre's path only, as `line-cap`. */
    'line-join'?: 'round'
  }
  paint?: {
    'line-color'?: Value<string>
    'line-width'?: Value<number>
    'line-dasharray'?: [number, number]
  }
}

export interface CircleLayerSpecification extends SourceLayer<'circle'> {
  layout?: { 'circle-sort-key'?: Value<number> }
  paint?: {
    'circle-radius'?: Value<number>
    'circle-color'?: Value<string>
    'circle-opacity'?: Value<number>
    'circle-blur'?: Value<number>
    'circle-stroke-width'?: Value<number>
    'circle-stroke-color'?: Value<string>
    'circle-stroke-opacity'?: Value<number>
  }
}

export interface SymbolLayerSpecification extends SourceLayer<'symbol'> {
  layout?: {
    'symbol-sort-key'?: Value<number>
    'icon-image'?: Value<string>
    'icon-size'?: Value<number>
    'icon-offset'?: Value<[number, number]>
    'icon-anchor'?: 'center' | 'top' | 'bottom'
    'icon-allow-overlap'?: boolean
    'icon-ignore-placement'?: boolean
    'text-field'?: Value<string>
    'text-font'?: string[]
    'text-size'?: Value<number>
    'text-transform'?: 'none' | 'uppercase'
    'text-letter-spacing'?: Value<number>
    'text-max-width'?: Value<number>
    'text-justify'?: 'left' | 'center' | 'right'
    'text-anchor'?: 'center' | 'left' | 'right'
    'text-offset'?: Value<[number, number]>
    'text-allow-overlap'?: boolean
    'text-ignore-placement'?: boolean
  }
  paint?: {
    'icon-opacity'?: Value<number>
    'icon-color'?: Value<string>
    'icon-halo-color'?: Value<string>
    'icon-halo-width'?: Value<number>
    'text-opacity'?: Value<number>
    'text-color'?: Value<string>
    'text-halo-color'?: Value<string>
    'text-halo-width'?: Value<number>
    /** MapLibre's path only, until the switch: our renderer draws a name's halo with no blur. */
    'text-halo-blur'?: number
  }
}

/** A layer drawn from the style's own sources. */
export type LayerSpecification =
  | BackgroundLayerSpecification
  | FillLayerSpecification
  | LineLayerSpecification
  | CircleLayerSpecification
  | SymbolLayerSpecification

/**
 * A layer the app draws itself, with WebGL, in its turn among the style's layers (the trails, ADR-0010):
 * given the map and its WebGL2 context when added and removed, and drawing into it each frame.
 */
export interface CustomLayerInterface {
  id: string
  type: 'custom'
  renderingMode?: '2d'
  onAdd?(map: RendererMap, gl: WebGL2RenderingContext): void
  onRemove?(map: RendererMap, gl: WebGL2RenderingContext): void
  render(gl: WebGL2RenderingContext): void
}

/** The globe's style: its sources and layers, from the bottom up. */
export interface StyleSpecification {
  version: 8
  sources: Record<string, GeoJSONSourceSpecification>
  layers: LayerSpecification[]
  /** MapLibre's path only: its atmosphere off, as our renderer draws none (the glow is the page's, globeGlow.ts). */
  sky?: { 'atmosphere-blend': 0 }
  /** As RendererMap.setProjection. */
  projection?: ProjectionSpecification
}

/**
 * How the map is projected. Our renderer draws a globe whatever this says, as the app never zooms in
 * far enough for MapLibre's to flatten (ADR-0040).
 */
export interface ProjectionSpecification {
  type: 'globe' | 'mercator' | ExpressionSpecification
}

/**
 * An image the style draws as an icon, as RGBA pixels. An animated one draws its next frame into
 * `data` when `render` says it changed.
 */
export interface StyleImageInterface {
  width: number
  height: number
  data: Uint8Array | Uint8ClampedArray
  render?: () => boolean
  onRemove?: () => void
}

/** A feature of a source, as the map gives it back (see RendererMap.querySourceFeatures). */
export interface GeoJSONFeature {
  type: 'Feature'
  id?: string | number
  geometry: Geometry
  properties: Record<string, unknown>
}

/** A feature drawn on screen, with the layer and source it was drawn from (see RendererMap.queryRenderedFeatures). */
export interface MapGeoJSONFeature extends GeoJSONFeature {
  layer: { id: string }
  source: string
}
