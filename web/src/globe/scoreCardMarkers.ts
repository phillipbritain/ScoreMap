import { gameLabel } from '../games/gameLabel'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { Game } from '../games/game'
import type { PlacedGame } from '../games/placedGames'
import { noneJustHappened, scorerOf, type JustHappened } from '../games/justHappened'
import type { PinnedEvents } from '../games/pinnedEvents'
import type { Theme } from '../theme/tokens'
import type { CardCount, CardPositionPriority } from '../settings/viewerSettings'
import type { CardLayout, Showing, VenueSizes } from './cardLayout'
import { CardLayoutSubmitter, cardClusterReach, cardLayoutDrawing, cardLayoutSource, type CardOnGlobe, type DrawnCardCluster, type DrawnSmallPin } from './cardLayoutLayers'
import type { GlobeKeyboard } from './globeKeyboard'
import type { PinAnimation } from './pinAnimation'
import { PlacedCard, type CardDrawnFrom } from './placedCard'
import { confettiOnCard } from '../celebration/celebration'
import { teamColors } from '../celebration/teamColors'
import type { PlaceNames } from './placeNames'
import { pulse } from './pinPulse'
import { isBehindGlobe } from './horizon'
import { traceLayout } from './layoutTrace'
import type { GlobeSettling } from './globeSettling'
import type { TrailLayer, TrailOnGlobe } from './trailLayer'
import { scoreCardScene, type CardLaidOut, type CardsOnPage, type ScoreCardScene } from './scoreCardScene'

/**
 * A score card on the page now that a viewer can see, for pointing at it (Click a score card). Its
 * elements are for lighting and measuring it, not for looking inside.
 */
export interface ShownScoreCard {
  gameId: string
  /** Its game's name, as the card's own button gives it (see gameLabel). */
  label: string
  /** Where the card is on the page now. */
  box: DOMRect
  /** The card itself. */
  element: Element
  /** Its rows, top first: for an arrow to end level with. */
  rows: readonly Element[]
}

/**
 * At every zoom, shows each pin near the center of the view as an HTML score card (logos,
 * abbreviations, score, clock line). Cards that would overlap are moved apart with a trail back to
 * their venue; where there's no room for them all, the rest are shown as a card cluster. The trails
 * and card clusters are drawn by the map, beneath the place names (see cardLayoutLayers).
 *
 * Which games have cards, and what becomes of them each frame, is the score card scene's (see
 * ScoreCardScene): this tells it what happens on the map, and applies what it decides to the page's
 * elements and to MapLibre. When the cards sync is the globe's settling's (see GlobeSettling): it
 * syncs them through sync.
 */
export class ScoreCardMarkers {
  private readonly placed = new Map<string, PlacedCard>()
  /** Cards going out, as the scene has them go (see ScoreCardScene). */
  private readonly goingOut = new Map<string, PlacedCard>()
  private justHappened: JustHappened = noneJustHappened
  /** The game whose card the pointer is on, if any: its trail and venue dot are drawn bolder (see cardLayoutLayers). */
  private hoveredGameId: string | null = null
  /** Whether the viewer asks for less motion: cards then go straight where they're moved. */
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  private readonly map: MapLibreMap
  private readonly theme: Theme
  /** Whether the games are Past events (see setPastEvents). */
  private pastEvents = false
  /** Whether score cards are Detailed, showing a Live football or baseball game's Situation (see ScoreCardDetail). */
  private detailed = false
  private readonly colorOf: (game: Game) => string
  /** Whether a game's card shows the hot indicator now (see GlobeMap.setHotIndicators). */
  private readonly hotIndicatorOf: (game: Game) => boolean
  private readonly placeNames: PlaceNames
  private readonly trails: TrailLayer
  private readonly onSelect: (gameId: string) => void
  /** Which games have cards, and what becomes of them each frame (see ScoreCardScene). */
  private readonly scene: ScoreCardScene
  /** The globe's settling, which the cards and their scene report to, and which syncs them (see GlobeSettling). */
  private readonly settling: GlobeSettling
  private readonly scoreCardPins?: PinnedEvents
  /** The card clusters as last drawn, for pulses and keyboard navigation (see cardLayoutDrawing). */
  private cardClustersDrawn: DrawnCardCluster[] = []
  /** The small pins as last drawn, for keyboard navigation (see cardLayoutDrawing). */
  private smallPinsDrawn: DrawnSmallPin[] = []
  private readonly keyboard?: GlobeKeyboard
  /** Gives the map each layout's drawing when it has changed enough to show (see CardLayoutSubmitter). */
  private readonly submitter: CardLayoutSubmitter
  /**
   * The map's size on screen, until it's resized: reading it from the page for each game each frame
   * would have the browser work out the cards' styles, just moved, there and then. MapLibre watches its
   * container's size and fires `resize` on any change (the window, or switching to and from split
   * view), and project() uses the size it had then, so this stays in step with where venues land.
   */
  private mapSize: { width: number; height: number } | null = null

  /**
   * `theme` gives the theme as it is now, for how far above its venue a card sits; `colorOf` gives a
   * game's color as it is now (see gameColor), for its card, its trail and its pulses over card
   * clusters; `hotIndicatorOf` whether a game shows the hot indicator now, on its card and the clusters it's in; `placeNames` gives the names cards keep clear of; `trails` draws the moved cards'
   * trails; `onSelect` is called with a game's id when its card is selected; `settling` is the
   * globe's settling, which the cards report to and which syncs them (see sync); `cardCount`
   * says how many cards show at once where it's busy, until setCardCount.
   */
  constructor(
    map: MapLibreMap,
    theme: Theme,
    colorOf: (game: Game) => string,
    hotIndicatorOf: (game: Game) => boolean,
    placeNames: PlaceNames,
    trails: TrailLayer,
    onSelect: (gameId: string) => void,
    settling: GlobeSettling,
    cardCount: CardCount,
    cardPositionPriority: CardPositionPriority,
    scoreCardPins?: PinnedEvents,
    keyboard?: GlobeKeyboard,
  ) {
    this.map = map
    this.theme = theme
    this.colorOf = colorOf
    this.hotIndicatorOf = hotIndicatorOf
    this.placeNames = placeNames
    this.trails = trails
    this.onSelect = onSelect
    this.scoreCardPins = scoreCardPins
    this.keyboard = keyboard
    this.settling = settling
    this.submitter = new CardLayoutSubmitter((lngLat) => map.project(lngLat))
    this.scene = scoreCardScene({
      page: this.page,
      settling,
      cardCount,
      cardPositionPriority,
      pinned: scoreCardPins?.games(),
      reducedMotion: () => this.reducedMotion.matches,
      laidOut: traceLayout,
    })
    if (scoreCardPins) {
      const unsubscribe = scoreCardPins.subscribe(() => this.scene.setPinned(scoreCardPins.games()))
      map.once('remove', unsubscribe)
    }
    // The camera moving (a pan, a zoom, a resize) moves the cards on screen: they settle afresh.
    map.on('move', this.cameraMoved)
    // Once the camera stops, the cards settle as for a still camera (see CardScene.cameraMoving).
    map.on('moveend', this.cameraStopped)
    map.on('resize', this.resized)
  }

  /**
   * Whether the games are Past events: their trails, small pins and clusters don't dim then, as every
   * game is Final (see cardLayoutDrawing). Drawn afresh.
   */
  setPastEvents(on: boolean): void {
    if (on === this.pastEvents) return
    this.pastEvents = on
    this.restyle()
  }

  /**
   * Shows the cards Detailed or Compact (see ScoreCardDetail): each redrawn, and measured afresh as it
   * gains or loses its Situation line (see PlacedCard.draw).
   */
  setDetailed(on: boolean): void {
    if (on === this.detailed) return
    this.detailed = on
    if (this.placed.size > 0) this.restyle()
  }

  /** Shows as many cards at once as this card count allows (see mostCards), laid out afresh. */
  setCardCount(count: CardCount): void {
    this.scene.setCardCount(count)
  }

  /** Which placement strategy to use the next time the cards are laid out (see ScoreCardScene.setCardPositionPriority). */
  setCardPositionPriority(priority: CardPositionPriority): void {
    this.scene.setCardPositionPriority(priority)
  }

  /** Which events may have a score card: only these, or any (null) (see ScoreCardScene.setCardEvents). */
  setCardEvents(gameIds: readonly string[] | null): void {
    this.scene.setCardEvents(gameIds)
  }

  /** Highlights the selected game's card and its trail, if it has them. */
  setSelected(gameId: string | null): void {
    this.trails.select(gameId)
    this.scene.select(gameId)
  }

  /**
   * After a change of theme, with the page's CSS already in it, or of the games' colors: each card redrawn in its game's color, measured afresh, as its text, spacing
   * and sizes may have changed, and laid out afresh, as the cards held where they were would overlap.
   */
  restyle(): void {
    for (const placed of this.placed.values()) placed.measureAfresh()
    this.scene.restyled()
  }

  /**
   * The cards on the page now that a viewer can see, each measured now: those whose games are counted
   * in a card cluster are left out. What's given is for pointing at a card (see ShownScoreCard).
   */
  shownCards(): ShownScoreCard[] {
    const shown: ShownScoreCard[] = []
    for (const [gameId, placed] of this.placed) {
      const game = this.scene.game(gameId)
      if (!game || placed.inCardCluster) continue
      const { element, rows } = placed
      shown.push({ gameId, label: gameLabel(game), box: element.getBoundingClientRect(), element, rows })
    }
    return shown
  }

  /** Shows these games, the side that just scored in each showing its +N (see justHappened.ts). */
  setGames(games: readonly PlacedGame[], justHappened: JustHappened = noneJustHappened): void {
    // First: the scene's games may sync the cards at once, drawn with what just happened.
    this.justHappened = justHappened
    this.scene.showGames(games)
  }

  /**
   * Syncs the cards: shows the score card scene a frame of the map (see ScoreCardScene.frame), where
   * the games' venues are on screen. For the globe's settling, which says when (see GlobeSettling).
   * Nothing until the style has loaded and the card layout source is on the map, which gives false:
   * games given before then stay arrivals until the first frame places their cards.
   */
  sync(): boolean {
    const map = this.map
    if (!map.getSource(cardLayoutSource)) return false
    this.keyboard?.beforeSync()
    const screen = () => (this.mapSize ??= { width: map.getCanvas().clientWidth, height: map.getCanvas().clientHeight })
    this.scene.frame({
      behindGlobe: (lngLat) => isBehindGlobe(map, lngLat),
      onScreen: (lngLat) => {
        const { width, height } = screen()
        const { x, y } = map.project(lngLat)
        return x >= 0 && y >= 0 && x <= width && y <= height
      },
      venue: (lngLat) => map.project(lngLat),
      screen,
      layoutScene: () => ({
        venueGap: this.theme.scoreCard.size.venueGap,
        names: this.placeNames.layOutCityNames(),
        cameraMoving: map.isMoving(),
        venueSizes: venueSizes(this.theme),
      }),
    })
    this.keyboard?.afterSync({
      placed: this.placed,
      games: this.scene,
      cardClusters: this.cardClustersDrawn,
      smallPins: this.smallPinsDrawn,
      screen: screen(),
    })
    return true
  }

  private readonly resized = () => {
    this.mapSize = null
    this.settling.changed('resized')
  }

  private readonly cameraMoved = () => this.scene.cameraMoved()

  private readonly cameraStopped = () => this.scene.cameraStopped()

  /** The cards on the page and the map, as the score card scene has them (see CardsOnPage). */
  private readonly page: CardsOnPage = {
    place: (gameId, lngLat, entrance) => {
      const placed = new PlacedCard(this.map, gameId, lngLat, {
        select: () => this.onSelect(gameId),
        hover: (on) => {
          if (on) this.hover(gameId)
          else if (this.hoveredGameId === gameId) this.hover(null)
        },
        // GlobeKeyboard reconciles focus after the whole frame (cards + clusters + small pins) finishes.
        releaseFocus: this.keyboard ? () => {} : undefined,
      })
      this.placed.set(gameId, placed)
      if (entrance?.as === 'comingIn') placed.comeIn(this.comingsOver)
      else if (entrance?.as === 'appearing') placed.appear(entrance.since, this.comingsOver)
      // Drawn at once: a card on the page undrawn would have its style worked out as the cards before it
      // are measured, and its first drawing would then play the card's transitions from a bare button.
      placed.draw(this.drawnFrom(gameId))
    },
    drawCards: (cards) => {
      let redrawn = false
      for (const card of cards) {
        const placed = this.placed.get(card.gameId)!
        placed.moveTo(card.lngLat)
        if (placed.draw(this.drawnFrom(card.gameId))) redrawn = true
        card.width = placed.width
        card.height = placed.height
      }
      return redrawn
    },
    placeCards: (cards, laidOut, layout, moving) => {
      for (const { gameId, offset, moved, glide, inCardCluster } of cards) {
        const placed = this.placed.get(gameId)!
        placed.placeAt(offset, moved)
        if (glide) placed.glide(glide)
        placed.setInCardCluster(inCardCluster)
      }
      return this.drawLayout(laidOut, layout, moving)
    },
    cameIn: (gameId) => this.placed.get(gameId)?.cameIn(),
    showTrails: (trails) => this.trails.show(trails),
    goOut: (gameId, since, outOfView) => {
      const placed = this.takeOff(gameId)!
      placed.goOut(since, this.comingsOver, outOfView)
      this.goingOut.set(gameId, placed)
    },
    dispose: (gameId) => this.takeOff(gameId)?.dispose(),
    removeGoingOut: (gameId) => {
      this.goingOut.get(gameId)?.dispose()
      this.goingOut.delete(gameId)
    },
  }

  private readonly comingsOver = () => this.scene.comingsOver()

  private drawingFrom: CardDrawnFrom | undefined

  /**
   * What a game's card is drawn from now (see PlacedCard.draw), its game and the selection as the scene
   * shows them, filled into one object reused for every card: drawing a card keeps none of it, and a
   * sync during a pan draws every card wanted.
   */
  private drawnFrom(gameId: string): CardDrawnFrom {
    const game = this.scene.game(gameId)!
    const from = (this.drawingFrom ??= { game, color: '', hotIndicator: false, detailed: false, selected: false, scorer: undefined, pinned: undefined })
    from.game = game
    from.color = this.colorOf(game)
    from.hotIndicator = this.hotIndicatorOf(game)
    from.detailed = this.detailed
    from.selected = gameId === this.scene.selected
    from.scorer = scorerOf(this.justHappened, gameId)
    from.pinned = this.scoreCardPins?.games().includes(gameId)
    return from
  }

  /**
   * Gives the trail layer the moved cards' trails, and the map the venue clusters, card clusters and
   * footprints of a layout (see cardLayoutLayers), when they've changed enough to show (see
   * CardLayoutSubmitter). The trail layer draws the trails each frame where the cards are then. Gives
   * back the moved cards' trails, or null if the map has no source for the layout yet.
   */
  private drawLayout(laidOut: readonly CardLaidOut[], layout: CardLayout, moving: boolean): TrailOnGlobe[] | null {
    const cards = laidOut.map((card): CardOnGlobe => {
      const game = this.scene.game(card.gameId)!
      return { ...card, color: this.colorOf(game), hotIndicator: this.hotIndicatorOf(game) }
    })
    const drawing = cardLayoutDrawing(cards, layout, (x, y) => this.map.unproject([x, y]).toArray(), this.theme, this.pastEvents)
    const { trails, cardClusters, smallPins } = drawing
    this.cardClustersDrawn = cardClusters
    this.smallPinsDrawn = smallPins
    const source = this.map.getSource<GeoJSONSource>(cardLayoutSource)
    if (!source) return null
    // A dot on each card where its trail meets it, so it's plain which card a trail is.
    const starts = new Map(trails.map(({ gameId, start }) => [gameId, start]))
    for (const { gameId } of cards) this.placed.get(gameId)?.showTrailDot(starts.get(gameId) ?? null)
    this.submitter.submit(drawing, source, moving)
    return trails
  }

  /** Takes a game's card off the layout, its hover with it, for it to be disposed or go out: the one way a card laid out leaves. */
  private takeOff(gameId: string): PlacedCard | undefined {
    const placed = this.placed.get(gameId)
    if (!placed) return undefined
    if (gameId === this.hoveredGameId) this.hover(null)
    this.placed.delete(gameId)
    return placed
  }

  /** How a game shows on screen now (see cardLayout). */
  shows(gameId: string): Showing {
    return this.scene.shows(gameId)
  }

  reveal(gameIds: readonly string[]): void {
    this.scene.reveal(gameIds)
  }

  /**
   * Plays an animation on a game's card, or when there's no room for its card, over the count it's
   * in or its small pin. False when the game has none of them on screen.
   */
  animate(gameId: string, animation: PinAnimation): boolean {
    // A game whose card is on screen animates its card, though its trail meets at a card cluster.
    const showing = this.scene.shows(gameId)
    const game = this.scene.game(gameId)
    const placed = this.placed.get(gameId)
    if (showing.as === 'inCardCluster' && game) {
      const drawn = this.cardClustersDrawn.find(({ gameIds }) => gameIds[0] === showing.cardCluster[0])
      if (drawn) pulse(this.map, this.colorOf(game), drawn.lngLat, animation, 'cluster')
      return drawn !== undefined
    }
    if (showing.as === 'smallPin' && game && placed) {
      pulse(this.map, this.colorOf(game), placed.lngLat, animation, 'pin')
      return true
    }
    if (!placed) return false
    placed.pulse(animation)
    return true
  }

  /**
   * Plays a game's celebration on its score card as it finishes (see GLOSSARY.md "Celebration"):
   * confetti in its teams' colors, kept to the card. Only a card on screen celebrates; a game in a card
   * cluster or on a small pin doesn't.
   */
  celebrate(gameId: string): void {
    const game = this.scene.game(gameId)
    const placed = this.placed.get(gameId)
    if (!game || !placed || this.scene.shows(gameId).as !== 'card') return
    // In the color it played in, not Final's.
    void teamColors(game, this.colorOf({ ...game, status: 'Live' })).then((colors) => {
      if (this.placed.get(gameId) === placed) confettiOnCard(placed.element, placed.markerElement, colors)
    })
  }

  /** Draws a game's trail and venue dot bolder, and the last game's no longer (see trailLayer). */
  private hover(gameId: string | null): void {
    this.hoveredGameId = gameId
    this.trails.hover(gameId)
  }

  clear(): void {
    this.scene.clear()
    this.hover(null)
    this.cardClustersDrawn = []
    this.smallPinsDrawn = []
    this.keyboard?.clear()
  }
}

/** How far what the card layout gathers into reaches on screen (see VenueSizes), as cardLayoutLayers draws it. */
function venueSizes(theme: Theme): VenueSizes {
  const { ring } = theme.trail.venue
  return {
    dot: ring.radius + ring.width,
    // A venue cluster is drawn as a venue dot is (see cardLayoutLayers).
    venueCluster: ring.radius + ring.width,
    cardCluster: cardClusterReach(theme),
    // A pin's core and ring reach 4.25 px: two leave a little room between them before they gather.
    smallPin: 6,
  }
}
