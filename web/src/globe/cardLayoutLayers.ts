import type { Feature, FeatureCollection } from 'geojson'
import type { GameStatus } from '../games/game'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { onCardOutline } from './cardDot'
import type { CardLayout, ScreenCard } from './cardLayout'
import { accentColor } from '../settings/gameColor'
import { cardFootprint, mixedColors, sharedColorKey, sharedColorProperty, undimmedProperty } from './gameLayers'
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
 * What the map draws of a card layout: its features for the card layout source, the cards' trails,
 * the card clusters, and the small pins.
 */
export interface CardLayoutDrawing {
  source: FeatureCollection
  trails: TrailOnGlobe[]
  cardClusters: DrawnCardCluster[]
  smallPins: DrawnSmallPin[]
  /** What of the source's features moves on screen as the globe turns, for CardLayoutSubmitter. */
  drift: DrawingDrift
}

/**
 * The source's features split by how they're compared with those last given to the map (see
 * CardLayoutSubmitter): what's fixed, compared exactly; each point worked out on screen, with where
 * on the globe it was put; and each footprint's offset on screen.
 */
export interface DrawingDrift {
  fixed: string
  points: { screen: [number, number]; lngLat: [number, number] }[]
  footprints: [number, number][]
}

/**
 * The venue clusters, card clusters, small pins and footprints of a card layout, as features for the
 * map, the cards' trails (see trailLayer), and the card clusters and small pins as drawn. The layout is worked out on
 * screen, so a point between venues is turned back into a place on the globe with `unproject`; what's
 * at a game's venue is put there, and footprints at their venues, offset on screen. Upcoming and Final
 * games' trails, small pins and venue clusters dim by their status, and Final card clusters fade, but not
 * in Past events (`pastEvents`), where every game is Final, with none to stand apart from.
 */
export function cardLayoutDrawing(
  cards: readonly CardOnGlobe[],
  layout: Pick<CardLayout, 'shows' | 'gatherings'>,
  unproject: (x: number, y: number) => [number, number],
  theme: Theme = defaultTheme,
  pastEvents = false,
): CardLayoutDrawing {
  const shade = (color: string, status: GameStatus) => (pastEvents ? color : dimmedColor(theme, color, status))
  const features: Feature[] = []
  const trails: TrailOnGlobe[] = []
  const cardClusters: DrawnCardCluster[] = []
  const smallPins: DrawnSmallPin[] = []
  const fixed: unknown[] = []
  const drift: DrawingDrift = { fixed: '', points: [], footprints: [] }
  /**
   * Adds a feature at a place on the globe, worked out from a point on screen or not, and for a
   * footprint, offset on screen from it: those are kept apart from what's fixed, for drift.
   */
  const put = (properties: NonNullable<Feature['properties']>, { lngLat, screen }: Spot, offset?: [number, number]) => {
    features.push(feature(offset ? { ...properties, offset } : properties, { type: 'Point', coordinates: lngLat }))
    fixed.push([properties, screen ? null : lngLat])
    if (screen) drift.points.push({ screen, lngLat })
    if (offset) drift.footprints.push(offset)
  }
  const byGame = new Map(cards.map((card) => [card.gameId, card]))
  for (const card of cards) {
    const showing = layout.shows(card.gameId)
    if (showing.as !== 'card') continue
    // Centered on the card, wherever it is: at its venue, and as far from it on screen as the card, so
    // it stays on the card as the globe turns.
    put({ kind: 'footprint' }, { lngLat: card.lngLat }, [showing.offset.dx, showing.offset.dy - card.height / 2 + cardFootprint.height / 2])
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
      // Laid out from the card's box, drawn from its outline, so a trail leaving at a rounded corner touches it.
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
      smallPins.push({ gameId, lngLat })
      put({ kind: 'smallPin', gameId, status, color: shade(color, status), hotIndicator }, spot)
      continue
    }
    const games = [...noRoom, ...withTrails]
    const shared = {
      status: groupStatus(games.map((card) => card.status)),
      [sharedColorProperty]: sharedColorKey(games),
      ...(pastEvents && { [undimmedProperty]: true }),
    }
    if (kind === 'venueCluster') {
      // Dimmed by the status it shows as, in its games' color, or the accent where they differ (see clusterColor).
      const color = shared[sharedColorProperty] === mixedColors ? accentColor(theme) : shared[sharedColorProperty]
      put({ kind: 'venueCluster', ...shared, color: shade(color, shared.status) }, spot)
      continue
    }
    cardClusters.push({ gameIds: games.map((card) => card.gameId), lngLat })
    // The hot indicator for a game with no room: one whose card is on screen shows its own.
    put({ kind: 'cardCluster', ...shared, count: games.length, firstGameId: games[0].gameId, hotIndicator: noRoom.some((card) => card.hotIndicator) }, spot)
  }
  drift.fixed = JSON.stringify(fixed)
  return { source: { type: 'FeatureCollection', features }, trails, cardClusters, smallPins, drift }
}

/** Where a feature is put on the globe, and the point on screen it was worked out from, if it was. */
interface Spot {
  lngLat: [number, number]
  screen?: [number, number]
}

// How far, in pixels, what's given to the map of a layout may come off where the layout puts it on
// screen before it's given again (see CardLayoutSubmitter): a point worked out on screen as the globe
// turns, or a footprint as its card moves. Still, less doesn't show; while the camera moves, a little
// more doesn't either (a footprint is a rough stand-in for its card anyway), and it's given less often.
export const maxDrift = { still: { point: 0.5, footprint: 0.5 }, moving: { point: 1.5, footprint: 4 } }

/** What CardLayoutSubmitter gives drawings to: the card layout source on the map. */
export interface DrawingSource {
  setData(data: FeatureCollection): unknown
}

/**
 * Gives a source a card layout's drawing only when it has changed enough to show. A drawing's features
 * are places on the globe, so as it turns they move on screen with it: they're given again only when
 * what's fixed changes, or the globe turning has carried a point worked out on screen (a venue
 * cluster's, between its venues) or a footprint as its card moves off where the layout puts it, by more
 * than maxDrift. Giving them again has the map read and place every feature afresh, work not
 * worth doing every frame of a pan. Each is compared with the drawing last given, so drift too small to give
 * adds up over frames until it isn't; a source not given one yet (a new style's) is given the first.
 */
export class CardLayoutSubmitter {
  private submitted: { source: DrawingSource; drift: DrawingDrift } | null = null
  private readonly project: (lngLat: [number, number]) => { x: number; y: number }

  /** `project` gives where a place on the globe is on screen now. */
  constructor(project: (lngLat: [number, number]) => { x: number; y: number }) {
    this.project = project
  }

  /** Gives the source this drawing if it has changed enough since the last given (see maxDrift): true if it was given. */
  submit(drawing: CardLayoutDrawing, source: DrawingSource, moving: boolean): boolean {
    if (!this.changed(drawing.drift, source, moving ? maxDrift.moving : maxDrift.still)) return false
    source.setData(drawing.source)
    this.submitted = { source, drift: drawing.drift }
    return true
  }

  private changed({ fixed, points, footprints }: DrawingDrift, source: DrawingSource, max: { point: number; footprint: number }): boolean {
    const last = this.submitted
    if (last?.source !== source || last.drift.fixed !== fixed) return true
    const was = last.drift
    return (
      points.some(({ screen: [x, y] }, i) => {
        const at = this.project(was.points[i].lngLat)
        return Math.hypot(at.x - x, at.y - y) > max.point
      }) || footprints.some(([dx, dy], i) => Math.hypot(dx - was.footprints[i][0], dy - was.footprints[i][1]) > max.footprint)
    )
  }
}

function feature(properties: Feature['properties'], geometry: Feature['geometry']): Feature {
  return { type: 'Feature', properties, geometry }
}
