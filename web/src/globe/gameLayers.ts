import type { LayerSpecification } from 'maplibre-gl'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { cardClusterFootprintLayerSpec, cardFootprintLayerSpec, smallPinFootprintLayerSpec } from './cardLayoutLayers'

/**
 * The map layers the globe adds over its map style for the games, from the bottom up: the cards',
 * small pins' and card clusters' footprints. They go just beneath the games' city names, over every
 * other name, so other names give way to them rather than go under them, while a game's city is
 * written in its spot whatever cards, pins and clusters are there, as cards are laid out around it.
 * What's seen of the games on the map, their trails, clusters and small pins, the globe draws itself
 * beneath the place names (see trailLayer and gatheringLayer).
 */
export function gameLayers(theme: Theme = defaultTheme): LayerSpecification[] {
  return [cardFootprintLayerSpec, smallPinFootprintLayerSpec, cardClusterFootprintLayerSpec(theme)]
}
