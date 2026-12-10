import type {
  GeoJSONSource,
  GeoJSONSourceSpecification,
  Map as MapLibreMap,
  LineLayerSpecification,
  StyleSpecification,
} from 'maplibre-gl'
import { theme as defaultTheme, zoomStops, type GlobeLine, type Theme } from '../theme/tokens'
import bordersUrl from './naturalEarth/borders.json?url'
import coastlinesUrl from './naturalEarth/coastlines.json?url'
import seaUrl from './naturalEarth/sea.json?url'
import {
  cityNameSource,
  cityNameSourceSpec,
  countryNameSource,
  countryNameSourceSpec,
  placeNameLayers,
  stateFullNameSource,
  stateFullNameSourceSpec,
  stateNameSource,
  stateNameSourceSpec,
} from './placeNames'
import stateLinesUrl from './stateLines.json?url'

/**
 * The globe's map, from Natural Earth (ADR-0041), made by `npm run natural-earth`
 * (scripts/naturalEarth.ts): the sea, its oceans and lakes; the oceans' coastlines; and the country
 * borders on land, the disputed ones marked `disputed`. Each a file of its own, fetched with the style.
 */
const seaSource = 'sea'
const coastlineSource = 'coastlines'
const borderSource = 'borders'
const fetched = (data: string): GeoJSONSourceSpecification => ({ type: 'geojson', data })

/**
 * State and province lines: the United States' and Canada's only, at every zoom (ADR-0026). These are
 * Natural Earth's, made by `npm run state-lines` (scripts/stateLines.ts), a file of their own rather than
 * built into the page, and fetched only once the globe is ready (see showStateLines), so they never
 * hold up the first view.
 */
export const stateLinesSource = 'state-lines'
export const stateLinesLayer = 'state-lines'

const stateLinesSourceSpec: GeoJSONSourceSpecification = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }

/** Fetches the state lines into the globe's style, which starts with none (see stateLinesSource). */
export function showStateLines(map: Pick<MapLibreMap, 'getSource'>): void {
  map.getSource<GeoJSONSource>(stateLinesSource)?.setData(stateLinesUrl)
}

/**
 * The globe's style in the theme's colors: land in the theme's globe surface, the sea (oceans and
 * lakes) in its sea color, and lines showing coastlines, country borders and state lines, with place
 * names (see placeNames). It names no tiles, sprite or font server: every icon the globe draws is its
 * own, and MapLibre draws the names in the page's own font (see GlobeFont).
 */
export function globeStyle(theme: Theme = defaultTheme): StyleSpecification {
  const { globe } = theme
  return {
    version: 8,
    // MapLibre's own atmosphere is lit from one side; the globe gets an even halo instead (globeGlow.ts).
    sky: { 'atmosphere-blend': 0 },
    sources: {
      [seaSource]: fetched(seaUrl),
      [coastlineSource]: fetched(coastlinesUrl),
      [borderSource]: fetched(bordersUrl),
      [stateLinesSource]: stateLinesSourceSpec,
      [countryNameSource]: countryNameSourceSpec,
      [stateFullNameSource]: stateFullNameSourceSpec,
      [cityNameSource]: cityNameSourceSpec,
      [stateNameSource]: stateNameSourceSpec,
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': globe.surface } },
      // The globe's own state lines (see stateLinesSource), under the sea, which hides where they run
      // over water (Natural Earth's go out across bays and lakes).
      { id: stateLinesLayer, type: 'line', source: stateLinesSource, paint: linePaint(globe.stateLines) },
      // The sea, oceans and lakes alike, so the land stands apart from it.
      { id: 'sea', type: 'fill', source: seaSource, paint: { 'fill-color': globe.sea, 'fill-antialias': false } },
      // Coastlines: the edges of the oceans. Lakes and rivers aren't outlined; at a distance they read
      // as clutter.
      { id: 'coastline', type: 'line', source: coastlineSource, paint: linePaint(globe.coastlines) },
      {
        id: 'country_borders',
        type: 'line',
        source: borderSource,
        filter: ['!', ['get', 'disputed']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: linePaint(globe.countryBorders),
      },
      {
        id: 'disputed_borders',
        type: 'line',
        source: borderSource,
        filter: ['get', 'disputed'],
        paint: { ...linePaint(globe.disputedBorders), 'line-dasharray': [...globe.disputedBorders.dash] },
      },
      ...placeNameLayers(theme),
    ],
  }
}

/** A line in the theme's color, at its widths as the map zooms, growing evenly from one to the next. */
function linePaint({ color, width }: GlobeLine): LineLayerSpecification['paint'] {
  const stops = zoomStops(width)
  return {
    'line-color': color,
    'line-width': stops.length === 1 ? stops[0][1] : ['interpolate', ['linear'], ['zoom'], ...stops.flat()],
  }
}
