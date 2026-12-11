import type { Game } from '../games/game'
import type { PlacedGame } from '../games/placedGames'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { cardComings, type CardComing } from './cardComings'
import { cardMoves, type CardMove } from './cardMoves'
import { mostCards, cardLayout, type CardLayout, type LayoutScene, type ScreenCard, type ScreenOffset, type Showing } from './cardLayout'
import {
  CardLayoutSubmitter,
  cardLayoutDrawing,
  type CardOnGlobe,
  type DrawnCardCluster,
  type DrawnSmallPin,
  type DrawingSource,
} from './cardLayoutLayers'
import { cardDisplayRestyled, defaultScoreCardDisplay, sameCardEvents, type ScoreCardDisplaySettings } from './globeDisplay'
import type { AfterCardSync, ChangeFromOutside, GlobeSettling } from './globeSettling'
import type { LaidOutFrame } from './layoutTrace'
import type { TrailOnGlobe } from './trailLayer'

/**
 * How worth watching an event's score card is, for which cards get room first where it's busy (see
 * layOutCards): lower first. Events whose venues are near the middle of the screen (see nearCenter) come
 * before the rest; then, on each side, hot events, then other Live events, then Upcoming, then Final;
 * within each, events with ranked teams first, the higher ranked the sooner.
 */
export function cardRank(game: Game, centered: boolean): number {
  return (centered ? 0 : tierSize) + statusTier(game) + rankedBonus(game)
}

// Each status tier is 1 apart, a ranked team's bonus less than that, so the near-center side takes
// all four status tiers.
const tierSize = 4

function statusTier(game: Game): number {
  if (game.status === 'Upcoming') return 2
  if (game.status === 'Final') return 3
  return game.hot ? 0 : 1
}

/** Between 0 and -0.9, so it never takes an event out of its tier: each ranked team brings it forward, a higher rank further. */
function rankedBonus(game: Game): number {
  if (game.contest.kind !== 'sides') return 0
  let bonus = 0
  for (const { rank } of [game.contest.home, game.contest.away]) if (rank) bonus -= 0.2 + (26 - rank) * 0.01
  return Math.max(-0.9, bonus)
}

/**
 * Whether a venue is near the middle of the screen, for cardRank: within a fifth of the screen's shorter
 * side of its center.
 */
export function nearCenter(x: number, y: number, width: number, height: number): boolean {
  return Math.hypot(x - width / 2, y - height / 2) <= centerShare * Math.min(width, height)
}
const centerShare = 0.2

/**
 * How fast the camera must carry the cards' venues across the screen, in pixels a millisecond, for the
 * cards to hold their layout (see ScoreCardScene.frame): under 2 pixels a frame at 60 frames a second,
 * so all but a crawl. Laying the cards out every frame of a drag, fling or zoom is the globe's biggest
 * cost, and a pan carries the venues along together, so cards held there hardly come to overlap; a
 * crawl, or a pause in a drag, lays them out as ever.
 */
export const fastCameraSpeed = 0.1

/**
 * What a frame of the map shows the score card scene (see ScoreCardScene.frame): where the events'
 * venues are on screen and the map source to submit layout drawings to. Worked out from the map by ScoreCardMarkers.
 */
export interface SceneFrame {
  /** Whether a venue is behind the globe now. */
  behindGlobe(lngLat: [number, number]): boolean
  /** Whether a venue is on screen now (on either side of the globe). */
  onScreen(lngLat: [number, number]): boolean
  /** Where a venue is on screen now. */
  venue(lngLat: [number, number]): { x: number; y: number }
  /** Turns a point on screen back into a place on the globe, for cluster and venue cluster features. */
  unproject(x: number, y: number): [number, number]
  /** The map's card layout source to submit GeoJSON drawings to, or null before the style adds it. */
  drawingSource(): DrawingSource | null
  /** The map's size on screen, asked only when the cards are laid out. */
  screen(): { width: number; height: number }
  /** What else the cards are laid out in, asked only when they're laid out (see LayoutScene). */
  layoutScene(): Pick<LayoutScene, 'venueGap' | 'names' | 'cameraMoving' | 'venueSizes'>
}

/**
 * How a card enters the page as it's placed (see CardsOnPage.place): coming in, its event just arrived
 * on the board; appearing, `since` milliseconds into its fade, as its venue came into view; or there
 * at once (null).
 */
export type CardEntrance = { as: 'comingIn' } | { as: 'appearing'; since: number } | null

/**
 * A card the scene wants on the page this frame, for the page to draw (see CardsOnPage.drawCards):
 * kept by the scene from its placing until it's taken off, and written over in place each frame, so a
 * frame allocates nothing per card for it. Its size is the page's to write.
 */
export interface CardToDraw {
  readonly gameId: string
  /** Its venue. */
  readonly lngLat: [number, number]
  /** Its size on screen, as the page last measured it. */
  width: number
  height: number
}

/** A card laid out this frame, for the page to put where the layout has it (see CardsOnPage.placeCards). */
export interface CardToPlace {
  readonly gameId: string
  /** Where it sits from its venue. */
  readonly offset: ScreenOffset
  /** Whether it's moved aside for its neighbors. */
  readonly moved: boolean
  /** Its glide there from where it was, if it glides (see cardMoves). */
  readonly glide: CardMove | undefined
  /** Whether there's no room for it, its event in a card cluster or on its small pin. */
  readonly inCardCluster: boolean
  /** Where its trail meets its card's outline (offset from its venue), or null if it has no trail. */
  readonly trailDot: ScreenOffset | null
}

/**
 * The score cards on the page and the map, which the scene tells what to show (see ScoreCardScene):
 * ScoreCardMarkers, which applies it to the page's elements and to MapLibre. Each card is named by its
 * event; a card going out is a card of its own, apart from any new card for the same event. The events
 * the cards are drawn from, and the selection, are the scene's to read (see ShownGames).
 *
 * A frame comes in two phases, as a card must be drawn to be measured before it's laid out: drawCards,
 * then, unless the layout is held, placeCards. The other calls come between frames, or as cards come
 * and go in one.
 */
export interface CardsOnPage {
  /** Puts a new card for an event on the globe, at its venue, drawn for its event as it is now and entering as given. */
  place(gameId: string, lngLat: [number, number], entrance: CardEntrance): void
  /**
   * A frame's first phase: moves each of these cards to its venue, if it has moved, and draws it for its
   * event as it is now, if anything it's drawn from has changed, writing on each its size as measured.
   * True if any was redrawn.
   */
  drawCards(cards: readonly CardToDraw[]): boolean
  /**
   * A frame's second phase, the cards laid out: puts each of these where the layout has it, gliding
   * there if it's to glide, and shows its trail dot.
   */
  placeCards(cards: readonly CardToPlace[]): void
  /** Leaves a card as it is, now it's come in or appeared. */
  cameIn(gameId: string): void
  /** Shows these trails, each fading or gliding with its card. */
  showTrails(trails: TrailOnGlobe[]): void
  /** Starts a card going out, `since` milliseconds in, until it's removed; then it's a card going out. Its trail is the scene's to show (see showTrails). */
  goOut(gameId: string, since: number, outOfView: boolean): void
  /** Takes a card off the globe at once. */
  dispose(gameId: string): void
  /** Takes a card going out off the globe. */
  removeGoingOut(gameId: string): void
}

/**
 * The events the score card scene shows, and the selected one, for the page and the keyboard to read
 * rather than keep copies of their own. Up to date as soon as the scene is told, before any sync.
 */
export interface ShownGames {
  /** The event shown with this id, if it's shown. */
  game(gameId: string): PlacedGame | undefined
  /** The selected event's id, if any. */
  readonly selected: string | null
}

/**
 * The score cards' scene: which events have score cards, and each frame, what becomes of them (see
 * frame). A plain object, holding no page element or map: told what happens (events, selection,
 * display settings, the camera, each frame of the map), it decides, and has the cards on the page
 * (see CardsOnPage) follow. Each setter records what changed, then names the change to the globe's
 * settling (see GlobeSettling.changed), which syncs the cards and asks for frames as that change needs:
 * so a setter is done with the scene before the cards may sync. Each frame, it reports to the settling,
 * which says whether to ask for another.
 */
export interface ScoreCardScene extends ShownGames {
  /** The score cards' display settings as they are now, up to date before any sync. */
  readonly display: ScoreCardDisplaySettings
  /** The card clusters as last drawn, for pulses and keyboard navigation. */
  readonly cardClusters: readonly DrawnCardCluster[]
  /** The small pins as last drawn, for keyboard navigation. */
  readonly smallPins: readonly DrawnSmallPin[]
  /**
   * Applies the score cards' display settings whole: works out what changed, updates the scene, and
   * tells the globe's settling once with the combined need. Nothing if nothing changed.
   */
  setDisplay(display: ScoreCardDisplaySettings): void
  /** Keeps pinned cards ahead of ordinary cards, retaining the last position of each. Nothing if given the same list as last time. */
  setPinned(gameIds: readonly string[]): void
  /** Brings these events' score cards in where they fit, those not already showing as cards. */
  reveal(gameIds: readonly string[]): void
  /**
   * Shows these events: an event gone from the board has its card, if on screen, go out, and one back
   * while its card goes out has the old card go at once, for a new one to come in. The cards settle afresh.
   */
  showGames(games: readonly PlacedGame[]): void
  /** The selected event, whose card has a place on screen wherever its venue is. The cards settle afresh. */
  select(gameId: string | null): void
  /** The camera has moved: the cards settle afresh, laid out as for a moving camera. */
  cameraMoved(): void
  /** The camera has stopped: the cards settle afresh, as for a still camera. */
  cameraStopped(): void
  /**
   * A frame of the map: places, updates and removes cards to match the events shown, for every event
   * whose venue is on screen on the side of the globe facing the viewer, and the selected event's, then
   * lays them out (see cardLayout), submits GeoJSON drawings when drift exceeds threshold, and updates
   * trails, unless holding the layout: having given up settling (see GlobeSettling.holdsLayout), or the
   * camera moving the venues faster than fastCameraSpeed with nothing else changed since the last layout.
   * Gives back what the settling asks for: another frame, or nothing; `held` when the layout was held,
   * which tells the settling nothing.
   */
  frame(frame: SceneFrame): AfterCardSync | 'held'
  /** Cards done coming in are left as they are; those done going out are removed, and their trails with them. */
  comingsOver(): void
  /** How an event shows on screen now (see cardLayout). */
  shows(gameId: string): Showing
  /** Takes every card off, and forgets the layout. */
  clear(): void
}

/** A card placed for an event: where its venue is, its size, and how the layout last had it. */
interface Card extends CardToDraw, CardToPlace {
  lngLat: [number, number]
  offset: ScreenOffset
  moved: boolean
  glide: CardMove | undefined
  inCardCluster: boolean
  trailDot: ScreenOffset | null
  /** Whether it has been laid out, so it has a place on screen (or none, for no room). */
  laidOut: boolean
  /** Where its venue was on screen at the last frame, for how fast the camera is moving it. */
  venueX: number
  venueY: number
}

/** Where a card sits until it's first laid out, which the page isn't given. */
const notLaidOut: ScreenOffset = { dx: 0, dy: 0 }

/** How a card comes in, its event just arrived on the board (see CardEntrance). */
const comingIn: CardEntrance = { as: 'comingIn' }

const defaultColor = () => '#ff7a45'

export interface ScoreCardSceneOptions {
  page: CardsOnPage
  /** The globe's settling, told each frame's result and named each change from outside (see GlobeSettling). */
  settling: GlobeSettling
  /** Gives an event's color as it is now (see gameColor), for its trail and clusters. */
  colorOf?: (game: Game) => string
  /** The theme as it is now, for trail and cluster shading. */
  theme?: Theme
  /** The score cards' display settings to start with, until setDisplay (see defaultScoreCardDisplay). */
  display?: ScoreCardDisplaySettings
  /** The pinned events to start with, until setPinned: none unless given. */
  pinned?: readonly string[]
  /** Whether the viewer asks for less motion: cards then go straight where they're moved. */
  reducedMotion: () => boolean
  /** The time now, as `performance.now()` gives it. */
  now?: () => number
  /** Told each frame the cards are laid out from (see traceLayout). */
  laidOut?: (frame: LaidOutFrame) => void
}

/** The score cards' scene (see ScoreCardScene). */
export function scoreCardScene({
  page,
  settling,
  colorOf = defaultColor,
  theme = defaultTheme,
  display: initialDisplay = defaultScoreCardDisplay,
  pinned = [],
  reducedMotion,
  now = () => performance.now(),
  laidOut,
}: ScoreCardSceneOptions): ScoreCardScene {
  const cards = new Map<string, Card>()
  /** The cards wanted on the page this frame (see frame), and their events: one list and set, emptied each frame rather than made anew. */
  const wanted: Card[] = []
  const keep = new Set<string>()
  let games = new Map<string, PlacedGame>()
  let selectedGameId: string | null = null
  /**
   * Which cards are coming in or going out, as their events arrive on the board or leave it, or their
   * venues come into view or go out of it (see cardComings).
   */
  const comings = cardComings()
  /** Which cards are gliding to where the card layout moved them (see cardMoves). */
  let moves = cardMoves()
  /**
   * Cards going out, their events gone from the board or their venues out of view, with the trails
   * they had: out of the layout, so they hold no room, and drawn with that trail until they've gone.
   */
  const goingOut = new Map<string, TrailOnGlobe | undefined>()
  /** The trails of the cards laid out, as last drawn. */
  let layoutTrails: TrailOnGlobe[] = []
  /** Whether the page still needs the trails from this change or card sync. */
  let trailsDue = false
  /** Where each card goes, and how each event shows, as last laid out (see cardLayout). */
  let layout: CardLayout = cardLayout()
  /** The card clusters and small pins as last drawn (see cardLayoutDrawing). */
  let cardClustersDrawn: DrawnCardCluster[] = []
  let smallPinsDrawn: DrawnSmallPin[] = []
  /** Gives the map each layout's drawing when it has changed enough to show (see CardLayoutSubmitter). */
  let projectLngLat: (lngLat: [number, number]) => { x: number; y: number } = () => ({ x: 0, y: 0 })
  const submitter = new CardLayoutSubmitter((lngLat) => projectLngLat(lngLat))
  /** Whether the camera has moved since the cards were last laid out (see cardLayout's CardScene.moving). */
  let moving = false
  let display: ScoreCardDisplaySettings = initialDisplay
  /** Whether the card count changed since the cards were last laid out (see cardLayout's CardScene.mostCardsChanged). */
  let mostCardsChanged = false
  let pins: readonly string[] = pinned
  const lockedOffsets = new Map<string, ScreenOffset>()
  let revealed = new Set<string>()
  let revealRequested = false
  /**
   * Whether a change other than the camera moving has come since the cards were last laid out: the next
   * frame lays them out however fast the camera is moving (see frame).
   */
  let layoutDue = true
  /** When the last frame was, for how fast the camera is moving the venues. */
  let lastFrameAt = -Infinity

  /**
   * Whether cards fade into view and out of it, and glide as they're moved: only once the globe is
   * Ready. Behind the loading screen no one sees them, and the frames their trails ask for would keep
   * the globe from settling as it becomes Ready.
   */
  const animates = () => settling.stage() === 'ready'

  /** Shows the laid-out cards' trails and those going out, each fading with its card if it's coming in or going out, and gliding with it if it's gliding. */
  const showTrailsIfDue = () => {
    if (!trailsDue) return
    trailsDue = false
    const at = now()
    const withComing = (trail: TrailOnGlobe): TrailOnGlobe => {
      const coming: CardComing | undefined = comings.coming(trail.gameId)
      const move = moves.move(trail.gameId, at)
      if (!coming && !move) return trail
      return { ...trail, ...(coming && { coming }), ...(move && { move }) }
    }
    const goingOutTrails = [...goingOut.values()].flatMap((trail) => (trail ? [trail] : []))
    page.showTrails([...layoutTrails, ...goingOutTrails].map(withComing))
  }

  const removeGoingOut = (gameId: string) => {
    if (!goingOut.has(gameId)) return
    page.removeGoingOut(gameId)
    if (goingOut.get(gameId)) trailsDue = true
    goingOut.delete(gameId)
    moves.forget(gameId)
  }

  /** An event gone from the board, or its venue out of view: its card, on screen, goes out, out of the layout so it holds no room. */
  const goOut = (gameId: string, at: number, outOfView = false) => {
    if (!cards.delete(gameId)) return
    comings.goOut(gameId, at)
    const trail = layoutTrails.find((trail) => trail.gameId === gameId)
    page.goOut(gameId, at - comings.coming(gameId)!.at, outOfView)
    goingOut.set(gameId, trail)
    if (trail) {
      layoutTrails = layoutTrails.filter((trail) => trail.gameId !== gameId)
      trailsDue = true
    }
  }

  /** Hides the cards not yet laid out, while the layout is held, until it's next laid out. */
  const hideUntilLaidOut = (wanted: readonly Card[]) => {
    const waiting = wanted.filter(({ laidOut, inCardCluster }) => !laidOut && !inCardCluster)
    if (waiting.length === 0) return
    for (const card of waiting) card.inCardCluster = true
    page.placeCards(waiting)
  }

  /** Lays out these cards, drawn and measured, submits GeoJSON drawing, and puts each where the layout has it: true if the layout differs from the frame before. */
  const layOut = (wanted: readonly Card[], frame: SceneFrame): boolean => {
    const screen = frame.screen()
    const { hotIndicator, pastEvents } = display
    // In event order, whatever order the events came in: the layout lands the same way, and so then do its
    // trails, so the layout isn't given to the map again for their order alone.
    const cardsOnGlobe = wanted.map(({ gameId }) => gameId).sort().map((gameId): CardOnGlobe => {
      // Where its venue is on screen, as this frame found it.
      const { lngLat, width, height, venueX, venueY } = cards.get(gameId)!
      const game = games.get(gameId)!
      const selected = gameId === selectedGameId
      const pinOrder = pins.indexOf(gameId)
      let rank = cardRank(game, nearCenter(venueX, venueY, screen.width, screen.height))
      const requested = revealed.has(gameId)
      const alreadyShown = revealRequested && layout.shows(gameId).as === 'card'
      // On an explicit reveal, keep eligible cards already showing ahead of unrelated hidden events.
      // An event that may not have a card comes after every one that may, which alone have room (see mostCards below).
      if (display.cardEvents && !display.cardEvents.includes(gameId)) rank += 1000
      else if (pinOrder >= 0) rank = pinOrder - pins.length - 40
      else if (revealed.size > 0 && selected) rank -= 30
      else if (requested) rank -= 20
      else if (alreadyShown) rank -= 10
      const lockedOffset = lockedOffsets.get(gameId)
      return {
        gameId,
        status: game.status,
        rank,
        selected,
        revealed: requested,
        lockedOffset,
        venueX,
        venueY,
        width,
        height,
        lngLat,
        color: colorOf(game),
        hotIndicator: hotIndicator && game.hot,
      }
    })
    const screenCards = cardsOnGlobe.map(({ lngLat: _lngLat, color: _color, hotIndicator: _hotIndicator, ...card }): ScreenCard => card)
    const allowed = display.cardEvents && wanted.filter(({ gameId }) => display.cardEvents!.includes(gameId)).length
    const scene: LayoutScene = {
      ...screen,
      ...frame.layoutScene(),
      moving,
      mostCards: allowed ?? mostCards(screen.width, display.cardCount),
      cardPositionPriority: display.cardPositionPriority,
      mostCardsChanged,
      // Only the events that may have a card have one, the selected event's too.
      hardCardLimit: revealed.size > 0 || display.cardEvents !== null,
      // In split view, where only pinned events have cards.
      gatherOnlyOverlapping: display.cardEvents !== null,
    }
    moving = false
    mostCardsChanged = false
    revealRequested = false
    layoutDue = false
    laidOut?.({ cards: screenCards, scene })
    const changed = layout.layOut(screenCards, scene)

    const drawing = cardLayoutDrawing(cardsOnGlobe, layout, frame.unproject, theme, pastEvents)
    cardClustersDrawn = drawing.cardClusters
    smallPinsDrawn = drawing.smallPins
    const source = frame.drawingSource()
    const trailStarts = source ? new Map(drawing.trails.map(({ gameId, start }) => [gameId, start])) : null

    // Hidden at the venue gap above its venue while there's no room for it. A card moved further than
    // a step glides there (see cardMoves), unless the viewer asks for less motion.
    const noRoom = { dx: 0, dy: -scene.venueGap }
    const at = now()
    const glides = animates() && !reducedMotion()
    for (const card of wanted) {
      const { gameId } = card
      const showing = layout.shows(gameId)
      card.laidOut = true
      card.inCardCluster = showing.as !== 'card'
      card.trailDot = trailStarts ? (trailStarts.get(gameId) ?? null) : null
      if (showing.as === 'card') {
        if (pins.includes(gameId) && !lockedOffsets.has(gameId)) lockedOffsets.set(gameId, showing.offset)
        card.offset = showing.offset
        card.moved = showing.moved
        card.glide = glides ? moves.placeAt(gameId, showing.offset, at) : undefined
      } else {
        card.offset = noRoom
        card.moved = false
        card.glide = undefined
        moves.forget(gameId)
      }
    }
    page.placeCards(wanted)
    if (source) {
      projectLngLat = frame.venue
      submitter.submit(drawing, source, scene.moving === true)
      layoutTrails = drawing.trails
      trailsDue = true
    }
    return changed
  }

  return {
    get display() {
      return display
    },

    get cardClusters() {
      return cardClustersDrawn
    },

    get smallPins() {
      return smallPinsDrawn
    },

    setDisplay(next) {
      const prev = display
      const changes: ChangeFromOutside[] = []
      if (next.cardCount !== prev.cardCount) {
        mostCardsChanged = true
        changes.push('cardCount')
      }
      if (next.cardPositionPriority !== prev.cardPositionPriority) {
        changes.push('cardPositionPriority')
      }
      if (!sameCardEvents(next.cardEvents, prev.cardEvents)) {
        mostCardsChanged = true
        changes.push('cardEvents')
      }
      if (cardDisplayRestyled(prev, next)) {
        layout = cardLayout()
        changes.push('restyle')
      }
      display = next
      if (changes.length === 0) return
      layoutDue = true
      settling.changed(...changes)
    },

    reveal(gameIds) {
      // A card cluster can also count visible cards whose trails end at it.
      const hadRevealed = revealed.size > 0
      revealed = new Set(gameIds.filter(gameId => games.has(gameId) && layout.shows(gameId).as !== 'card'))
      if (revealed.size > 0) {
        revealRequested = true
        mostCardsChanged = true
      } else if (!hadRevealed) return
      // Even with none to reveal: any revealed before no longer are.
      layoutDue = true
      settling.changed('reveal')
    },

    setPinned(gameIds) {
      if (pins === gameIds) return
      pins = gameIds
      for (const gameId of lockedOffsets.keys()) if (!pins.includes(gameId)) lockedOffsets.delete(gameId)
      for (const gameId of pins) {
        if (lockedOffsets.has(gameId)) continue
        const showing = layout.shows(gameId)
        if (showing.as === 'card') lockedOffsets.set(gameId, showing.offset)
      }
      mostCardsChanged = true
      layoutDue = true
      settling.changed('pinnedEvents')
    },

    showGames(shown) {
      games = new Map(shown.map((game) => [game.id, game]))
      for (const gameId of revealed) if (!games.has(gameId)) revealed.delete(gameId)
      const { gone, back } = comings.showGames(games.keys())
      // An event back while its card was going out gets a new card, coming in: the old one goes at once.
      for (const gameId of back) removeGoingOut(gameId)
      const at = now()
      for (const gameId of gone) {
        const card = cards.get(gameId)
        // A card on screen goes out; one with no room (or not yet laid out) just goes, as the next frame removes it.
        if (card?.laidOut && !card.inCardCluster) goOut(gameId, at)
      }
      layoutDue = true
      settling.changed('games')
      // The immediate card sync normally shows the batch. If it couldn't run, show the fades now.
      showTrailsIfDue()
    },

    select(gameId) {
      selectedGameId = gameId
      layoutDue = true
      settling.changed('selection')
    },

    cameraMoved() {
      moving = true
      settling.changed('cameraMoved')
    },

    cameraStopped() {
      layoutDue = true
      settling.changed('cameraStopped')
    },

    frame(frame) {
      let changed = false
      const frameAt = now()
      const sinceLastFrame = frameAt - lastFrameAt
      lastFrameAt = frameAt
      /** How fast the camera is carrying the fastest venue on screen, in pixels a millisecond. */
      let fastest = 0
      // A venue behind the globe gets no card, rather than one MapLibre fades (and its trail and
      // room in the layout with it): cards fade in and out as their venues cross the horizon, out of
      // the layout at once. Nor does a venue off screen (but the selected event's), so no card hangs
      // over the edge for a venue out of view.
      wanted.length = 0
      keep.clear()
      for (const game of games.values()) {
        const gameId = game.id
        const lngLat: [number, number] = [game.venue.longitude, game.venue.latitude]
        if (frame.behindGlobe(lngLat) || (gameId !== selectedGameId && !frame.onScreen(lngLat))) continue
        let card = cards.get(gameId)
        const venue = frame.venue(lngLat)
        if (card) {
          card.lngLat = lngLat
          if (sinceLastFrame > 0) fastest = Math.max(fastest, Math.hypot(venue.x - card.venueX, venue.y - card.venueY) / sinceLastFrame)
        } else {
          const at = now()
          const comes = comings.cardPlaced(gameId, at, animates())
          // Its old card, still fading out of view, goes at once: the new one fades in from as far as that got.
          removeGoingOut(gameId)
          const entrance: CardEntrance = comes === 'comesIn' ? comingIn : animates() ? { as: 'appearing', since: at - comings.coming(gameId)!.at } : null
          page.place(gameId, lngLat, entrance)
          card = { gameId, lngLat, width: 0, height: 0, offset: notLaidOut, moved: false, glide: undefined, inCardCluster: false, trailDot: null, laidOut: false, venueX: 0, venueY: 0 }
          cards.set(gameId, card)
          changed = true
        }
        card.venueX = venue.x
        card.venueY = venue.y
        wanted.push(card)
        keep.add(gameId)
      }
      if (page.drawCards(wanted)) changed = true

      // Any event arrived and not given a card now comes into view later as cards always have, at once.
      comings.arrivalsSeen()

      // While the camera moves fast, the cards keep their places from their venues, moving with them, and
      // the trails, clusters and names theirs, until it slows or stops, or something else changes. A card
      // come into view meanwhile waits hidden, to be laid out with the rest.
      const fast = !layoutDue && fastest > fastCameraSpeed
      if (fast) hideUntilLaidOut(wanted)
      // Having given up settling, the cards stay as the map last drew them and their trails, so the two
      // match, unless a card is new and has yet to be laid out (see GlobeSettling.holdsLayout).
      const held = fast || settling.holdsLayout({ everyCardLaidOut: wanted.every(({ laidOut }) => laidOut) })
      if (!held && layOut(wanted, frame)) changed = true

      const at = now()
      for (const [gameId, card] of cards) {
        if (keep.has(gameId)) continue
        // A card on screen whose venue has gone out of view (behind the globe, or off screen) fades
        // out; one with no room, or not yet laid out, just goes.
        if (animates() && games.has(gameId) && card.laidOut && !card.inCardCluster) goOut(gameId, at, true)
        else {
          cards.delete(gameId)
          page.dispose(gameId)
          moves.forget(gameId)
        }
        changed = true
      }
      showTrailsIfDue()
      // Still unsettled, but asking for no frames: the map can go idle, or, the camera moving, draws its
      // own frames until it stops, which lays the cards out again.
      if (held) return 'held'
      // Each frame's layout starts from the last, and the map draws a frame only when something on it
      // changes: so while the cards are still moving, ask for another (see GlobeSettling.cardsSynced).
      return settling.cardsSynced({ changed })
    },

    comingsOver() {
      const { cameIn, wentOut } = comings.over(now())
      for (const gameId of cameIn) if (cards.has(gameId)) page.cameIn(gameId)
      for (const gameId of wentOut) removeGoingOut(gameId)
      if (cameIn.length > 0) trailsDue = true
      showTrailsIfDue()
    },

    shows: (gameId) => layout.shows(gameId),

    game: (gameId) => games.get(gameId),

    get selected() {
      return selectedGameId
    },

    clear() {
      for (const gameId of [...cards.keys()]) {
        cards.delete(gameId)
        page.dispose(gameId)
      }
      for (const gameId of [...goingOut.keys()]) removeGoingOut(gameId)
      wanted.length = 0
      keep.clear()
      layoutTrails = []
      trailsDue = false
      layout = cardLayout()
      cardClustersDrawn = []
      smallPinsDrawn = []
      moves = cardMoves()
      revealed.clear()
      lockedOffsets.clear()
    },
  }
}
