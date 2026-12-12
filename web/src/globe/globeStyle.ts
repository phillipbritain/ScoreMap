import type { GlobeLayer, ZoomValue } from './renderer/layers'
import type { RendererMap } from './renderer/rendererMap'
import { theme as defaultTheme, zoomStops, type GlobeLine, type Theme } from '../theme/tokens'
import bordersMeshUrl from './naturalEarth/borders.mesh.bin?url'
import landMeshUrl from './naturalEarth/land.mesh.bin?url'
import stateLinesMeshUrl from './naturalEarth/stateLines.mesh.bin?url'
import { placeNameLayers } from './placeNames'

/**
 * State and province lines: the United States' and Canada's only, at every zoom (ADR-0026). These
 * are Natural Earth's, built ahead of time into a mesh file and fetched only once the globe is ready
 * (see showStateLines), so they never hold up the first view.
 */
export const stateLinesLayer = 'state-lines'

/** Fetches the state lines into the globe, which starts with none (see stateLinesLayer). */
export function showStateLines(map: Pick<RendererMap, 'setMeshUrl'>): void {
  map.setMeshUrl(stateLinesLayer, stateLinesMeshUrl)
}

/**
 * The globe's base layers in the theme's colors (ADR-0043): the sea, land, state lines, lakes,
 * coastlines, country borders, disputed borders, and place names (see placeNames).
 */
export function globeLayers(theme: Theme = defaultTheme): GlobeLayer[] {
  const { globe } = theme
  return [
    // The sea is the globe itself, with the land on it.
    { id: 'background', kind: 'sea', color: globe.sea },
    {
      id: 'land',
      kind: 'fill',
      meshUrl: landMeshUrl,
      filter: (p) => p.kind === 'land',
      color: globe.surface,
    },
    // State lines, under the lakes they cross; mesh loaded once the globe is ready.
    {
      id: stateLinesLayer,
      kind: 'line',
      color: globe.stateLines.color,
      width: lineWidth(globe.stateLines),
    },
    // Lakes, in the sea's color.
    {
      id: 'lakes',
      kind: 'fill',
      meshUrl: landMeshUrl,
      filter: (p) => p.kind === 'lake',
      color: globe.sea,
    },
    // Coastlines: the land's outlines, excluding Antarctica's antimeridian/South Pole cut.
    {
      id: 'coastline',
      kind: 'line',
      meshUrl: landMeshUrl,
      filter: (p) => (p.kind === 'land' && p.cut === undefined) || p.kind === 'coast',
      color: globe.coastlines.color,
      width: lineWidth(globe.coastlines),
    },
    {
      id: 'country_borders',
      kind: 'line',
      meshUrl: bordersMeshUrl,
      filter: (p) => !p.disputed,
      color: globe.countryBorders.color,
      width: lineWidth(globe.countryBorders),
    },
    {
      id: 'disputed_borders',
      kind: 'line',
      meshUrl: bordersMeshUrl,
      filter: (p) => Boolean(p.disputed),
      color: globe.disputedBorders.color,
      width: lineWidth(globe.disputedBorders),
      dash: [...globe.disputedBorders.dash],
    },
    ...placeNameLayers(theme),
  ]
}

/** A line's width across zooms, growing linearly between stops. */
function lineWidth({ width }: GlobeLine): ZoomValue {
  const stops = zoomStops(width)
  return stops.length === 1 ? stops[0][1] : { stops, base: 1 }
}
