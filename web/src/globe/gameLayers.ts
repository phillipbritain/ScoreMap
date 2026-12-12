import type { GameStatus } from '../games/game'
import { accentColor } from '../settings/gameColor'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { hotIndicatorImage } from './hotIndicator'
import { smallPinReach } from './panelClearance'
import type { CircleItem, CustomLayer, GlobeLayer, LabelItem, ObstacleItem, SpriteItem } from './renderer/layers'
import type { RendererMap } from './renderer/rendererMap'
import { smallPinWidth, statusLook } from './statusLook'

/** Layer ids for interactive hits and layout updates. */
export const venueClusterRingsLayer = 'venue-cluster-rings'
export const venueClustersLayer = 'venue-clusters'
export const cardClusterGlowsLayer = 'card-cluster-glows'
export const cardClusterHotLayer = 'card-cluster-hot-indicator'
export const cardClusterLayer = 'card-clusters'
export const cardClusterCountsLayer = 'card-cluster-counts'
export const pinGlowsLayer = 'pin-glows'
export const pinHotLayer = 'pin-hot-indicator'
export const smallPinLayer = 'pins'
export const selectedPinLayer = 'pin-selected'
export const gameObstaclesLayer = 'game-obstacles'

/** The shared color key of games whose colors differ. */
export const mixedColors = 'mixed'

/** The shared color key of a group of games, each with its game color (see gameColor). */
export function sharedColorKey(games: readonly { color: string }[]): string {
  const colors = new Set(games.map((game) => game.color))
  return colors.size === 1 ? [...colors][0] : mixedColors
}

/** How far a card cluster reaches from its middle, outline and all (see the theme's cluster). */
export const cardClusterReach = (theme: Theme = defaultTheme): number => theme.cluster.radius

/** Invisible avoidance box size for each score card on screen (score cards are page elements). */
export const cardFootprint = { width: 78, height: 50 }

export interface VenueClusterDrawing {
  lngLat: readonly [number, number]
  color: string
}

export interface CardClusterDrawing {
  lngLat: readonly [number, number]
  status: GameStatus
  sharedColor: string
  undimmed: boolean
  count: number
  firstGameId: string
  hotIndicator: boolean
}

export interface SmallPinDrawing {
  lngLat: readonly [number, number]
  gameId: string
  status: GameStatus
  color: string
  hotIndicator: boolean
}

export interface CardFootprintDrawing {
  lngLat: readonly [number, number]
  offset: readonly [number, number]
}

/** Typed game items produced by `cardLayoutDrawing` and pushed to the renderer's layers. */
export interface GameLayerItems {
  venueClusters: readonly VenueClusterDrawing[]
  cardClusters: readonly CardClusterDrawing[]
  smallPins: readonly SmallPinDrawing[]
  cardFootprints: readonly CardFootprintDrawing[]
}

export const emptyGameLayerItems: GameLayerItems = {
  venueClusters: [],
  cardClusters: [],
  smallPins: [],
  cardFootprints: [],
}

/** Handle returned by `mountGameLayers` for pushing layout updates and selection changes. */
export interface GameLayersHandle {
  setData(items: GameLayerItems): void
  setSelectedSmallPin(gameId: string | null): void
}

/** The typed layers the globe adds for games: beneath place names, and obstacles beneath games' city names. */
export function gameLayers(theme: Theme = defaultTheme): { belowNames: GlobeLayer[]; belowGameNames: GlobeLayer[] } {
  const { cluster } = theme
  const belowNames: GlobeLayer[] = [
    { id: venueClusterRingsLayer, kind: 'circles' },
    { id: venueClustersLayer, kind: 'circles' },
    { id: cardClusterGlowsLayer, kind: 'circles' },
    { id: cardClusterHotLayer, kind: 'sprites', allowOverlap: true, ignorePlacement: true },
    { id: cardClusterLayer, kind: 'circles' },
    {
      id: cardClusterCountsLayer,
      kind: 'labels',
      font: { family: cluster.count.font.family, weight: cluster.count.font.weight },
      size: cluster.count.size,
      color: cluster.count.color ?? accentColor(theme),
      allowOverlap: true,
    },
    { id: pinGlowsLayer, kind: 'circles' },
    { id: pinHotLayer, kind: 'sprites', allowOverlap: true, ignorePlacement: true },
    { id: smallPinLayer, kind: 'circles' },
    { id: selectedPinLayer, kind: 'circles' },
  ]
  const belowGameNames: GlobeLayer[] = [{ id: gameObstaclesLayer, kind: 'obstacles' }]
  return { belowNames, belowGameNames }
}

/**
 * Mounts the game layers and trail layer onto `map` in draw order: trails beneath venue/card
 * clusters (ADR-0010), game circles/labels beneath place names, and avoidance obstacles beneath
 * games' city names.
 */
export function mountGameLayers(
  map: RendererMap,
  theme: Theme,
  selectedGameId: string | null,
  trails: CustomLayer,
  beforeNames: string | undefined,
  beforeGameNames: string | undefined,
): GameLayersHandle {
  const layers = gameLayers(theme)
  for (const layer of layers.belowNames) map.addLayer(layer, beforeNames)
  map.addLayer(trails, venueClusterRingsLayer)
  for (const layer of layers.belowGameNames) map.addLayer(layer, beforeGameNames)

  let current: GameLayerItems = emptyGameLayerItems
  let selected = selectedGameId

  const updateSelectedPin = () => {
    const pin = selected ? current.smallPins.find((p) => p.gameId === selected) : undefined
    map.setCircles(
      selectedPinLayer,
      pin
        ? [
            {
              id: pin.gameId,
              lngLat: pin.lngLat,
              radius: smallPinReach - theme.selection.width,
              color: 'transparent',
              strokeWidth: theme.selection.width,
              strokeColor: theme.selection.color,
            },
          ]
        : [],
    )
  }

  return {
    setData(items) {
      current = items
      const { cluster } = theme
      const { venue } = theme.trail
      const accent = accentColor(theme)
      const clusterColorOf = (sharedColor: string) => (sharedColor === mixedColors ? accent : sharedColor)
      const clusterOpacityOf = (c: CardClusterDrawing) => (c.undimmed ? 1 : statusLook(theme, c.status).clusterOpacity)
      const clusterHotImage = hotIndicatorImage(theme, theme.cluster.hotIndicator, cluster.radius)

      map.setCircles(
        venueClusterRingsLayer,
        items.venueClusters.map((v): CircleItem => ({
          lngLat: v.lngLat,
          radius: venue.ring.radius,
          color: 'transparent',
          opacity: 0,
          strokeWidth: venue.ring.width,
          strokeColor: v.color,
        })),
      )

      map.setCircles(
        venueClustersLayer,
        items.venueClusters.map((v): CircleItem => ({
          lngLat: v.lngLat,
          radius: venue.radius,
          color: v.color,
        })),
      )

      map.setCircles(
        cardClusterGlowsLayer,
        items.cardClusters.map((c): CircleItem => {
          const look = statusLook(theme, c.status)
          const glowRadius = look.glow.radius === 0 ? 0 : Math.max(0, look.glow.radius + cluster.radius - look.core.radius - look.core.ring)
          return {
            lngLat: c.lngLat,
            radius: glowRadius,
            color: clusterColorOf(c.sharedColor),
            blur: 1,
            opacity: look.glow.opacity * cluster.glowOpacity,
          }
        }),
      )

      map.setSprites(
        cardClusterHotLayer,
        items.cardClusters
          .filter((c) => c.hotIndicator)
          .map((c): SpriteItem => ({
            lngLat: c.lngLat,
            image: clusterHotImage,
            anchor: 'center',
            opacity: clusterOpacityOf(c),
          })),
      )

      map.setCircles(
        cardClusterLayer,
        items.cardClusters.map((c): CircleItem => {
          const color = clusterColorOf(c.sharedColor)
          const opacity = clusterOpacityOf(c)
          return {
            id: c.firstGameId,
            lngLat: c.lngLat,
            radius: cardClusterReach(theme) - cluster.outlineWidth,
            color,
            opacity,
            strokeWidth: cluster.outlineWidth,
            strokeColor: color,
            strokeOpacity: opacity,
            data: { firstGameId: c.firstGameId, count: c.count },
          }
        }),
      )

      map.setLabels(
        cardClusterCountsLayer,
        items.cardClusters.map((c): LabelItem => ({
          id: c.firstGameId,
          lngLat: c.lngLat,
          text: String(c.count),
          color: cluster.count.color ?? clusterColorOf(c.sharedColor),
          opacity: 1,
        })),
      )

      map.setCircles(
        pinGlowsLayer,
        items.smallPins.map((p): CircleItem => {
          const look = statusLook(theme, p.status)
          return {
            lngLat: p.lngLat,
            radius: look.glow.radius,
            color: p.color,
            blur: 1,
            opacity: look.glow.opacity,
          }
        }),
      )

      map.setSprites(
        pinHotLayer,
        items.smallPins
          .filter((p) => p.hotIndicator)
          .map((p): SpriteItem => {
            const look = statusLook(theme, p.status)
            return {
              lngLat: p.lngLat,
              image: hotIndicatorImage(theme, theme.pin.hotIndicator, look.core.radius + look.core.ring),
              anchor: 'center',
            }
          }),
      )

      map.setCircles(
        smallPinLayer,
        items.smallPins.map((p): CircleItem => {
          const look = statusLook(theme, p.status)
          return {
            id: p.gameId,
            lngLat: p.lngLat,
            radius: look.core.radius,
            color: look.core.color ?? p.color,
            opacity: look.core.opacity,
            strokeWidth: look.core.ring,
            strokeColor: p.color,
            sortKey: look.stacking,
            data: { gameId: p.gameId, status: p.status },
          }
        }),
      )

      updateSelectedPin()

      const pinBoxSize = smallPinWidth(theme) + 2
      const clusterBoxSize = 2 * cardClusterReach(theme) + 2
      const obstacles: ObstacleItem[] = [
        ...items.cardFootprints.map((f): ObstacleItem => ({
          lngLat: f.lngLat,
          width: cardFootprint.width,
          height: cardFootprint.height,
          anchor: 'bottom',
          offset: f.offset,
        })),
        ...items.smallPins.map((p): ObstacleItem => ({
          lngLat: p.lngLat,
          width: pinBoxSize,
          height: pinBoxSize,
          anchor: 'center',
        })),
        ...items.cardClusters.map((c): ObstacleItem => ({
          lngLat: c.lngLat,
          width: clusterBoxSize,
          height: clusterBoxSize,
          anchor: 'center',
        })),
      ]
      map.setObstacles(gameObstaclesLayer, obstacles)
    },
    setSelectedSmallPin(gameId) {
      selected = gameId
      updateSelectedPin()
    },
  }
}
