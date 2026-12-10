import type {
  GeoJSONSource,
  GeoJSONSourceSpecification,
  Map as MapLibreMap,
  LayerSpecification,
  LineLayerSpecification,
  StyleSpecification,
} from 'maplibre-gl'
import { theme as defaultTheme, zoomStops, type GlobeLine, type Theme } from '../theme/tokens'
import { cityNameSource, cityNameSourceSpec, placeNameLayers, stateNameSource, stateNameSourceSpec } from './placeNames'
import stateLinesUrl from './stateLines.json?url'

/** Free vector tiles with borders and place labels (ADR-0004). The globe keeps its data, not its look. */
export const baseStyleUrl = 'https://tiles.openfreemap.org/styles/liberty'

// Layers of the base style that the globe keeps.
const countryLines = 'boundary_2'
const disputedLines = 'boundary_disputed'

/**
 * State and province lines: the United States' and Canada's only, at every zoom (ADR-0026). The map's
 * own tiles carry every country's, with nothing saying whose, and none at all in their coarsest tiles
 * (zoom 0), which the globe shows zoomed all the way out and toward its edges. These are Natural
 * Earth's, made by `npm run state-lines` (scripts/stateLines.ts), a file of their own rather than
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
 * The globe's look, made from the base style in the theme's colors: land in the theme's globe surface,
 * the sea (oceans and lakes) in its sea color, and lines showing coastlines, country borders and state
 * lines, with place names (see placeNames). The base style's sprite (its icons) is left out: every icon
 * the globe draws is its own, so MapLibre needn't fetch it.
 */
export function globeStyle(base: StyleSpecification, theme: Theme = defaultTheme): StyleSpecification {
  const { globe } = theme
  const byId = new Map(base.layers.map((layer) => [layer.id, layer]))
  const layer = (id: string) => {
    const found = byId.get(id)
    if (!found) throw new Error(`The base map style has no layer "${id}"`)
    return found
  }
  const restyled = (id: string, changes: Partial<LayerSpecification>): LayerSpecification =>
    ({ ...layer(id), ...changes }) as LayerSpecification
  const { sprite: _sprite, ...unsprited } = base

  return {
    ...unsprited,
    // MapLibre's own atmosphere is lit from one side; the globe gets an even halo instead (globeGlow.ts).
    sky: { 'atmosphere-blend': 0 },
    sources: {
      ...base.sources,
      [stateLinesSource]: stateLinesSourceSpec,
      [cityNameSource]: cityNameSourceSpec,
      [stateNameSource]: stateNameSourceSpec,
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': globe.surface } },
      // The globe's own state lines (see stateLinesSource), in place of the base style's (boundary_3).
      // Under the sea, which hides where they run over water (Natural Earth's go out across bays and lakes).
      { id: stateLinesLayer, type: 'line', source: stateLinesSource, paint: linePaint(globe.stateLines) },
      // The sea, oceans and lakes alike, so the land stands apart from it.
      {
        id: 'sea',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        filter: ['in', ['get', 'class'], ['literal', ['ocean', 'lake']]],
        paint: { 'fill-color': globe.sea, 'fill-antialias': false },
      },
      // Coastlines: the edges of the sea. Lakes and rivers aren't outlined; at a distance they read
      // as clutter.
      {
        id: 'coastline',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'water',
        filter: ['==', ['get', 'class'], 'ocean'],
        paint: linePaint(globe.coastlines),
      },
      restyled(countryLines, { paint: linePaint(globe.countryBorders) }),
      restyled(disputedLines, { paint: { ...linePaint(globe.disputedBorders), 'line-dasharray': [...globe.disputedBorders.dash] } }),
      ...placeNameLayers(base, theme),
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
