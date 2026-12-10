import type { CircleLayerSpecification, ExpressionSpecification, GeoJSONSourceSpecification, SymbolLayerSpecification } from 'maplibre-gl'
import type { Feature, FeatureCollection } from 'geojson'
import type { GameStatus } from '../games/game'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { textFont } from '../theme/globeFonts'
import { onCardOutline } from './cardDot'
import type { CardLayout, ScreenCard } from './cardLayout'
import { accentColor } from '../settings/gameColor'
import { clusterColor, mixedColors, sharedColorProperty, sharedColorKey } from './clusterColor'
import {
  clusterHotIndicatorLayout,
  clusterHotIndicatorImage,
  clusterFootprintAcross,
  clusterFootprintLayout,
  type PinSet,
} from './pinLayers'
import { byStatus, dimmedColor, groupStatus } from './statusLook'
import type { TrailOnGlobe } from './trailLayer'

/**
 * What the card layout adds to the map (see cardLayout): the venue clusters moved cards' trails end
 * at, card clusters, the small pins of lone games with no room for a card, and the cards' footprints;
 * the trails themselves and their venue dots are the trail layer's (see trailLayer). They're drawn by the map rather than the page, so the place
 * names can draw over them (ADR-0010): the trails and clusters are layers beneath the names. The
 * score cards themselves are page elements above the map.
 */
export const cardLayoutSource = 'card-layout'

const kindIs = (kind: string): ['==', ['get', string], string] => ['==', ['get', 'kind'], kind]
export const cardClusterLayer = 'card-clusters'

/** The first of the card layout's layers, which the trail layer goes beneath (see GlobeMap). */
export const overTrails = 'venue-cluster-rings'

/**
 * The small pins of lone games with no room for a score card, which no other cluster or venue dot
 * would overlap (see cardLayout), among the card layout's features: drawn and selected as any
 * small pin is (see pinLayers).
 */
export const cardlessPins: PinSet = { source: cardLayoutSource, prefix: 'cardless-', only: kindIs('smallPin') }
export const cardlessSmallPinLayer = 'cardless-pins'
export const cardlessSelectedPinLayer = 'cardless-pin-selected'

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

/** The property a cluster drawn in Past events has, so it doesn't fade by its status (see clusterOpacity). */
const undimmedProperty = 'undimmed'

/** A card cluster's opacity: by the status it shows as, but whole in Past events (see cardLayoutDrawing). */
function clusterOpacity(theme: Theme): ExpressionSpecification {
  return ['case', ['==', ['get', undimmedProperty], true], 1, byStatus(theme, (look) => look.clusterOpacity)]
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
 * The venue clusters moved cards' trails end at, and card clusters, from the bottom up. Added beneath
 * the place names, so every name draws over them, and over the trails beneath them (see trailLayer).
 *
 * A venue cluster is drawn as the venue dot its trails would otherwise each end at (see trailLayer), a
 * dot in a ring, in its games' color (see clusterColor), with no count: its games' cards are on
 * screen. A card cluster is a disc outlined and lit in its games' color, with the count in it (see
 * cardClusterReach). A card cluster holding a game that shows
 * the hot indicator has it around its disc; a venue cluster never does, as its games' cards are on screen,
 * indicators and all.
 */
export function cardLayoutLayers(
  theme: Theme = defaultTheme,
): [
  CircleLayerSpecification,
  CircleLayerSpecification,
  CircleLayerSpecification,
  SymbolLayerSpecification,
  CircleLayerSpecification,
  SymbolLayerSpecification,
] {
  const { cluster } = theme
  const { venue } = theme.trail
  // Each cluster in its games' color (see clusterColor).
  const clusterPaint = clusterColor(theme)
  // The cluster's wider disc needs the same span outside its edge as the small pin's glow.
  const glowRadius = byStatus(theme, ({ glow, core }) =>
    glow.radius === 0 ? 0 : Math.max(0, glow.radius + cluster.radius - core.radius - core.ring))
  return [
    {
      // A venue cluster's ring, beneath its dot, as the trail layer draws a venue dot's.
      id: overTrails,
      type: 'circle',
      source: cardLayoutSource,
      filter: kindIs('venueCluster'),
      paint: {
        'circle-radius': venue.ring.radius,
        'circle-opacity': 0,
        'circle-stroke-width': venue.ring.width,
        'circle-stroke-color': ['get', 'color'],
      },
    },
    {
      id: 'venue-clusters',
      type: 'circle',
      source: cardLayoutSource,
      filter: kindIs('venueCluster'),
      paint: { 'circle-radius': venue.radius, 'circle-color': ['get', 'color'] },
    },
    {
      id: 'card-cluster-glows',
      type: 'circle',
      source: cardLayoutSource,
      filter: kindIs('cardCluster'),
      paint: {
        'circle-radius': glowRadius,
        'circle-color': clusterPaint,
        'circle-blur': 1,
        'circle-opacity': byStatus(theme, (look) => look.glow.opacity * cluster.glowOpacity),
      },
    },
    {
      id: 'card-cluster-hot-indicator',
      type: 'symbol',
      source: cardLayoutSource,
      filter: ['all', kindIs('cardCluster'), ['==', ['get', 'hotIndicator'], true]],
      layout: clusterHotIndicatorLayout(clusterHotIndicatorImage(theme, cluster.radius)),
      paint: { 'icon-opacity': clusterOpacity(theme) },
    },
    {
      id: cardClusterLayer,
      type: 'circle',
      source: cardLayoutSource,
      filter: kindIs('cardCluster'),
      paint: {
        // As wide as cardClusterReach, outline and all: the stroke is drawn outside the radius.
        'circle-radius': cardClusterReach(theme) - cluster.outlineWidth,
        'circle-color': clusterPaint,
        'circle-opacity': clusterOpacity(theme),
        'circle-stroke-width': cluster.outlineWidth,
        'circle-stroke-color': clusterPaint,
        'circle-stroke-opacity': clusterOpacity(theme),
      },
    },
    {
      id: 'card-cluster-counts',
      type: 'symbol',
      source: cardLayoutSource,
      filter: kindIs('cardCluster'),
      layout: {
        'text-field': ['to-string', ['get', 'count']],
        'text-font': textFont(cluster.count.font),
        'text-size': cluster.count.size,
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': cluster.count.color ?? clusterPaint,
        'text-opacity': 1,
      },
    },
  ]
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
