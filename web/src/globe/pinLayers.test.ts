import { createExpression, type ExpressionSpecification } from '@maplibre/maplibre-gl-style-spec'
import type { SymbolLayerSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { themeWith } from '../theme/testTheme'
import type { Theme } from '../theme/tokens'
import { cardClusterFootprintLayerSpec } from './cardLayoutLayers'
import { clusterFootprint } from './pinLayers'

/** What a style expression gives for a feature with these properties, as MapLibre works it out. */
function evaluate(value: unknown, properties: Record<string, unknown>): unknown {
  const parsed = createExpression(value as ExpressionSpecification, 'test')
  if (parsed.result !== 'success') throw new Error(parsed.value.map((e) => e.message).join('; '))
  return parsed.value.evaluate({ zoom: 0 } as never, { type: 'Point', properties } as never)
}

/** The built-in theme, with clusters in sizes of their own. */
function sizedTheme(): Theme {
  return themeWith((draft) => {
    draft.cluster.radius = 14
    draft.cluster.outlineWidth = 2
  })
}

describe("clusters' footprints", () => {
  // In sizedTheme, a card cluster reaches 14 pixels, outline and all.
  const across = (layer: SymbolLayerSpecification, properties: Record<string, unknown>) =>
    (evaluate(layer.layout!['icon-size'], properties) as number) * clusterFootprint.size

  it('cover a card cluster, disc and outline, with a pixel to spare each side, whatever its count', () => {
    const layer = cardClusterFootprintLayerSpec(sizedTheme())
    for (const count of [2, 30]) expect(across(layer, { kind: 'cardCluster', count })).toBe(30)
  })

  it('are placed whatever else is there, to keep names off every cluster, and draw nothing', () => {
    const layer = cardClusterFootprintLayerSpec(sizedTheme())
    expect(layer.layout!['icon-allow-overlap']).toBe(true)
    expect(layer.layout!['icon-ignore-placement']).toBeUndefined()
    expect(layer.paint!['icon-opacity']).toBe(0)
  })
})
