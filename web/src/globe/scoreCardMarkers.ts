import { gameLabel } from '../games/gameLabel'
import type { RendererMap } from './renderer/rendererMap'
import type { Game } from '../games/game'
import type { PlacedGame } from '../games/placedGames'
import { noneJustHappened, scorerOf, type JustHappened } from '../games/justHappened'
import type { PinnedEvents } from '../games/pinnedEvents'
import type { Theme } from '../theme/tokens'
import type { Showing, VenueSizes } from './cardLayout'
import { cardClusterReach, type GameLayersHandle } from './gameLayers'
import { cardDisplayRestyled, type ScoreCardDisplaySettings } from './globeDisplay'
import type { GlobeKeyboard } from './globeKeyboard'
import type { PinAnimation } from './pinAnimation'
import { PlacedCard, type CardDrawnFrom } from './placedCard'
import { confettiOnCard } from '../celebration/celebration'
import { teamColors } from '../celebration/teamColors'
import type { PlaceNames } from './placeNames'
import { pulse } from './pinPulse'
import { behindGlobeTest } from './horizon'
import { traceLayout } from './layoutTrace'
import type { GlobeSettling } from './globeSettling'
import type { TrailLayer } from './trailLayer'
import { scoreCardScene, type CardsOnPage, type ScoreCardScene } from './scoreCardScene'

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

export interface ScoreCardMarkersOptions {
  map: RendererMap
  /** The theme as it is now, for how far above its venue a card sits. */
  theme: Theme
  /** Gives a game's color as it is now (see gameColor), for its card, its trail and its pulses over card clusters. */
  colorOf: (game: Game) => string
  /** Gives the names cards keep clear of. */
  placeNames: PlaceNames
  /** Draws the moved cards' trails. */
  trails: TrailLayer
  /** Mounted game layers to submit card clusters, small pins and obstacles to. */
  gameLayers: GameLayersHandle
  /** Called with a game's id when its card is selected. */
  onSelect: (gameId: string) => void
  /** The globe's settling, which the cards report to and which syncs them (see sync). */
  settling: GlobeSettling
  /** The score cards' display settings to start with, until setDisplay. */
  display: ScoreCardDisplaySettings
  scoreCardPins?: PinnedEvents
  keyboard?: GlobeKeyboard
}

/**
 * At every zoom, shows each pin near the center of the view as an HTML score card (logos,
 * abbreviations, score, clock line). Cards that would overlap are moved apart with a trail back to
 * their venue; where there's no room for them all, the rest are shown as a card cluster. The trails
 * and card clusters are drawn by the map, beneath the place names (see cardLayoutLayers).
 *
 * Which games have cards, and what becomes of them each frame, is the score card scene's (see
 * ScoreCardScene): this tells it what happens on the map, and applies what it decides to the page's
 * elements and to the map. When the cards sync is the globe's settling's (see GlobeSettling): it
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
  private readonly map: RendererMap
  private readonly gameLayers: GameLayersHandle
  private readonly theme: Theme
  private readonly colorOf: (game: Game) => string
  private readonly placeNames: PlaceNames
  private readonly trails: TrailLayer
  private readonly onSelect: (gameId: string) => void
  /** Which games have cards, and what becomes of them each frame (see ScoreCardScene). */
  private readonly scene: ScoreCardScene
  /** The globe's settling, which the cards and their scene report to, and which syncs them (see GlobeSettling). */
  private readonly settling: GlobeSettling
  private readonly scoreCardPins?: PinnedEvents
  private readonly keyboard?: GlobeKeyboard
  /**
   * The map's size on screen, until it's resized: reading it from the page for each game each frame
   * would have the browser work out the cards' styles, just moved, there and then. The map watches its
   * container's size and fires `resize` on any change (the window, or switching to and from split
   * view), and project() uses the size it had then, so this stays in step with where venues land.
   */
  private mapSize: { width: number; height: number } | null = null

  constructor({ map, theme, colorOf, placeNames, trails, gameLayers, onSelect, settling, display, scoreCardPins, keyboard }: ScoreCardMarkersOptions) {
    this.map = map
    this.gameLayers = gameLayers
    this.theme = theme
    this.colorOf = colorOf
    this.placeNames = placeNames
    this.trails = trails
    this.onSelect = onSelect
    this.scoreCardPins = scoreCardPins
    this.keyboard = keyboard
    this.settling = settling
    this.scene = scoreCardScene({
      page: this.page,
      settling,
      colorOf,
      theme,
      display,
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
   * Applies the score cards' display settings whole: measures placed cards afresh when their look
   * changed, then hands the settings to the scene to update and settle once.
   */
  setDisplay(display: ScoreCardDisplaySettings): void {
    if (cardDisplayRestyled(this.scene.display, display)) {
      for (const placed of this.placed.values()) placed.measureAfresh()
    }
    this.scene.setDisplay(display)
  }

  /** Highlights the selected game's card and its trail, if it has them. */
  setSelected(gameId: string | null): void {
    this.trails.select(gameId)
    this.scene.select(gameId)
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
    this.keyboard?.beforeSync()
    const screen = () => (this.mapSize ??= { width: map.getCanvas().clientWidth, height: map.getCanvas().clientHeight })
    this.scene.frame({
      behindGlobe: behindGlobeTest(map),
      onScreen: (lngLat) => {
        const { width, height } = screen()
        const { x, y } = map.project(lngLat)
        return x >= 0 && y >= 0 && x <= width && y <= height
      },
      venue: (lngLat) => map.project(lngLat),
      unproject: (x, y) => map.unproject([x, y]).toArray(),
      drawingTarget: () => this.gameLayers,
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
      cardClusters: this.scene.cardClusters,
      smallPins: this.scene.smallPins,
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
    placeCards: (cards) => {
      for (const { gameId, offset, moved, glide, inCardCluster, trailDot } of cards) {
        const placed = this.placed.get(gameId)!
        placed.placeAt(offset, moved)
        if (glide) placed.glide(glide)
        placed.setInCardCluster(inCardCluster)
        placed.showTrailDot(trailDot)
      }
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
    const { hotIndicator, scoreCardDetail } = this.scene.display
    const from = (this.drawingFrom ??= { game, color: '', hotIndicator: false, detailed: false, selected: false, scorer: undefined, pinned: undefined })
    from.game = game
    from.color = this.colorOf(game)
    from.hotIndicator = hotIndicator && game.hot
    from.detailed = scoreCardDetail === 'detailed'
    from.selected = gameId === this.scene.selected
    from.scorer = scorerOf(this.justHappened, gameId)
    from.pinned = this.scoreCardPins?.games().includes(gameId)
    return from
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
      const drawn = this.scene.cardClusters.find(({ gameIds }) => gameIds[0] === showing.cardCluster[0])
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
