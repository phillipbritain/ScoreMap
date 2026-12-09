import { Marker, type Map as MapLibreMap } from 'maplibre-gl'
import { focusGameNavigation } from '../games/gameFocus'
import type { Game } from '../games/game'
import { gameLabel } from '../games/gameLabel'
import type { Scorer } from '../games/scorers'
import { cardComingDuration } from './cardComings'
import { cardDotAt } from './cardDot'
import type { ScreenOffset } from './cardLayout'
import { cardMoveDuration, cardMoveEasing, type CardMove } from './cardMoves'
import type { PinAnimation } from './pinAnimation'
import { splitClock } from './clockLookProto'
import { scoreCard } from './scoreCard'
import { animationClass, ScoreCardDrawing } from './scoreCardDrawing'
import { selectedStacking, stacking } from './statusLook'

/** What a viewer does to a placed card, for whoever placed it. */
export interface PlacedCardEvents {
  /** The card was selected: clicked, or its button pressed. */
  select: () => void
  /** A mouse or pen came onto the card (true) or left it (false); a touch has no hover. */
  hover: (on: boolean) => void
  /** Optional custom focus release handler (GlobeKeyboard reconciles focus at frame end). */
  releaseFocus?: () => void
}

/** What a score card is drawn from (see PlacedCard.draw), worked out by its owner each sync. */
export interface CardDrawnFrom {
  game: Game
  /** Its game's color now (see gameColor). */
  color: string
  /** Whether it shows the hot indicator now. */
  hotIndicator: boolean
  /** Whether it's Detailed, showing its game's Situation while Live (see ScoreCardDetail). */
  detailed: boolean
  selected: boolean
  /** The game's last score, its side's score turned over to +N for what's left of its spotlight, if any. */
  scorer: Scorer | undefined
  /** Whether its event is a pinned event, or undefined where events can't be pinned. */
  pinned: boolean | undefined
}

/**
 * One game's score card on the globe, from being placed at its venue until it's disposed: its marker
 * and element, its drawing (redrawn only when what it's drawn from changes, and measured once it's
 * drawn), the pulse playing on it (kept as it's redrawn), its coming in and going out (or into view and
 * out of it), its glide as the card layout moves it, its trail dot, and letting go of keyboard focus as
 * it leaves or joins a card cluster. Whichever way it leaves the globe (no longer wanted, gone out, or
 * the globe cleared), it's through dispose, which does it all once.
 *
 * Its owner (see ScoreCardMarkers) works out what it's drawn from and where the card layout puts it;
 * its size and place are kept on it, to be read back for laying it out and for keyboard navigation.
 */
export class PlacedCard {
  readonly gameId: string

  private readonly map: MapLibreMap
  private readonly onReleaseFocus?: () => void
  /** MapLibre owns the marker element's classes and transform, so the card goes inside it. */
  private readonly marker: Marker
  /** The card's drawing in its element, which changes only what differs from the last draw. */
  private readonly drawing: ScoreCardDrawing
  /**
   * What the card was last drawn from (see draw), so it's worked out afresh only when one of them
   * changes. Kept field by field, so checking it allocates nothing on the many syncs where nothing has.
   */
  private drawnGame: Game | null = null
  private drawnColor = ''
  private drawnHotIndicator = false
  private drawnDetailed = false
  private drawnSelected = false
  private drawnScorer: Scorer | undefined = undefined
  /** Whether it was last drawn with a Situation line (see ScoreCard.situation), its size measured with it or without. */
  private drawnSituationLine = false
  /** The card last drawn into the element, so a card worked out the same as before isn't redrawn. */
  private drawn = ''
  /** The card's rows as last drawn, top first. */
  private drawnRows: Element[] = []
  /** The card's size on screen, as last measured. */
  private measured = { width: 0, height: 0 }
  /** Whether its size is set (see measure). */
  private sizeSet = false
  /** Where the card layout last put it from its venue, until it's first laid out. */
  private placedAt: ScreenOffset | null = null
  /** Whether there's no room for it now (see setInCardCluster). */
  private hidden = false
  /** The pulse playing on the card, so redrawing it (say, with its new score) doesn't cut the pulse short. */
  private playing: PinAnimation | undefined
  /** The card's glide to where the card layout last moved it, while it plays. */
  private gliding: Animation | undefined
  private disposed = false

  /** Places a card for a game at its venue, empty until it's drawn. */
  constructor(map: MapLibreMap, gameId: string, lngLat: [number, number], events: PlacedCardEvents) {
    this.map = map
    this.onReleaseFocus = events.releaseFocus
    this.gameId = gameId
    const element = document.createElement('div')
    const button = document.createElement('button')
    button.type = 'button'
    button.tabIndex = -1
    element.append(button)
    element.addEventListener('click', (event) => {
      event.stopPropagation()
      events.select()
    })
    // A mouse or pen on the card picks out its trail and venue dot; a touch has no hover (the
    // card's own hover look is CSS, for devices that hover). The card stays where it is.
    element.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'touch') events.hover(true)
    })
    element.addEventListener('pointerleave', () => events.hover(false))
    // Above the venue, its trail down to it (see cardLayout). At the venue's exact place on screen,
    // not rounded to a pixel as MapLibre's markers are by default: its trail and venue dot are drawn
    // exactly, so a rounded card would shake against them as the globe moves.
    this.marker = new Marker({ element, anchor: 'bottom', subpixelPositioning: true }).setLngLat(lngLat).addTo(map)
    this.drawing = new ScoreCardDrawing(button)
  }

  /** The marker's element, which MapLibre moves with the camera, holding the card. */
  get markerElement(): HTMLElement {
    return this.marker.getElement()
  }

  /** The card itself, drawn into (see draw). */
  get element(): HTMLElement {
    return this.marker.getElement().firstElementChild as HTMLElement
  }

  /** The card's venue. */
  get lngLat(): [number, number] {
    return this.marker.getLngLat().toArray()
  }

  /** The pulse playing on the card, if any. */
  get animation(): PinAnimation | undefined {
    return this.playing
  }

  /** The card's rows as last drawn, top first. */
  get rows(): readonly Element[] {
    return this.drawnRows
  }

  /** The card's width on screen, as last measured (see draw). */
  get width(): number {
    return this.measured.width
  }

  /** The card's height on screen, as last measured (see draw). */
  get height(): number {
    return this.measured.height
  }

  /**
   * Where the card sits from its venue: just above it, or moved aside to make room for others (see
   * cardLayout). Null until it's first laid out.
   */
  get offset(): Readonly<ScreenOffset> | null {
    return this.placedAt
  }

  /** True while there's no room for the card: its game counted in a card cluster, or shown as its small pin. */
  get inCardCluster(): boolean {
    return this.hidden
  }

  /** Moves the card to its venue, if it has moved. MapLibre moves it with the camera itself: setting it again only moves it again. */
  moveTo([longitude, latitude]: [number, number]): void {
    const at = this.marker.getLngLat()
    if (at.lng !== longitude || at.lat !== latitude) this.marker.setLngLat([longitude, latitude])
  }

  /**
   * Draws the card from these, if any of them has changed since it was last drawn: true if it was
   * redrawn. Live cards are drawn on top, as Live small pins are, and the selected card above all; the
   * side that just scored shows its +N, and a pulse playing carries on. Measured once it's drawn (see
   * measure), and measured afresh as it gains or loses a Situation line (its game starting or finishing on
   * a Detailed card, or the cards turning Detailed or Compact). Whether it's pinned is marked on it, though
   * that alone doesn't redraw it.
   */
  draw(from: Readonly<CardDrawnFrom>): boolean {
    const { game, color, hotIndicator, detailed, selected, scorer, pinned } = from
    this.markPinned(pinned)
    if (this.drawnGame === game && this.drawnColor === color && this.drawnHotIndicator === hotIndicator && this.drawnDetailed === detailed && this.drawnSelected === selected && this.drawnScorer === scorer) return false
    this.drawnGame = game
    this.drawnColor = color
    this.drawnHotIndicator = hotIndicator
    this.drawnDetailed = detailed
    this.drawnSelected = selected
    this.drawnScorer = scorer
    const card = { ...scoreCard(game, {}, detailed), hotIndicator }
    this.element.setAttribute('aria-label', gameLabel(game))
    const drawn = JSON.stringify({ card, color, selected, scorer })
    if (this.drawn === drawn) return false
    this.markerElement.style.zIndex = String(selected ? selectedStacking : stacking[card.status])
    this.drawnRows = this.drawing.draw(card, color, selected, this.playing)
    this.drawing.spotlight(game, scorer)
    splitClock(this.element) // PROTOTYPE: clockLookProto
    this.drawn = drawn
    const situationLine = card.situation !== undefined
    if (situationLine !== this.drawnSituationLine) {
      this.drawnSituationLine = situationLine
      this.unsetSize()
    }
    this.measure()
    return true
  }

  /** Measures the card's size afresh after a restyle: set again from what it shows now (see measure). */
  measureAfresh(): void {
    this.unsetSize()
    this.measure()
  }

  /** Lets the card take the size of what it shows again, until it's next measured (see measure). */
  private unsetSize(): void {
    this.sizeSet = false
    this.element.style.width = ''
    this.element.style.height = ''
  }

  /** Puts the card where the card layout has it from its venue, moved aside for its neighbors or not. */
  placeAt(offset: ScreenOffset, moved: boolean): void {
    if (offset.dx === this.placedAt?.dx && offset.dy === this.placedAt?.dy) return
    this.placedAt = offset
    this.marker.setOffset([offset.dx, offset.dy])
    this.markerElement.toggleAttribute('data-moved', moved)
  }

  /**
   * Puts the dot where the card's trail meets it, its trail starting `start` from the card's venue (see
   * cardDotAt), or takes it off while the card has no trail or hasn't been laid out. Kept as the card is
   * redrawn.
   */
  showTrailDot(start: ScreenOffset | null): void {
    const element = this.element
    const at = start && this.placedAt ? cardDotAt(start, this.placedAt, this.measured) : null
    element.toggleAttribute('data-trail-dot', at !== null)
    if (!at) return
    element.style.setProperty('--trail-dot-x', `${at.x}px`)
    element.style.setProperty('--trail-dot-y', `${at.y}px`)
  }

  /**
   * Glides the card to where it's been put (see placeAt), from as far off it as the move gives (see
   * cardMoves): the card itself is shown off its place and eased back, in place of any glide playing.
   * Played by the browser, so it takes no frames of the map's.
   */
  glide({ from }: CardMove): void {
    this.gliding?.cancel()
    this.gliding = this.element.animate([{ translate: `${from.dx}px ${from.dy}px` }, { translate: '0px 0px' }], {
      duration: cardMoveDuration,
      easing: cardMoveEasing,
    })
  }

  /**
   * Hides the card while there's no room for it (its game counted in a card cluster, or shown as its
   * small pin), or shows it again. Hidden rather than removed, so it keeps its size for laying out the
   * next frame; its focus goes back to the events list as it hides (see focusGameNavigation).
   */
  setInCardCluster(inCardCluster: boolean): void {
    if (inCardCluster === this.hidden) return
    this.hidden = inCardCluster
    if (inCardCluster) this.releaseFocus()
    this.markerElement.inert = inCardCluster
    this.markerElement.toggleAttribute('aria-hidden', inCardCluster)
    this.markerElement.toggleAttribute('data-in-card-cluster', inCardCluster)
  }

  /** Plays a pulse on the card, from the start even if one is playing; it's kept as the card is redrawn until it's over. */
  pulse(animation: PinAnimation): void {
    const element = this.element
    if (this.playing) element.classList.remove(animationClass(this.playing))
    // Reading layout between removing and adding the class restarts an animation already playing.
    void element.offsetWidth
    this.playing = animation
    element.classList.add(animationClass(animation))
    const ended = (event: AnimationEvent) => {
      // The score inside flashes too, and its end bubbles up here.
      if (event.target !== element) return
      element.removeEventListener('animationend', ended)
      if (this.playing !== animation) return
      this.playing = undefined
      element.classList.remove(animationClass(animation))
    }
    element.addEventListener('animationend', ended)
  }

  /**
   * Starts the card coming in, its game having just arrived on the board (see cardComings). `over` is
   * called once it's had time to, which is the board's to check (see CardComings.over).
   */
  comeIn(over: () => void): void {
    this.transition('score-card-coming', 0, over)
  }

  /**
   * Fades the card in, `since` milliseconds in, as it's come into view (see cardComings). `over` is
   * called once it's had time to (see CardComings.over).
   */
  appear(since: number, over: () => void): void {
    this.transition('score-card-appearing', since, over)
  }

  /** Leaves the card as it is, now it's come in or appeared. */
  cameIn(): void {
    if (!this.disposed) this.markerElement.classList.remove('score-card-coming', 'score-card-appearing')
  }

  /**
   * Starts the card going out, `since` milliseconds in (going out from partway in), until it's
   * disposed: lifting away, its game gone from the board, or fading in place, gone out of view. It
   * can't be selected or focused meanwhile. `over` is called once it's had time to go (see
   * CardComings.over).
   */
  goOut(since: number, over: () => void, outOfView = false): void {
    const element = this.markerElement
    this.releaseFocus()
    this.playing = undefined
    element.inert = true
    element.setAttribute('aria-hidden', 'true')
    this.transition(outOfView ? 'score-card-fading' : 'score-card-going', since, over)
  }

  /** Sends keyboard focus on the card back to its owner or the globe. */
  releaseFocus(): void {
    if (!this.markerElement.contains(document.activeElement)) return
    if (this.onReleaseFocus) this.onReleaseFocus()
    else focusGameNavigation(this.map.getCanvas())
  }

  /**
   * Takes the card off the globe: focus goes back to the events list, and the marker and its pulse go
   * with it. Once only: disposing it again does nothing.
   */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.releaseFocus()
    this.marker.remove()
    this.gliding?.cancel()
    this.gliding = undefined
    this.playing = undefined
  }

  /**
   * Plays a coming in or going out (or into view or out of it): the look is the CSS's class, played over cardComingDuration,
   * `delay` milliseconds in. `over` is called once it's over, even if the card has been disposed by
   * then, as which cards came in and went out is the board's to forget (see CardComings.over).
   */
  private transition(className: 'score-card-coming' | 'score-card-going' | 'score-card-appearing' | 'score-card-fading', delay: number, over: () => void): void {
    const element = this.markerElement
    element.classList.remove('score-card-coming', 'score-card-appearing')
    element.style.animationDuration = `${cardComingDuration}ms`
    element.style.animationDelay = `${-delay}ms`
    element.classList.add(className)
    setTimeout(over, cardComingDuration - delay + 20)
  }

  /**
   * Measures the card's size on screen, after it's drawn, the first time only: then its size is set,
   * so no change of score, clock or selection resizes it and nudges the cards round it (see
   * layOutCards). What no longer fits is cut short (the page's CSS). Set only once the page's fonts are
   * in, as measured in a fallback font it would be too small: until then, each time it's drawn.
   */
  private measure(): void {
    if (this.sizeSet) return
    const element = this.element
    this.measured = { width: element.offsetWidth, height: element.offsetHeight }
    if (document.fonts.status !== 'loaded') return
    this.sizeSet = true
    // A pixel more across: offsetWidth rounds, and a fraction of a pixel short would cut its text short.
    this.measured.width += 1
    element.style.boxSizing = 'border-box'
    element.style.width = `${this.measured.width}px`
    element.style.height = `${this.measured.height}px`
  }

  /** Marks the card pinned or not, for the page's CSS and assistive tech; unmarked where score cards can't be pinned. */
  private markPinned(pinned: boolean | undefined): void {
    if (pinned === undefined) return
    const element = this.element
    if (!element.hasAttribute('data-pinnable')) element.setAttribute('data-pinnable', '')
    if (element.hasAttribute('data-pinned') === pinned) return
    element.toggleAttribute('data-pinned', pinned)
    if (pinned) element.setAttribute('aria-description', 'Pinned score card')
    else element.removeAttribute('aria-description')
  }
}
