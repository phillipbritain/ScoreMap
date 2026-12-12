import type { GameStatus } from '../games/game'
import { accentColor } from '../settings/gameColor'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { onCardOutline } from './cardDot'
import type { CardLayout, ScreenCard } from './cardLayout'
import {
  cardFootprint,
  mixedColors,
  sharedColorKey,
  type CardClusterDrawing,
  type CardFootprintDrawing,
  type GameLayerItems,
  type SmallPinDrawing,
  type VenueClusterDrawing,
} from './gameLayers'
import { dimmedColor, groupStatus } from './statusLook'
import type { TrailOnGlobe } from './trailLayer'

/**
 * A score card as it's laid out on screen, with its venue on the globe, its game's color (see
 * gameColor) and whether it is hot.
 */
export interface CardOnGlobe extends ScreenCard {
  lngLat: [number, number]
  color: string
  hotIndicator: boolean
}

/** A card cluster as drawn: its games, those with no room first (see Showing), and where on the globe it's drawn. */
export interface DrawnCardCluster {
  gameIds: readonly string[]
  lngLat: [number, number]
}

/** A lone small pin as drawn: its game and where on the globe it's drawn. */
export interface DrawnSmallPin {
  gameId: string
  lngLat: [number, number]
}

/**
 * What the map draws of a card layout: its typed game layer items, the cards' trails,
 * the card clusters, and the small pins.
 */
export interface CardLayoutDrawing {
  items: GameLayerItems
  trails: TrailOnGlobe[]
  cardClusters: DrawnCardCluster[]
  smallPins: DrawnSmallPin[]
  /** What of the items moves on screen as the globe turns, for CardLayoutSubmitter. */
  drift: DrawingDrift
}

/**
 * The items split by how they're compared with those last given to the map (see
 * CardLayoutSubmitter): what's fixed, compared exactly; each point worked out on screen, with where
 * on the globe it was put; and each footprint's offset on screen.
 */
export interface DrawingDrift {
  fixed: string
  points: { screen: [number, number]; lngLat: [number, number] }[]
  footprints: [number, number][]
}

/**
 * The venue clusters, card clusters, small pins and footprints of a card layout, as typed items for
 * the renderer, the cards' trails (see trailLayer), and the card clusters and small pins as drawn.
 */
export function cardLayoutDrawing(
  cards: readonly CardOnGlobe[],
  layout: Pick<CardLayout, 'shows' | 'gatherings'>,
  unproject: (x: number, y: number) => [number, number],
  theme: Theme = defaultTheme,
  pastEvents = false,
): CardLayoutDrawing {
  const shade = (color: string, status: GameStatus) => (pastEvents ? color : dimmedColor(theme, color, status))
  const venueClusters: VenueClusterDrawing[] = []
  const cardClusterItems: CardClusterDrawing[] = []
  const smallPinItems: SmallPinDrawing[] = []
  const cardFootprints: CardFootprintDrawing[] = []
  const trails: TrailOnGlobe[] = []
  const cardClusters: DrawnCardCluster[] = []
  const smallPins: DrawnSmallPin[] = []
  const fixed: unknown[] = []
  const drift: DrawingDrift = { fixed: '', points: [], footprints: [] }

  const track = (key: unknown, { lngLat, screen }: Spot, offset?: [number, number]) => {
    fixed.push([key, screen ? null : lngLat])
    if (screen) drift.points.push({ screen, lngLat })
    if (offset) drift.footprints.push(offset)
  }

  const byGame = new Map(cards.map((card) => [card.gameId, card]))
  for (const card of cards) {
    const showing = layout.shows(card.gameId)
    if (showing.as !== 'card') continue
    const offset: [number, number] = [showing.offset.dx, showing.offset.dy - card.height / 2 + cardFootprint.height / 2]
    cardFootprints.push({ lngLat: card.lngLat, offset })
    track('footprint', { lngLat: card.lngLat }, offset)
  }

  for (const gathering of layout.gatherings()) {
    const { kind, at } = gathering
    const spot: Spot = 'venueOf' in at ? { lngLat: byGame.get(at.venueOf)!.lngLat } : { lngLat: unproject(at.x, at.y), screen: [at.x, at.y] }
    const { lngLat } = spot
    const noRoom = gathering.noRoom.map((id) => byGame.get(id)!)
    const withTrails = gathering.trails.map((id) => byGame.get(id)!)
    for (const card of withTrails) {
      const showing = layout.shows(card.gameId)
      if (showing.as !== 'card') continue
      const { offset } = showing
      const from = onCardOutline(
        { x: showing.trail.x1 - card.venueX, y: showing.trail.y1 - card.venueY },
        { x: offset.dx, y: offset.dy - card.height / 2, width: card.width, height: card.height },
      )
      const start = { dx: from.x, dy: from.y }
      trails.push({
        gameId: card.gameId,
        color: shade(card.color, card.status),
        venue: card.lngLat,
        start,
        end: lngLat,
        dot: kind === 'venueDot',
        ...(showing.firstLeg && { firstLeg: showing.firstLeg }),
      })
    }
    if (kind === 'venueDot') continue
    if (kind === 'smallPin') {
      const [{ gameId, status, color, hotIndicator }] = noRoom
      const shaded = shade(color, status)
      smallPins.push({ gameId, lngLat })
      smallPinItems.push({ lngLat, gameId, status, color: shaded, hotIndicator })
      track(['smallPin', gameId, status, shaded, hotIndicator], spot)
      continue
    }
    const games = [...noRoom, ...withTrails]
    const status = groupStatus(games.map((card) => card.status))
    const sharedColor = sharedColorKey(games)
    if (kind === 'venueCluster') {
      const color = shade(sharedColor === mixedColors ? accentColor(theme) : sharedColor, status)
      venueClusters.push({ lngLat, color })
      track(['venueCluster', status, sharedColor, pastEvents, color], spot)
      continue
    }
    const hotIndicator = noRoom.some((card) => card.hotIndicator)
    const firstGameId = games[0].gameId
    cardClusters.push({ gameIds: games.map((card) => card.gameId), lngLat })
    cardClusterItems.push({ lngLat, status, sharedColor, undimmed: pastEvents, count: games.length, firstGameId, hotIndicator })
    track(['cardCluster', status, sharedColor, pastEvents, games.length, firstGameId, hotIndicator], spot)
  }

  drift.fixed = JSON.stringify(fixed)
  return {
    items: { venueClusters, cardClusters: cardClusterItems, smallPins: smallPinItems, cardFootprints },
    trails,
    cardClusters,
    smallPins,
    drift,
  }
}

interface Spot {
  lngLat: [number, number]
  screen?: [number, number]
}

export const maxDrift = { still: { point: 0.5, footprint: 0.5 }, moving: { point: 1.5, footprint: 4 } }

/** What CardLayoutSubmitter gives drawings to: the mounted game layers handle. */
export interface DrawingTarget {
  setData(items: GameLayerItems): void
}

/**
 * Gives the game layers a card layout's drawing only when it has changed enough to show.
 */
export class CardLayoutSubmitter {
  private submitted: { target: DrawingTarget; drift: DrawingDrift } | null = null
  private readonly project: (lngLat: [number, number]) => { x: number; y: number }

  constructor(project: (lngLat: [number, number]) => { x: number; y: number }) {
    this.project = project
  }

  submit(drawing: CardLayoutDrawing, target: DrawingTarget, moving: boolean): boolean {
    if (!this.changed(drawing.drift, target, moving ? maxDrift.moving : maxDrift.still)) return false
    target.setData(drawing.items)
    this.submitted = { target, drift: drawing.drift }
    return true
  }

  private changed({ fixed, points, footprints }: DrawingDrift, target: DrawingTarget, max: { point: number; footprint: number }): boolean {
    const last = this.submitted
    if (last?.target !== target || last.drift.fixed !== fixed) return true
    const was = last.drift
    return (
      points.some(({ screen: [x, y] }, i) => {
        const at = this.project(was.points[i].lngLat)
        return Math.hypot(at.x - x, at.y - y) > max.point
      }) || footprints.some(([dx, dy], i) => Math.hypot(dx - was.footprints[i][0], dy - was.footprints[i][1]) > max.footprint)
    )
  }
}
