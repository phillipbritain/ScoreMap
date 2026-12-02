import type { LayerSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { themeWith } from '../theme/testTheme'
import { theme as builtInTheme } from '../theme/tokens'
import { gameLayers } from './gameLayers'
import { layerChanges } from './restyle'

/** A circle layer and a symbol layer, as given. */
const layers = ({ radius = 4, width = 1, font = 'Noto Sans Bold' } = {}): LayerSpecification[] => [
  { id: 'dots', type: 'circle', source: 's', paint: { 'circle-radius': radius, 'circle-stroke-width': width, 'circle-color': '#ffffff' } },
  { id: 'names', type: 'symbol', source: 's', layout: { 'text-field': ['get', 'name'], 'text-font': [font] } },
]

describe('layerChanges', () => {
  it('finds nothing to change between identical layers', () => {
    expect(layerChanges(layers(), layers())).toEqual([])
    expect(layerChanges(gameLayers(builtInTheme), gameLayers(builtInTheme))).toEqual([])
  })

  it('sets just the paint properties that differ, on each layer that has them', () => {
    expect(layerChanges(layers(), layers({ radius: 5, width: 3 }))).toEqual([
      { layer: 'dots', kind: 'paint', property: 'circle-radius', value: 5 },
      { layer: 'dots', kind: 'paint', property: 'circle-stroke-width', value: 3 },
    ])
  })

  it('sets a layout property too, such as a card cluster footprint’s size', () => {
    expect(layerChanges(layers(), layers({ font: 'Noto Sans Regular' }))).toEqual([{ layer: 'names', kind: 'layout', property: 'text-font', value: ['Noto Sans Regular'] }])
    const wider = themeWith((draft) => {
      draft.cluster.radius = 10
    })
    expect(layerChanges(gameLayers(builtInTheme), gameLayers(wider))).toEqual([
      { layer: 'card-cluster-footprints', kind: 'layout', property: 'icon-size', value: ['/', 22, 32] },
    ])
  })

  it('sets a property the new look leaves out back to its default', () => {
    const before: LayerSpecification[] = [{ id: 'a', type: 'background', paint: { 'background-opacity': 0.5 } }]
    const after: LayerSpecification[] = [{ id: 'a', type: 'background', paint: {} }]
    expect(layerChanges(before, after)).toEqual([{ layer: 'a', kind: 'paint', property: 'background-opacity', value: undefined }])
  })

  it('leaves out layers not in both looks', () => {
    const before: LayerSpecification[] = [{ id: 'a', type: 'background', paint: { 'background-color': '#000000' } }]
    const after: LayerSpecification[] = [{ id: 'b', type: 'background', paint: { 'background-color': '#ffffff' } }]
    expect(layerChanges(before, after)).toEqual([])
  })
})
