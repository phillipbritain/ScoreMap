import { describe, expect, it } from 'vitest'
import type { GameStatus } from '../games/game'
import { openSansRegular } from '../theme/globeFonts'
import { themeWith } from '../theme/testTheme'
import type { Theme } from '../theme/tokens'
import type { CardLayout } from './cardLayout'
import { cardLayoutDrawing } from './cardLayoutLayers'
import {
  cardClusterCountsLayer,
  cardClusterGlowsLayer,
  cardClusterLayer,
  gameLayers,
  gameObstaclesLayer,
  mountGameLayers,
  pinGlowsLayer,
  selectedPinLayer,
  smallPinLayer,
  type GameLayerItems,
} from './gameLayers'
import { smallPinReach } from './panelClearance'
import type { CircleItem, CustomLayer, GlobeLayer, LabelItem, LabelsLayer, ObstacleItem, SpriteItem } from './renderer/layers'
import type { RendererMap } from './renderer/rendererMap'

function fakeMap() {
  const layers: GlobeLayer[] = []
  const circles = new Map<string, readonly CircleItem[]>()
  const labels = new Map<string, readonly LabelItem[]>()
  const sprites = new Map<string, readonly SpriteItem[]>()
  const obstacles = new Map<string, readonly ObstacleItem[]>()
  const map = {
    addLayer(layer: GlobeLayer, before?: string) {
      const at = before === undefined ? -1 : layers.findIndex((l) => l.id === before)
      if (at < 0) layers.push(layer)
      else layers.splice(at, 0, layer)
      return map
    },
    setCircles(id: string, items: readonly CircleItem[]) {
      circles.set(id, items)
      return map
    },
    setLabels(id: string, items: readonly LabelItem[]) {
      labels.set(id, items)
      return map
    },
    setSprites(id: string, items: readonly SpriteItem[]) {
      sprites.set(id, items)
      return map
    },
    setObstacles(id: string, items: readonly ObstacleItem[]) {
      obstacles.set(id, items)
      return map
    },
  } as unknown as RendererMap
  const trails: CustomLayer = { id: 'trails', kind: 'custom', render: () => {} }
  return { map, layers, circles, labels, sprites, obstacles, trails }
}

function mountWith(theme: Theme, items: GameLayerItems, selectedGameId: string | null = null) {
  const f = fakeMap()
  const handle = mountGameLayers(f.map, theme, selectedGameId, f.trails, undefined, undefined)
  handle.setData(items)
  return { ...f, handle }
}

function sizedTheme(): Theme {
  return themeWith((draft) => {
    draft.cluster.radius = 14
    draft.cluster.outlineWidth = 2
  })
}

const empty: GameLayerItems = { venueClusters: [], cardClusters: [], smallPins: [], cardFootprints: [] }

describe('gameLayers', () => {
  it('leaves no layer to switch by zoom', () => {
    const { belowNames, belowGameNames } = gameLayers(themeWith())
    for (const layer of [...belowNames, ...belowGameNames]) {
      if (layer.kind === 'custom') continue
      expect(layer.minZoom, layer.id).toBeUndefined()
      expect(layer.maxZoom, layer.id).toBeUndefined()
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
    const { circles } = mountWith(theme, {
      ...empty,
      cardClusters: [
        { lngLat: [0, 0], status: 'Live', sharedColor: '#123456', undimmed: false, count: 2, firstGameId: 'a', hotIndicator: false },
        { lngLat: [1, 1], status: 'Final', sharedColor: '#123456', undimmed: false, count: 2, firstGameId: 'b', hotIndicator: false },
      ],
    })
    const glows = circles.get(cardClusterGlowsLayer)!
    expect(glows[0].opacity).toBeCloseTo(0.4, 6)
    expect(glows[1].opacity).toBe(0)
  })

  it('fade their disc and outline as the status they show as says, keeping counts readable', () => {
    const theme = themeWith((draft) => {
      draft.cluster.live.opacity = 1
      draft.cluster.final.opacity = 0.4
    })
    const { circles, labels } = mountWith(theme, {
      ...empty,
      cardClusters: [
        { lngLat: [0, 0], status: 'Live', sharedColor: '#123456', undimmed: false, count: 2, firstGameId: 'a', hotIndicator: false },
        { lngLat: [1, 1], status: 'Final', sharedColor: '#123456', undimmed: false, count: 3, firstGameId: 'b', hotIndicator: false },
      ],
    })
    const discs = circles.get(cardClusterLayer)!
    expect([discs[0].opacity, discs[0].strokeOpacity]).toEqual([1, 1])
    expect([discs[1].opacity, discs[1].strokeOpacity]).toEqual([0.4, 0.4])
    expect(labels.get(cardClusterCountsLayer)![0].opacity).toBe(1)
  })

  it("draw a card cluster at the theme's size, its outline inside its size, and its glow matching a pin's span", () => {
    const sized = sizedTheme()
    const { circles } = mountWith(sized, {
      ...empty,
      cardClusters: [
        { lngLat: [0, 0], status: 'Live', sharedColor: '#123456', undimmed: false, count: 2, firstGameId: 'a', hotIndicator: false },
        { lngLat: [1, 1], status: 'Final', sharedColor: '#123456', undimmed: false, count: 2, firstGameId: 'b', hotIndicator: false },
      ],
    })
    expect(circles.get(cardClusterLayer)![0].radius).toBe(14 - 2)
    expect(circles.get(cardClusterLayer)![0].strokeWidth).toBe(2)
    const { core, glow } = sized.pin.live
    expect(circles.get(cardClusterGlowsLayer)![0].radius).toBe(glow.radius + 14 - core.radius - core.ring)
    expect(circles.get(cardClusterGlowsLayer)![1].radius).toBe(0)
  })
})

describe("clusters' obstacles", () => {
  it('cover a card cluster, disc and outline, with a pixel to spare each side, whatever its count', () => {
    const { obstacles } = mountWith(sizedTheme(), {
      ...empty,
      cardClusters: [
        { lngLat: [0, 0], status: 'Live', sharedColor: '#123456', undimmed: false, count: 2, firstGameId: 'a', hotIndicator: false },
        { lngLat: [1, 1], status: 'Live', sharedColor: '#123456', undimmed: false, count: 30, firstGameId: 'b', hotIndicator: false },
      ],
    })
    for (const box of obstacles.get(gameObstaclesLayer)!) {
      expect(box.width).toBe(30)
      expect(box.height).toBe(30)
    }
  })
})

describe("a game's color", () => {
  it('lights a small pin: its glow and ring in the color', () => {
    const { circles } = mountWith(sizedTheme(), {
      ...empty,
      smallPins: [{ lngLat: [0, 0], gameId: 'g1', status: 'Live', color: '#123456', hotIndicator: false }],
    })
    expect(circles.get(pinGlowsLayer)![0].color).toBe('#123456')
    expect(circles.get(smallPinLayer)![0].strokeColor).toBe('#123456')
  })

  it("lights a small pin's core in the color, or in a fixed core color when set", () => {
    const theme = themeWith((draft) => {
      draft.pin.live.core.color = '#ffcccc'
      draft.pin.upcoming.core.color = null
    })
    const { circles } = mountWith(theme, {
      ...empty,
      smallPins: [
        { lngLat: [0, 0], gameId: 'g1', status: 'Live', color: '#123456', hotIndicator: false },
        { lngLat: [1, 1], gameId: 'g2', status: 'Upcoming', color: '#123456', hotIndicator: false },
      ],
    })
    expect(circles.get(smallPinLayer)![0].color).toBe('#ffcccc')
    expect(circles.get(smallPinLayer)![1].color).toBe('#123456')
  })
})

describe("a cluster's color", () => {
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

  function colorsOf(games: readonly ClusteredGame[]): string[] {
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
    const theme = colorTheme()
    const { items } = cardLayoutDrawing(cards, layout, (x, y) => [x, y], theme)
    const { circles, labels } = mountWith(theme, items)
    return [
      circles.get(cardClusterGlowsLayer)![0].color,
      circles.get(cardClusterLayer)![0].strokeColor!,
      labels.get(cardClusterCountsLayer)![0].color!,
    ]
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
    const { circles } = mountWith(
      theme,
      { ...empty, smallPins: [{ lngLat: [0, 0], gameId: 'a', status: 'Live', color: '#123456', hotIndicator: false }] },
      'a',
    )
    expect(circles.get(selectedPinLayer)![0]).toMatchObject({
      radius: smallPinReach - 4,
      strokeWidth: 4,
      strokeColor: '#00ff00',
    })
  })
})

describe('card cluster counts', () => {
  it("are written in the theme's font and size", () => {
    const theme = themeWith((draft) => {
      draft.cluster.count = { font: openSansRegular, size: 16, color: draft.cluster.count.color }
    })
    const { belowNames } = gameLayers(theme)
    const countLayer = belowNames.find((l) => l.id === cardClusterCountsLayer) as LabelsLayer
    expect(countLayer).toMatchObject({
      font: { family: openSansRegular.family, weight: openSansRegular.weight },
      size: 16,
    })
  })
})
