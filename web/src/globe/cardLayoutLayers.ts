import type { GeoJSONSourceSpecification, SymbolLayerSpecification } from 'maplibre-gl'
import type { Feature, FeatureCollection } from 'geojson'
import type { GameStatus } from '../games/game'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import type { CardLayout, ScreenCard } from './cardLayout'
import { clusterColor } from './clusterColor'
import { clusterFootprintAcross, clusterFootprintLayout, pinFootprintImage } from './pinLayers'
import { dimmedColor, groupStatus } from './statusLook'
import type { TrailOnGlobe } from './trailLayer'

/**
 * What the card layout gives the map as places on the globe (see cardLayout): invisible footprints of
 * the score cards, card clusters and small pins, which place names keep clear of. What's drawn of the
 * layout, the trails with their venue dots and the venue clusters, card clusters and small pins they
 * end at or stand for, is drawn on screen each frame by the trail layer and the gathering layer (see
 * trailLayer, gatheringLayer), beneath the place names (ADR-0010). The score cards themselves are page
 * elements above the map.
 */
export const cardLayoutSource = 'card-layout'

const kindIs = (kind: string): ['==', ['get', string], string] => ['==', ['get', 'kind'], kind]

/**
 * How far a card cluster reaches from its middle, outline and all (see the theme's cluster).
 */
export const cardClusterReach = (theme: Theme = defaultTheme): number => theme.cluster.radius

export const cardLayoutSourceSpec: GeoJSONSourceSpecification = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }

/**
 * A score card as it's laid out on screen, with its venue on the globe, its game's color (see
 * gameColor) and whether it is hot.
 */
export interface CardOnGlobe extends ScreenCard {
  lngLat: [number, number]
  color: string
  hotIndicator: boolean
}

/**
 * A venue cluster as drawn: where on the globe, in its games' color (see clusterColor) dimmed by the
 * status it shows as (see groupStatus).
 */
export interface DrawnVenueCluster {
  lngLat: [number, number]
  color: string
}

/**
 * A card cluster as drawn: its games, those with no room first (see Showing), where on the globe it's
 * drawn, the status it shows as (see groupStatus), its color (see clusterColor), and whether it shows
 * the hot indicator, for a game with no room: one whose card is on screen shows its own.
 */
export interface DrawnCardCluster {
  gameIds: readonly string[]
  lngLat: [number, number]
  status: GameStatus
  color: string
  hotIndicator: boolean
}

/** A lone small pin as drawn: its game, where on the globe it's drawn, its status, its game's color dimmed by it, and whether it shows the hot indicator. */
export interface DrawnSmallPin {
  gameId: string
  lngLat: [number, number]
  status: GameStatus
  color: string
  hotIndicator: boolean
}

/**
 * What the map draws of a card layout: the footprints for the card layout source, the cards' trails,
 * and the venue clusters, card clusters and small pins.
 */
export interface CardLayoutDrawing {
  source: FeatureCollection
  trails: TrailOnGlobe[]
  venueClusters: DrawnVenueCluster[]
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
 * The footprints of a card layout's score cards, card clusters and small pins, as features for the map,
 * the cards' trails (see trailLayer), and the venue clusters, card clusters and small pins as drawn
 * (see gatheringLayer). The layout is worked out on screen, so a point between venues is turned back
 * into a place on the globe with `unproject`; what's at a game's venue is put there, and a card's
 * footprint at its venue, offset on screen.
 */
export function cardLayoutDrawing(
  cards: readonly CardOnGlobe[],
  layout: Pick<CardLayout, 'shows' | 'gatherings'>,
  unproject: (x: number, y: number) => [number, number],
  theme: Theme = defaultTheme,
): CardLayoutDrawing {
  const features: Feature[] = []
  const trails: TrailOnGlobe[] = []
  const venueClusters: DrawnVenueCluster[] = []
  const cardClusters: DrawnCardCluster[] = []
  const smallPins: DrawnSmallPin[] = []
  const fixed: unknown[] = []
  const drift: DrawingDrift = { fixed: '', points: [], footprints: [] }
  /**
   * Adds a footprint at a place on the globe, worked out from a point on screen or not, and for a
   * card's, offset on screen from it: those are kept apart from what's fixed, for drift.
   */
  const put = (kind: string, { lngLat, screen }: Spot, offset?: [number, number]) => {
    const properties = { kind }
    features.push(feature(offset ? { ...properties, offset } : properties, { type: 'Point', coordinates: lngLat }))
    fixed.push([kind, screen ? null : lngLat])
    if (screen) drift.points.push({ screen, lngLat })
    if (offset) drift.footprints.push(offset)
  }
  const byGame = new Map(cards.map((card) => [card.gameId, card]))
  for (const card of cards) {
    const showing = layout.shows(card.gameId)
    if (showing.as !== 'card') continue
    // Centered on the card, wherever it is: at its venue, and as far from it on screen as the card, so
    // it stays on the card as the globe turns.
    put('footprint', { lngLat: card.lngLat }, [showing.offset.dx, showing.offset.dy - card.height / 2 + cardFootprint.height / 2])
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
      const start = { dx: showing.trail.x1 - card.venueX, dy: showing.trail.y1 - card.venueY }
      trails.push({
        gameId: card.gameId,
        color: dimmedColor(theme, card.color, card.status),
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
      smallPins.push({ gameId, lngLat, status, color: dimmedColor(theme, color, status), hotIndicator })
      put('smallPin', spot)
      continue
    }
    const games = [...noRoom, ...withTrails]
    const status = groupStatus(games.map((card) => card.status))
    if (kind === 'venueCluster') {
      // Dimmed by the status it shows as. A venue cluster has no footprint, as a venue dot has none: it
      // has no count to keep readable.
      venueClusters.push({ lngLat, color: dimmedColor(theme, clusterColor(games, theme), status) })
      continue
    }
    // The hot indicator for a game with no room: one whose card is on screen shows its own.
    const hotIndicator = noRoom.some((card) => card.hotIndicator)
    cardClusters.push({ gameIds: games.map((card) => card.gameId), lngLat, status, color: clusterColor(games, theme), hotIndicator })
    put('cardCluster', spot)
  }
  drift.fixed = JSON.stringify(fixed)
  return { source: { type: 'FeatureCollection', features }, trails, venueClusters, cardClusters, smallPins, drift }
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
 * what's fixed changes, or the globe turning has carried a point worked out on screen (a card
 * cluster's, between its venues) or a footprint as its card moves off where the layout puts it, by more
 * than maxDrift. Giving them again sends them to MapLibre's worker to be made into tiles, too slow for
 * every frame of a pan. Each is compared with the drawing last given, so drift too small to give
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

/**
 * An invisible stand-in for each score card with room, where it is, moved or not: score cards are
 * page elements MapLibre can't see, so these give place names something to avoid (see pinLayers' pin
 * footprints). A typical score card with a small margin: cards vary with their teams'
 * names and clock line, and a footprint image has one size, so it's an approximation.
 */
export const cardFootprint = { image: 'card-footprint', width: 78, height: 50 }

/** On top of every name, so names are placed around the cards rather than under them. */
export const cardFootprintLayerSpec: SymbolLayerSpecification = {
  id: 'card-footprints',
  type: 'symbol',
  source: cardLayoutSource,
  filter: kindIs('footprint'),
  layout: {
    'icon-image': cardFootprint.image,
    'icon-anchor': 'bottom',
    // Its offset from its card's venue, in pixels, whichever way the globe turns.
    'icon-offset': ['get', 'offset'],
    // Always placed, whatever else is there, and still keeps names out.
    'icon-allow-overlap': true,
  },
  paint: { 'icon-opacity': 0 },
}

/** Each lone small pin's footprint (see pinLayers' pinFootprint). */
export const smallPinFootprintLayerSpec: SymbolLayerSpecification = {
  id: 'cardless-pin-footprints',
  type: 'symbol',
  source: cardLayoutSource,
  filter: kindIs('smallPin'),
  layout: { 'icon-image': pinFootprintImage, 'icon-allow-overlap': true },
  paint: { 'icon-opacity': 0 },
}

/**
 * An invisible stand-in for each card cluster (see pinLayers' clusterFootprintLayout), as wide as the
 * card cluster, outline and all. A venue cluster has none, as a venue dot has none: it has no count
 * to keep readable.
 */
export function cardClusterFootprintLayerSpec(theme: Theme = defaultTheme): SymbolLayerSpecification {
  return {
    id: 'card-cluster-footprints',
    type: 'symbol',
    source: cardLayoutSource,
    filter: kindIs('cardCluster'),
    layout: clusterFootprintLayout(clusterFootprintAcross(cardClusterReach(theme))),
    paint: { 'icon-opacity': 0 },
  }
}
