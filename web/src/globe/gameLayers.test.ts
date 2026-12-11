import { createExpression, type ExpressionSpecification } from '@maplibre/maplibre-gl-style-spec'
import type { LayerSpecification, SymbolLayerSpecification } from './renderer/styleSpec'
import { describe, expect, it } from 'vitest'
import type { GameStatus } from '../games/game'
import { openSansRegular } from '../theme/globeFonts'
import { themeWith } from '../theme/testTheme'
import type { Theme } from '../theme/tokens'
import type { CardLayout } from './cardLayout'
import { cardLayoutDrawing } from './cardLayoutLayers'
import {
  cardClusterLayer,
  clusterFootprint,
  gameLayers,
  selectedPinLayer,
  smallPinLayer,
} from './gameLayers'
import { smallPinReach } from './panelClearance'

/** All game layers for this theme and selected game. */
function allLayers(theme: Theme, selectedGameId: string | null = null): LayerSpecification[] {
  const { belowNames, belowGameNames } = gameLayers(theme, selectedGameId)
  return [...belowNames, ...belowGameNames]
}

/** The built-in theme, with cluster counts in another font and size. */
function testTheme(): Theme {
  return themeWith((draft) => {
    draft.cluster.count = { font: openSansRegular, size: 16, color: draft.cluster.count.color }
  })
}

const countLayout = (layers: readonly LayerSpecification[], id: string) =>
  (layers.find((l) => l.id === id) as SymbolLayerSpecification).layout

/** What a style expression gives for a feature with these properties, as MapLibre works it out. */
function evaluate(value: unknown, properties: Record<string, unknown>): unknown {
  const parsed = createExpression(value as ExpressionSpecification, 'test')
  if (parsed.result !== 'success') throw new Error(parsed.value.map((e) => e.message).join('; '))
  return parsed.value.evaluate({ zoom: 0 } as never, { type: 'Point', properties } as never)
}

const layerOf = (layers: readonly LayerSpecification[], id: string) => layers.find((l) => l.id === id)!
const paintOf = (layers: readonly LayerSpecification[], id: string) => layerOf(layers, id).paint as Record<string, unknown>

/** The built-in theme, with clusters in sizes of their own. */
function sizedTheme(): Theme {
  return themeWith((draft) => {
    draft.cluster.radius = 14
    draft.cluster.outlineWidth = 2
  })
}

describe('gameLayers', () => {
  it('leaves no layer to switch by MapLibre’s zoom, which changes as the globe turns', () => {
    // Nor by its visibility, which the style's types leave out (see styleSpec).
    for (const layer of allLayers(themeWith())) {
      expect(layer.minzoom, layer.id).toBeUndefined()
      expect(layer.maxzoom, layer.id).toBeUndefined()
    }
  })
})

describe('clusters', () => {
  it('glow as small pins of their status do, as strongly as the theme says, or not at all', () => {
    const theme = themeWith((draft) => {
      draft.pin.live.glow.opacity = 0.8
      draft.pin.final.glow.opacity = 0
      draft.cluster.glowOpacity = 0.5
    })
    const cardClusterGlow = paintOf(allLayers(theme), 'card-cluster-glows')['circle-opacity']
    expect(evaluate(cardClusterGlow, { status: 'Live' })).toBeCloseTo(0.4, 6)
    expect(evaluate(cardClusterGlow, { status: 'Final' })).toBe(0)
  })

  it('fade their disc and outline as the status they show as says, keeping counts readable', () => {
    const theme = themeWith((draft) => {
      draft.cluster.live.opacity = 1
      draft.cluster.final.opacity = 0.4
    })
    const faded = (layers: readonly LayerSpecification[], properties: Record<string, unknown>) =>
      [paintOf(layers, cardClusterLayer)['circle-opacity'], paintOf(layers, cardClusterLayer)['circle-stroke-opacity']].map(
        (opacity) => evaluate(opacity, properties),
      )
    const layers = allLayers(theme)
    expect(faded(layers, { status: 'Live' })).toEqual([1, 1])
    expect(faded(layers, { status: 'Final' })).toEqual([0.4, 0.4])
    expect(paintOf(layers, 'card-cluster-counts')['text-opacity']).toBe(1)
  })

  it("draw a card cluster at the theme's size, its outline inside its size, and its glow matching a pin's span", () => {
    const sized = sizedTheme()
    const layers = allLayers(sized)
    const paint = (id: string) => paintOf(layers, id)
    expect(paint(cardClusterLayer)['circle-radius']).toBe(14 - 2)
    expect(paint(cardClusterLayer)['circle-stroke-width']).toBe(2)
    const { core, glow } = sized.pin.live
    expect(evaluate(paint('card-cluster-glows')['circle-radius'], { status: 'Live' })).toBe(glow.radius + 14 - core.radius - core.ring)
    expect(evaluate(paint('card-cluster-glows')['circle-radius'], { status: 'Final' })).toBe(0)
  })
})

describe("clusters' footprints", () => {
  // In sizedTheme, a card cluster reaches 14 pixels, outline and all.
  const across = (layer: SymbolLayerSpecification, properties: Record<string, unknown>) =>
    (evaluate(layer.layout!['icon-size'], properties) as number) * clusterFootprint.size

  it('cover a card cluster, disc and outline, with a pixel to spare each side, whatever its count', () => {
    const layer = layerOf(allLayers(sizedTheme()), 'card-cluster-footprints') as SymbolLayerSpecification
    for (const count of [2, 30]) expect(across(layer, { kind: 'cardCluster', count })).toBe(30)
  })

  it('are placed whatever else is there, to keep names off every cluster, and draw nothing', () => {
    const layer = layerOf(allLayers(sizedTheme()), 'card-cluster-footprints') as SymbolLayerSpecification
    expect(layer.layout!['icon-allow-overlap']).toBe(true)
    expect(layer.layout!['icon-ignore-placement']).toBeUndefined()
    expect(layer.paint!['icon-opacity']).toBe(0)
  })
})

describe("a game's color", () => {
  const game = { status: 'Live', color: '#123456' }

  it('lights a small pin: its glow and ring in the color', () => {
    const layers = allLayers(sizedTheme())
    const paint = (id: string) => paintOf(layers, id)
    expect(evaluate(paint('pin-glows')['circle-color'], game)).toBe('#123456')
    expect(evaluate(paint(smallPinLayer)['circle-stroke-color'], game)).toBe('#123456')
  })

  it("lights a small pin's core in the color, or in a fixed core color when set", () => {
    const theme = themeWith((draft) => {
      draft.pin.live.core.color = '#ffcccc'
      draft.pin.upcoming.core.color = null
    })
    const core = paintOf(allLayers(theme), smallPinLayer)['circle-color']
    expect(evaluate(core, game)).toBe('#ffcccc')
    expect(evaluate(core, { ...game, status: 'Upcoming' })).toBe('#123456')
  })
})

describe("a cluster's color", () => {
  /** The built-in theme, its accent unlike any game's below. */
  function colorTheme(): Theme {
    return themeWith((draft) => {
      draft.palette.accent = '#ff0000'
      draft.cluster.count.color = null
    })
  }

  interface ClusteredGame {
    status: GameStatus
    color: string
  }

  /** The properties of a card cluster of these games' cards. */
  function cardClusterOf(games: readonly ClusteredGame[]): Record<string, unknown> {
    const cards = games.map(({ status, color }, i) => ({
      gameId: `${i}`,
      status,
      color,
      venueX: 0,
      venueY: 0,
      width: 100,
      height: 60,
      lngLat: [0, 0] as [number, number],
      hotIndicator: false,
    }))
    const gameIds = cards.map(({ gameId }) => gameId)
    const layout: Pick<CardLayout, 'shows' | 'gatherings'> = {
      shows: () => ({ as: 'inCardCluster', cardCluster: gameIds }),
      gatherings: () => [{ kind: 'cardCluster', trails: [], noRoom: gameIds, at: { venueOf: gameIds[0] } }],
    }
    const { features } = cardLayoutDrawing(cards, layout, (x, y) => [x, y], themeWith()).source
    return features.find((feature) => feature.properties?.kind === 'cardCluster')!.properties!
  }

  /** The colors a card cluster of these games shows in: glow, outline and count. */
  function colorsOf(games: readonly ClusteredGame[]): string[] {
    const layers = allLayers(colorTheme())
    const cardCluster = cardClusterOf(games)
    return [
      ['card-cluster-glows', 'circle-color'],
      [cardClusterLayer, 'circle-stroke-color'],
      ['card-cluster-counts', 'text-color'],
    ].map(([id, property]) => evaluate(paintOf(layers, id)[property], cardCluster) as string)
  }

  const everywhere = (color: string) => Array(3).fill(color)

  it('is the color its games share', () => {
    const games: ClusteredGame[] = [
      { status: 'Live', color: '#123456' },
      { status: 'Final', color: '#123456' },
      { status: 'Upcoming', color: '#123456' },
    ]
    expect(colorsOf(games)).toEqual(everywhere('#123456'))
  })

  it("is the theme's accent when its games' colors differ", () => {
    const games: ClusteredGame[] = [
      { status: 'Live', color: '#123456' },
      { status: 'Live', color: '#123456' },
      { status: 'Final', color: '#654321' },
    ]
    expect(colorsOf(games)).toEqual(everywhere('#ff0000'))
  })
})

describe('the selected pin', () => {
  it("is ringed in the theme's selection color and width, out to as far as a small pin reaches", () => {
    const theme = themeWith((draft) => {
      draft.selection = { color: '#00ff00', width: 4 }
    })
    expect(paintOf(allLayers(theme, 'a'), selectedPinLayer)).toMatchObject({
      'circle-radius': smallPinReach - 4,
      'circle-stroke-width': 4,
      'circle-stroke-color': '#00ff00',
    })
  })
})

describe('card cluster counts', () => {
  it("are written in the theme's font and size", () => {
    expect(countLayout(allLayers(testTheme()), 'card-cluster-counts')).toMatchObject({
      'text-font': ['Open Sans Variable Regular', 'Open Sans Variable'],
      'text-size': 16,
    })
  })
})
