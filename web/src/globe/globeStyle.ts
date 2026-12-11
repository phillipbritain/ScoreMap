import type { RendererMap } from './renderer/rendererMap'
import type { GeoJSONSourceSpecification, LineLayerSpecification, StyleSpecification } from './renderer/styleSpec'
import { theme as defaultTheme, zoomStops, type GlobeLine, type Theme } from '../theme/tokens'
import bordersUrl from './naturalEarth/borders.json?url'
import bordersMeshUrl from './naturalEarth/borders.mesh.bin?url'
import landUrl from './naturalEarth/land.json?url'
import landMeshUrl from './naturalEarth/land.mesh.bin?url'
import stateLinesUrl from './naturalEarth/stateLines.json?url'
import stateLinesMeshUrl from './naturalEarth/stateLines.mesh.bin?url'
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

/**
 * The globe's map, from Natural Earth (ADR-0041), made by `npm run natural-earth`
 * (scripts/naturalEarth.ts): the land, whose outlines are the coastlines, and the lakes, marked by
 * `kind`; and the country borders on land, the disputed ones marked `disputed`. Each a file of its own,
 * fetched with the style.
 */
const landSource = 'land'
const borderSource = 'borders'
const fetched = (data: string): GeoJSONSourceSpecification => ({ type: 'geojson', data })

/**
 * The meshes our renderer draws the map's fills and lines from in place of its GeoJSON files, by the
 * file each stands in for: built ahead of time by `npm run globe-meshes` (scripts/globeMeshes.ts).
 */
export const globeMeshFiles: Readonly<Record<string, string>> = {
  [landUrl]: landMeshUrl,
  [bordersUrl]: bordersMeshUrl,
  [stateLinesUrl]: stateLinesMeshUrl,
}

/**
 * State and province lines: the United States' and Canada's only, at every zoom (ADR-0026). These are
 * Natural Earth's, made with the map by `npm run natural-earth` and cut where they leave the land, a
 * file of their own rather than built into the page, and fetched only once the globe is ready (see
 * showStateLines), so they never hold up the first view.
 */
export const stateLinesSource = 'state-lines'
export const stateLinesLayer = 'state-lines'

const stateLinesSourceSpec: GeoJSONSourceSpecification = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }

/** Fetches the state lines into the globe's style, which starts with none (see stateLinesSource). */
export function showStateLines(map: Pick<RendererMap, 'getSource'>): void {
  map.getSource(stateLinesSource)?.setData(stateLinesUrl)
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
      [landSource]: fetched(landUrl),
      [borderSource]: fetched(bordersUrl),
      [stateLinesSource]: stateLinesSourceSpec,
      [countryNameSource]: countryNameSourceSpec,
      [stateFullNameSource]: stateFullNameSourceSpec,
      [cityNameSource]: cityNameSourceSpec,
      [stateNameSource]: stateNameSourceSpec,
    },
    layers: [
      // The sea is the globe itself, with the land on it.
      { id: 'background', type: 'background', paint: { 'background-color': globe.sea } },
      {
        id: 'land',
        type: 'fill',
        source: landSource,
        filter: ['==', ['get', 'kind'], 'land'],
        paint: { 'fill-color': globe.surface, 'fill-antialias': false },
      },
      // The globe's own state lines (see stateLinesSource), under the lakes they cross.
      { id: stateLinesLayer, type: 'line', source: stateLinesSource, paint: linePaint(globe.stateLines) },
      // Lakes, in the sea's color. They and rivers aren't outlined; at a distance they read as clutter.
      {
        id: 'lakes',
        type: 'fill',
        source: landSource,
        filter: ['==', ['get', 'kind'], 'lake'],
        paint: { 'fill-color': globe.sea, 'fill-antialias': false },
      },
      // Coastlines: the land's outlines, but where Antarctica is cut at the antimeridian and the South
      // Pole, whose coast is lines of its own.
      {
        id: 'coastline',
        type: 'line',
        source: landSource,
        filter: ['any', ['all', ['==', ['get', 'kind'], 'land'], ['!', ['has', 'cut']]], ['==', ['get', 'kind'], 'coast']],
        paint: linePaint(globe.coastlines),
      },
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
