import type { RendererMap } from './renderer/rendererMap'
import type { CircleLayerSpecification, CustomLayerInterface, ExpressionSpecification, GeoJSONSourceSpecification, LayerSpecification, SymbolLayerSpecification } from './renderer/styleSpec'
import { accentColor } from '../settings/gameColor'
import { textFont } from '../theme/globeFonts'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { addBlankImage } from './blankImage'
import { hotIndicatorImage } from './hotIndicator'
import { smallPinReach } from './panelClearance'
import { byStatus, smallPinWidth } from './statusLook'

/** The GeoJSON source holding the globe's venue clusters, card clusters, small pins and footprints. */
export const cardLayoutSource = 'card-layout'

const cardLayoutSourceSpec: GeoJSONSourceSpecification = {
  type: 'geojson',
  data: { type: 'FeatureCollection', features: [] },
}

const kindIs = (kind: string): ['==', ['get', string], string] => ['==', ['get', 'kind'], kind]

/** Layer ids for interactive hits and selection updates on the `card-layout` source. */
export const cardClusterLayer = 'card-clusters'
export const smallPinLayer = 'pins'
export const selectedPinLayer = 'pin-selected'

/** The first of the game layers, which the trail layer goes beneath (ADR-0010). */
const overTrails = 'venue-cluster-rings'

/**
 * The color a cluster's games share (card clusters and venue clusters alike), kept on
 * the cluster's feature as a key (see sharedColorKey) that clusterColor turns into a color by the
 * theme: the shared game color, or `mixed` when its games' colors differ.
 */
export const sharedColorProperty = 'sharedColor'
/** The shared color key of games whose colors differ. */
export const mixedColors = 'mixed'
/** The property a cluster drawn in Past events has, so it doesn't fade by its status. */
export const undimmedProperty = 'undimmed'

/** The shared color key of a group of games, each with its game color (see gameColor). */
export function sharedColorKey(games: readonly { color: string }[]): string {
  const colors = new Set(games.map((game) => game.color))
  return colors.size === 1 ? [...colors][0] : mixedColors
}

/**
 * A cluster's color, from its shared color key: the color its games share, or the theme's accent
 * when they're of different colors, so a cluster's color never misleads.
 */
function clusterColor(theme: Theme = defaultTheme): ExpressionSpecification {
  return ['match', ['get', sharedColorProperty], mixedColors, accentColor(theme), ['to-string', ['get', sharedColorProperty]]]
}

/** A card cluster's opacity: by the status it shows as, but whole in Past events (see cardLayoutDrawing). */
function clusterOpacity(theme: Theme): ExpressionSpecification {
  return ['case', ['==', ['get', undimmedProperty], true], 1, byStatus(theme, (look) => look.clusterOpacity)]
}

/** How far a card cluster reaches from its middle, outline and all (see the theme's cluster). */
export const cardClusterReach = (theme: Theme = defaultTheme): number => theme.cluster.radius

/** A small pin's game's color (see gameColor). */
const gameColor: ExpressionSpecification = ['get', 'color']

/** Matches only the selected game's small pin (nothing when no game is selected). */
function selectedPinFilter(gameId: string | null): ExpressionSpecification {
  return ['==', ['get', 'gameId'], gameId ?? '']
}

/**
 * An invisible stand-in for each score card with room, where it is, moved or not: score cards are
 * page elements the map can't see, so these give place names something to avoid.
 */
export const cardFootprint = { image: 'card-footprint', width: 78, height: 50 }

/**
 * The image of a card cluster's footprint, scaled to the cluster's size: one size whatever the
 * theme, so it needn't change with it.
 */
export const clusterFootprint = { image: 'cluster-footprint', size: 32 }

const pinFootprintImage = 'pin-footprint'

/**
 * Invisible stand-ins for the small pins, as far across as the widest small pin shows (see
 * smallPinWidth), with a pixel's margin each side. Circle layers take no part in label placement, so
 * these give place names something to avoid. Footprints draw nothing.
 */
function pinFootprint(theme: Theme = defaultTheme): { image: string; size: number } {
  return { image: pinFootprintImage, size: smallPinWidth(theme) + 2 }
}

/** The layers the globe adds over its map style for the games, each from the bottom up. */
export interface GameLayers {
  /**
   * Venue clusters, card clusters, small pins of games with no room for a card, and the selected
   * small pin's ring: beneath the place names, so a pin never hides a city's name and names draw
   * over trails (ADR-0010).
   */
  belowNames: LayerSpecification[]
  /**
   * The cards', small pins' and card clusters' footprints: just beneath the games' city names, over
   * every other name, so other names give way to them rather than go under them, while a game's city
   * is written in its spot whatever cards, pins and clusters are there, as cards are laid out around it.
   */
  belowGameNames: LayerSpecification[]
}

/**
 * All the map's layers on the `card-layout` source, from the bottom up: venue clusters, card clusters,
 * small pins, the selected small pin's ring, and footprints for cards, small pins and card clusters.
 * The trails are drawn by the trail layer (see trailLayer), which mountGameLayers adds beneath overTrails.
 */
export function gameLayers(theme: Theme = defaultTheme, selectedGameId: string | null = null): GameLayers {
  const { cluster } = theme
  const { venue } = theme.trail
  const clusterPaint = clusterColor(theme)
  // The cluster's wider disc needs the same span outside its edge as the small pin's glow.
  const glowRadius = byStatus(theme, ({ glow, core }) =>
    glow.radius === 0 ? 0 : Math.max(0, glow.radius + cluster.radius - core.radius - core.ring))
  const smallPinFilter = kindIs('smallPin')

  const belowNames: (CircleLayerSpecification | SymbolLayerSpecification)[] = [
    {
      // A venue cluster's ring, beneath its dot, as the trail layer draws a venue dot's.
      id: overTrails,
      type: 'circle',
      source: cardLayoutSource,
      filter: kindIs('venueCluster'),
      paint: {
        'circle-radius': venue.ring.radius,
        'circle-opacity': 0,
        'circle-stroke-width': venue.ring.width,
        'circle-stroke-color': ['get', 'color'],
      },
    },
    {
      id: 'venue-clusters',
      type: 'circle',
      source: cardLayoutSource,
      filter: kindIs('venueCluster'),
      paint: { 'circle-radius': venue.radius, 'circle-color': ['get', 'color'] },
    },
    {
      id: 'card-cluster-glows',
      type: 'circle',
      source: cardLayoutSource,
      filter: kindIs('cardCluster'),
      paint: {
        'circle-radius': glowRadius,
        'circle-color': clusterPaint,
        'circle-blur': 1,
        'circle-opacity': byStatus(theme, (look) => look.glow.opacity * cluster.glowOpacity),
      },
    },
    {
      id: 'card-cluster-hot-indicator',
      type: 'symbol',
      source: cardLayoutSource,
      filter: ['all', kindIs('cardCluster'), ['==', ['get', 'hotIndicator'], true]],
      layout: {
        'icon-image': hotIndicatorImage(theme, theme.cluster.hotIndicator, cluster.radius),
        'icon-anchor': 'center',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': clusterOpacity(theme) },
    },
    {
      id: cardClusterLayer,
      type: 'circle',
      source: cardLayoutSource,
      filter: kindIs('cardCluster'),
      paint: {
        // As wide as cardClusterReach, outline and all: the stroke is drawn outside the radius.
        'circle-radius': cardClusterReach(theme) - cluster.outlineWidth,
        'circle-color': clusterPaint,
        'circle-opacity': clusterOpacity(theme),
        'circle-stroke-width': cluster.outlineWidth,
        'circle-stroke-color': clusterPaint,
        'circle-stroke-opacity': clusterOpacity(theme),
      },
    },
    {
      id: 'card-cluster-counts',
      type: 'symbol',
      source: cardLayoutSource,
      filter: kindIs('cardCluster'),
      layout: {
        'text-field': ['to-string', ['get', 'count']],
        'text-font': textFont(cluster.count.font),
        'text-size': cluster.count.size,
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': cluster.count.color ?? clusterPaint,
        'text-opacity': 1,
      },
    },
    {
      id: 'pin-glows',
      type: 'circle',
      source: cardLayoutSource,
      filter: smallPinFilter,
      paint: {
        'circle-radius': byStatus(theme, (look) => look.glow.radius),
        'circle-color': gameColor,
        'circle-blur': 1,
        'circle-opacity': byStatus(theme, (look) => look.glow.opacity),
      },
    },
    {
      id: 'pin-hot-indicator',
      type: 'symbol',
      source: cardLayoutSource,
      filter: ['all', smallPinFilter, ['==', ['get', 'hotIndicator'], true]],
      layout: {
        'icon-image': byStatus(theme, (look) => hotIndicatorImage(theme, theme.pin.hotIndicator, look.core.radius + look.core.ring)),
        'icon-anchor': 'center',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
    {
      id: smallPinLayer,
      type: 'circle',
      source: cardLayoutSource,
      filter: smallPinFilter,
      layout: { 'circle-sort-key': byStatus(theme, (look) => look.stacking) },
      paint: {
        'circle-radius': byStatus(theme, (look) => look.core.radius),
        'circle-color': byStatus(theme, (look) => look.core.color ?? gameColor),
        'circle-opacity': byStatus(theme, (look) => look.core.opacity),
        'circle-stroke-width': byStatus(theme, (look) => look.core.ring),
        'circle-stroke-color': gameColor,
      },
    },
    {
      id: selectedPinLayer,
      type: 'circle',
      source: cardLayoutSource,
      filter: selectedPinFilter(selectedGameId),
      paint: {
        'circle-radius': smallPinReach - theme.selection.width,
        'circle-color': 'transparent',
        'circle-stroke-width': theme.selection.width,
        'circle-stroke-color': theme.selection.color,
      },
    },
  ]

  const clusterFootprintDiameter = 2 * cardClusterReach(theme) + 2
  const belowGameNames: SymbolLayerSpecification[] = [
    {
      id: 'card-footprints',
      type: 'symbol',
      source: cardLayoutSource,
      filter: kindIs('footprint'),
      layout: {
        'icon-image': cardFootprint.image,
        'icon-anchor': 'bottom',
        // Its offset from its card's venue, in pixels, whichever way the globe turns.
        'icon-offset': ['get', 'offset'],
        // Always placed, whatever else is there, and still keeps names out.
        'icon-allow-overlap': true,
      },
      paint: { 'icon-opacity': 0 },
    },
    {
      id: 'pin-footprints',
      type: 'symbol',
      source: cardLayoutSource,
      filter: smallPinFilter,
      layout: { 'icon-image': pinFootprintImage, 'icon-allow-overlap': true },
      paint: { 'icon-opacity': 0 },
    },
    {
      id: 'card-cluster-footprints',
      type: 'symbol',
      source: cardLayoutSource,
      filter: kindIs('cardCluster'),
      layout: {
        'icon-image': clusterFootprint.image,
        'icon-size': ['/', clusterFootprintDiameter, clusterFootprint.size],
        'icon-allow-overlap': true,
      },
      paint: { 'icon-opacity': 0 },
    },
  ]

  return { belowNames, belowGameNames }
}

/**
 * Mounts the `card-layout` source, its blank footprint images, its game layers, and the trail layer
 * (beneath the venue and card clusters, per ADR-0010) onto a freshly loaded map style.
 */
export function mountGameLayers(
  map: RendererMap,
  theme: Theme,
  selectedGameId: string | null,
  trails: CustomLayerInterface,
  beforeNames: string | undefined,
  beforeGameNames: string,
): void {
  map.addSource(cardLayoutSource, cardLayoutSourceSpec)
  addBlankImage(map, cardFootprint.image, cardFootprint.width, cardFootprint.height)
  addBlankImage(map, clusterFootprint.image, clusterFootprint.size, clusterFootprint.size)
  const smallPin = pinFootprint(theme)
  addBlankImage(map, smallPin.image, smallPin.size, smallPin.size)
  const layers = gameLayers(theme, selectedGameId)
  for (const layer of layers.belowNames) map.addLayer(layer, beforeNames)
  // Beneath the venue clusters and card clusters, as their trails end at them (ADR-0010).
  map.addLayer(trails, overTrails)
  for (const layer of layers.belowGameNames) map.addLayer(layer, beforeGameNames)
}

/** Rings this game's small pin on the map, if it shows as one, or none. */
export function setSelectedSmallPin(map: RendererMap, gameId: string | null): void {
  if (map.getLayer(selectedPinLayer)) map.setFilter(selectedPinLayer, selectedPinFilter(gameId))
}
