import type { Game } from '../games/game'
import { spotlightElapsed, type Scorer } from '../games/scorers'
import { sidesTopFirst } from '../games/sides'
import { logoFailed, shownLogo } from '../games/teamLogo'
import { statusKey } from '../theme/tokens'
import type { PinAnimation } from './pinAnimation'
import type { ScoreCard, ScoreCardRow, ScoreCardSituation } from './scoreCard'

/** The class a pulse plays by on a score card (the page's CSS). */
export const animationClass = (animation: PinAnimation) => `score-card--animate-${animation}`

/**
 * What's in a card as last drawn, so the next draw changes only what differs: a score or a clock
 * changing rewrites its text, leaving every other node (the logos' images above all) as it is.
 */
interface DrawnCard {
  color: string
  /** The clock line under the rows, and the clock in it. */
  clockLine: HTMLElement
  clock: HTMLElement
  /** A Detailed card's Situation line under the clock line, and what it shows, while it has one. */
  situation: { element: HTMLElement; drawn: string } | null
  rows: DrawnRow[]
  hotIndicator: HTMLElement | null
  trailDot: HTMLElement
}

interface DrawnRow {
  element: HTMLElement
  /** The logo shown (see shownLogo) and the mark it falls back to, as drawn. */
  logo: { url: string | null; mark: string | undefined; element: HTMLElement }
  label: { text: string; rank: string | undefined; element: HTMLElement }
  /** The possession mark's place, in a sport with possession (see ScoreCardRow.possession). */
  possession: HTMLElement | null
  score: HTMLElement
  /** The scorer the row's score is turned over to +N for (see spotlight), while it is. */
  scorer: Scorer | undefined
  /** The score as it was and the +N it's turned over to, while it is. */
  leaves: HTMLElement[]
}

/**
 * A score card's drawing, one for each card's element (see PlacedCard): it remembers what it last drew
 * there, so the next draw changes only what differs. Nothing else draws into the element; if anything
 * else has changed what's in it, it's drawn afresh.
 */
export class ScoreCardDrawing {
  private readonly element: HTMLElement
  /** What's in the card as last drawn, until it's first drawn. */
  private drawn: DrawnCard | undefined
  /** Where the trail dot is put (see placeTrailDot), kept for a card drawn afresh. */
  private trailDotAt: { x: number; y: number } | null = null

  constructor(element: HTMLElement) {
    this.element = element
  }

  /**
   * Draws the score card, giving its rows, top first. The first time it builds the card; after that it
   * changes only the text, classes and nodes that differ from what's there.
   */
  draw(card: ScoreCard, color: string, selected: boolean, animation?: PinAnimation): Element[] {
    const element = this.element
    let className = `score-card score-card--${statusKey(card.status)}`
    if (selected) className += ' score-card--selected'
    if (animation) className += ` ${animationClass(animation)}`
    if (element.className !== className) element.className = className
    if (element.dataset.gameId !== card.gameId) element.dataset.gameId = card.gameId
    const drawn = this.drawn
    // Drawn afresh the first time, or if anything else has changed what's in it.
    if (!drawn || drawn.trailDot.parentElement !== element) return this.drawAfresh(card, color)
    if (drawn.color !== color) {
      element.style.setProperty('--game-color', color)
      drawn.color = color
    }
    setText(drawn.clock, card.clockLine || card.status)
    card.rows.forEach((row, i) => {
      const before = drawn.rows[i]
      if (before) updateTeam(before, row)
      else {
        const added = team(row)
        // After the last row, ahead of the hot indicator and the trail dot.
        element.insertBefore(added.element, drawn.rows[i - 1].element.nextSibling)
        drawn.rows.push(added)
      }
    })
    for (const gone of drawn.rows.splice(card.rows.length)) gone.element.remove()
    drawn.situation = drawSituation(drawn.situation, card.situation, drawn.clockLine)
    if (card.hotIndicator && !drawn.hotIndicator) {
      drawn.hotIndicator = hotIndicatorElement()
      element.insertBefore(drawn.hotIndicator, drawn.trailDot)
    } else if (!card.hotIndicator && drawn.hotIndicator) {
      drawn.hotIndicator.remove()
      drawn.hotIndicator = null
    }
    return drawn.rows.map(({ element }) => element)
  }

  /**
   * Turns the score of the side that just scored over to +N and back, for what's left of its spotlight
   * (see scoreCard.css): started as far in as the spotlight already is, so a card first drawn partway
   * carries on rather than starting over. A row already turned for that score carries on as it is;
   * for an earlier score, it starts over; the other rows show their scores. Nothing until the card is drawn.
   */
  spotlight(game: Game, scorer: Scorer | undefined): void {
    const rows = this.drawn?.rows ?? []
    const elapsed = spotlightElapsed(scorer, performance.now())
    const scored = elapsed !== null && scorer && game.contest.kind === 'sides'
      ? rows[sidesTopFirst(game.sport, game.contest).indexOf(game.contest[scorer.side])]
      : undefined
    for (const row of rows) {
      const was = row.scorer
      if (row !== scored) {
        if (was) turnBack(row)
        continue
      }
      if (was && was.side === scorer!.side && was.at === scorer!.at) continue
      if (was) turnBack(row)
      turnOver(row, scorer!, elapsed!)
    }
  }

  /**
   * Puts the trail dot at this point on the card, from its padding box's top left. It's set on the dot
   * itself, not on the card: the card's contents inherit what's set on the card, so moving the dot there
   * restyles all of them, for every card whose trail shifts, every frame of a pan.
   */
  placeTrailDot(at: { x: number; y: number }): void {
    if (at.x === this.trailDotAt?.x && at.y === this.trailDotAt.y) return
    this.trailDotAt = at
    if (this.drawn) setTrailDot(this.drawn.trailDot, at)
  }

  private drawAfresh(card: ScoreCard, color: string): Element[] {
    const element = this.element
    // In its game's color, in place of the accent fallback in CSS.
    element.style.setProperty('--game-color', color)
    // The teams, then the clock line with the clock (or the status), under a rule.
    const rows = card.rows.map(team)
    const clockLine = document.createElement('div')
    clockLine.className = 'score-card__clock-line'
    const clock = span('score-card__clock', card.clockLine || card.status)
    clockLine.append(clock)
    element.replaceChildren(...rows.map((row) => row.element), clockLine)
    const situation = drawSituation(null, card.situation, clockLine)
    const hotIndicator = card.hotIndicator ? hotIndicatorElement() : null
    if (hotIndicator) element.append(hotIndicator)
    // Where its trail meets it, put there by its placed card (see showTrailDot).
    const trailDot = span('score-card__trail-dot', '')
    if (this.trailDotAt) setTrailDot(trailDot, this.trailDotAt)
    element.append(trailDot)
    this.drawn = { color, clockLine, clock, situation, rows, hotIndicator, trailDot }
    return rows.map((row) => row.element)
  }
}

/**
 * Draws a Detailed card's Situation line after its clock line, or takes it away (see ScoreCard.situation),
 * rebuilding what's in it only when what it shows has changed. Its down and spot keep room for the longest
 * of each, so the card, sized when first drawn, holds them all.
 */
function drawSituation(
  drawn: { element: HTMLElement; drawn: string } | null,
  situation: ScoreCardSituation | undefined,
  clockLine: HTMLElement,
): { element: HTMLElement; drawn: string } | null {
  if (!situation) {
    clockLine.classList.remove('score-card__clock-line--centered')
    drawn?.element.remove()
    return null
  }
  const key = JSON.stringify(situation)
  if (drawn?.drawn === key) return drawn
  const element = drawn?.element ?? document.createElement('div')
  element.className = `score-card__situation score-card__situation--${situation.kind}`
  clockLine.classList.toggle('score-card__clock-line--centered', situation.kind === 'football' && situation.centered)
  element.replaceChildren(...situationParts(situation))
  if (!drawn) clockLine.after(element)
  return { element, drawn: key }
}

/** The longest down and spot a football card keeps room for: "4th & 10", and a four-letter team's yard line. */
const longestDown = '4th & 10'
const longestSpot = 'NAVY 44'

function situationParts(situation: ScoreCardSituation): HTMLElement[] {
  if (situation.kind === 'football') {
    return [roomFor('score-card__down', situation.down ?? '', longestDown), roomFor('score-card__spot', situation.spot ?? '', longestSpot)]
  }
  const { count } = situation
  if (!count) return []
  const bases = span('score-card__bases', '')
  bases.setAttribute('aria-hidden', 'true')
  // Second at the top, then third at the left and first at the right.
  for (const [base, on] of [[2, count.bases[1]], [3, count.bases[2]], [1, count.bases[0]]] as const) {
    const square = span(`score-card__base score-card__base--${base}`, '')
    if (on) square.dataset.on = ''
    bases.append(square)
  }
  const outs = span('score-card__outs', '')
  outs.setAttribute('aria-hidden', 'true')
  for (let out = 0; out < 3; out++) {
    const dot = span('score-card__out', '')
    if (out < count.outs) dot.dataset.on = ''
    outs.append(dot)
  }
  return [bases, span('score-card__count', `${count.balls}-${count.strikes}`), outs]
}

/** Text in a place that keeps room for `longest` (in the page's CSS), whatever it says now. */
function roomFor(className: string, text: string, longest: string): HTMLElement {
  const place = span(className, '')
  place.dataset.room = longest
  place.append(span('score-card__room-text', text))
  return place
}

function hotIndicatorElement(): HTMLElement {
  const holo = span('score-card__hot-indicator', '')
  holo.setAttribute('aria-hidden', 'true')
  return holo
}

/**
 * Draws a row's logo on its plate; with no logo, or once it fails to load, a team's mark on the plate
 * (see logoMark), and for an entrant or a bout's side with no flag, an empty space.
 */
function drawLogo(row: DrawnRow, { logoUrl, mark }: ScoreCardRow): HTMLElement {
  const url = shownLogo(logoUrl)
  if (!url) {
    row.logo = { url, mark, element: noLogo(mark) }
    return row.logo.element
  }
  const image = document.createElement('img')
  image.className = 'score-card__logo'
  image.alt = ''
  image.addEventListener('error', () => {
    logoFailed(url)
    const fallback = noLogo(mark)
    image.replaceWith(fallback)
    // As it's drawn now, so the next draw (the logo having failed) leaves the mark as it is.
    if (row.logo.element === image) row.logo = { url: null, mark, element: fallback }
  }, { once: true })
  image.src = url
  row.logo = { url, mark, element: image }
  return image
}

function noLogo(mark: string | undefined): HTMLElement {
  if (mark) {
    const stand = span('score-card__logo score-card__logo--mark', mark)
    stand.setAttribute('aria-hidden', 'true')
    return stand
  }
  const space = span('score-card__logo', '')
  space.style.visibility = 'hidden'
  return space
}

function team(card: ScoreCardRow): DrawnRow {
  const element = document.createElement('div')
  element.className = 'score-card__team'
  const row: DrawnRow = {
    element,
    logo: { url: null, mark: undefined, element }, // drawn just below (see drawLogo)
    label: { text: card.label, rank: card.rank, element: label(card) },
    possession: null,
    score: span('score-card__score', card.score),
    scorer: undefined,
    leaves: [],
  }
  element.append(drawLogo(row, card), row.label.element, row.score)
  drawPossession(row, card)
  return row
}

/** Makes room for the possession mark in a sport with possession, before the score, and lights it for the side in possession. */
function drawPossession(row: DrawnRow, card: ScoreCardRow): void {
  if (card.possession === undefined) {
    row.possession?.remove()
    row.possession = null
    row.element.classList.remove('score-card__team--possession-slot')
    return
  }
  if (!row.possession) {
    row.possession = span('score-card__possession', '')
    row.possession.setAttribute('aria-hidden', 'true')
    row.score.before(row.possession)
    row.element.classList.add('score-card__team--possession-slot')
  }
  if (row.element.classList.contains('score-card__team--possession') !== card.possession) {
    row.element.classList.toggle('score-card__team--possession', card.possession)
  }
}

function updateTeam(row: DrawnRow, card: ScoreCardRow): void {
  drawPossession(row, card)
  if (row.logo.url !== shownLogo(card.logoUrl) || row.logo.mark !== card.mark) {
    const before = row.logo.element
    before.replaceWith(drawLogo(row, card))
  }
  if (row.label.text !== card.label || row.label.rank !== card.rank) {
    const before = row.label.element
    row.label = { text: card.label, rank: card.rank, element: label(card) }
    before.replaceWith(row.label.element)
  }
  setText(row.score, card.score)
}

function label(card: ScoreCardRow): HTMLElement {
  const label = span('score-card__abbreviation', card.label)
  if (card.rank) label.prepend(span('score-card__rank', card.rank), ' ')
  return label
}

/** Sets an element's text if it differs, in the text node it has where it has one rather than a new one. */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent === text) return
  const node = element.firstChild
  if (text && node instanceof Text && node === element.lastChild) node.data = text
  else element.textContent = text
}

function span(className: string, text: string): HTMLElement {
  const element = document.createElement('span')
  element.className = className
  element.textContent = text
  return element
}

/**
 * Turns a row's score over to +N and back (see scoreCard.css), `elapsed` ms in: the score as it was
 * turns away to +N, which turns away to the new score. The score as it was and the +N lie exactly over
 * the score, in its type, and all three run on the same clock.
 */
function turnOver(row: DrawnRow, scorer: Scorer, elapsed: number): void {
  const { element, score } = row
  const was = Number(score.textContent) - scorer.points
  const leaves = [
    span('score-card__was', Number.isFinite(was) ? String(was) : ''),
    span('score-card__plus', `+${scorer.points}`),
  ]
  // Reading layout before the class goes on starts the score's turn afresh, after an earlier one.
  const right = `${element.clientWidth - score.offsetLeft - score.offsetWidth}px`
  const top = `${score.offsetTop}px`
  const { lineHeight } = getComputedStyle(score)
  for (const leaf of leaves) {
    leaf.setAttribute('aria-hidden', 'true')
    Object.assign(leaf.style, { right, top, lineHeight })
  }
  element.append(...leaves)
  element.style.setProperty('--score-plus-delay', `${-elapsed}ms`)
  score.classList.add('score-card__score--turned')
  row.scorer = scorer
  row.leaves = leaves
}

/** Shows a row's score again, taking its +N, and the score as it was, away. */
function turnBack(row: DrawnRow): void {
  for (const leaf of row.leaves) leaf.remove()
  row.leaves = []
  row.score.classList.remove('score-card__score--turned')
  row.element.style.removeProperty('--score-plus-delay')
  row.scorer = undefined
}

function setTrailDot(dot: HTMLElement, { x, y }: { x: number; y: number }): void {
  dot.style.setProperty('--trail-dot-x', `${x}px`)
  dot.style.setProperty('--trail-dot-y', `${y}px`)
}
