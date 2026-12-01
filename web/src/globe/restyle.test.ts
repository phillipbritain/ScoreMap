import type { LayerSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { notoSansRegular } from '../theme/globeFonts'
import { themeWith } from '../theme/testTheme'
import { theme as builtInTheme, type Theme } from '../theme/tokens'
import { gameLayers } from './gameLayers'
import { layerChanges } from './restyle'

const layersIn = (theme: Theme): LayerSpecification[] => {
  const { belowNames, belowGameNames } = gameLayers(theme, null)
  return [...belowNames, ...belowGameNames]
}

describe('layerChanges', () => {
  it('finds nothing to change between identical layers', () => {
    expect(layerChanges(layersIn(builtInTheme), layersIn(builtInTheme))).toEqual([])
  })

  it('sets just the paint properties that differ, on each layer that has them', () => {
    const wider = themeWith((draft) => {
      draft.cluster.outlineWidth = 3
    })
    expect(layerChanges(layersIn(builtInTheme), layersIn(wider))).toEqual([
      // A card cluster's outline is inside its size, so its footprint doesn't change.
      { layer: 'card-clusters', kind: 'paint', property: 'circle-radius', value: 5 },
      { layer: 'card-clusters', kind: 'paint', property: 'circle-stroke-width', value: 3 },
    ])
  })

  it('sets a layout property too, such as a cluster count’s font', () => {
    const regular = themeWith((draft) => {
      draft.cluster.count.font = notoSansRegular
    })
    const changes = layerChanges(layersIn(builtInTheme), layersIn(regular))
    expect(changes).toContainEqual({
      layer: 'card-cluster-counts',
      kind: 'layout',
      property: 'text-font',
      value: ['Noto Sans Regular'],
    })
    expect(changes.every((change) => change.kind === 'layout' && change.property === 'text-font')).toBe(true)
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
