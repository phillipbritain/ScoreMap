import type { SymbolLayerSpecification } from 'maplibre-gl'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { smallPinWidth } from './statusLook'

/**
 * Invisible stand-ins for the small pins, as far across as the widest small pin shows (see
 * smallPinWidth), with a pixel's margin each side. The small pins are drawn on screen by the gathering
 * layer (see gatheringLayer), which takes no part in label placement, so these give place names
 * something to avoid: a name that would fall under a pin moves to another side of its dot (see
 * placeNames' city names), or is left out if no side is free. Score cards have theirs too (see
 * cardLayoutLayers' cardFootprint), and card clusters theirs (see clusterFootprintLayout). Footprints
 * draw nothing.
 */
export function pinFootprint(theme: Theme = defaultTheme): { image: string; size: number } {
  return { image: pinFootprintImage, size: smallPinWidth(theme) + 2 }
}

/**
 * The image of a card cluster's footprint, scaled to the cluster's size (see clusterFootprintLayout):
 * one size whatever the theme, so it needn't change with it.
 */
export const clusterFootprint = { image: 'cluster-footprint', size: 32 }

/**
 * An invisible stand-in for a card cluster, disc and outline with a pixel's margin each side,
 * `diameter` pixels across, placed whatever else is there. On top of every name, so city names keep clear of clusters, keeping their circles and
 * counts readable: a city's name moves to another side of its dot, or is left out if no side is free,
 * but a game's city is still named below its dot if no side is free (see placeNames' city names).
 */
export function clusterFootprintLayout(diameter: number): SymbolLayerSpecification['layout'] {
  return {
    'icon-image': clusterFootprint.image,
    'icon-size': ['/', diameter, clusterFootprint.size],
    'icon-allow-overlap': true,
  }
}

/** How far across a cluster's footprint is for clusters that reach this far (see clusterFootprintLayout). */
export const clusterFootprintAcross = (reach: number): number => 2 * reach + 2

export const pinFootprintImage = 'pin-footprint'
