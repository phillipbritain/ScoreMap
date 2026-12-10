import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Game, GameTeam } from '../games/game'
import type { Scorer } from '../games/scorers'
import type { ScoreCard, ScoreCardRow } from './scoreCard'
import { ScoreCardDrawing } from './scoreCardDrawing'

/** A logo that loads, and one that never will. */
const logoUrl = (name: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><title>${name}</title></svg>`)}`
const missingLogo = 'data:image/png;base64,bm90IGFuIGltYWdl'

const buffalo: ScoreCardRow = { label: 'BUF', logoUrl: logoUrl('BUF'), mark: 'B', score: '17' }
const kansasCity: ScoreCardRow = { label: 'KC', logoUrl: logoUrl('KC'), mark: 'K', score: '21' }
const live: ScoreCard = { gameId: 'A', status: 'Live', rows: [buffalo, kansasCity], clockLine: 'Q3 8:12', hotIndicator: false }

let element: HTMLElement
/** The card's drawing in its element, as its placed card keeps it. */
let drawing: ScoreCardDrawing

beforeEach(() => {
  element = document.createElement('div')
  document.body.append(element)
  drawing = new ScoreCardDrawing(element)
})

afterEach(() => element.remove())

/** Draws the card, giving its rows and the nodes the draw put in or took out of it. */
function draw(card: ScoreCard, { color = '#f5a623', selected = false } = {}) {
  const changes = new MutationObserver(() => {})
  changes.observe(element, { childList: true, subtree: true })
  const rows = drawing.draw(card, color, selected)
  const records = changes.takeRecords()
  changes.disconnect()
  const added = records.flatMap((record) => [...record.addedNodes])
  const removed = records.flatMap((record) => [...record.removedNodes])
  return { rows, added, removed }
}

const logos = () => [...element.querySelectorAll('.score-card__logo')]
const text = (selector: string) => [...element.querySelectorAll(selector)].map((node) => node.textContent)

describe('drawing a score card', () => {
  it('builds the card the first time, in place of what was in its element', () => {
    element.append(document.createElement('button'))
    const { rows } = draw(live)
    expect(element.className).toBe('score-card score-card--live')
    expect(element.dataset.gameId).toBe('A')
    expect(element.style.getPropertyValue('--game-color')).toBe('#f5a623')
    expect([...element.children].map((child) => child.className)).toEqual(['score-card__team', 'score-card__team', 'score-card__clock-line', 'score-card__trail-dot'])
    expect(rows).toEqual([...element.querySelectorAll('.score-card__team')])
    expect(text('.score-card__clock')).toEqual(['Q3 8:12'])
    expect(text('.score-card__abbreviation')).toEqual(['BUF', 'KC'])
    expect(text('.score-card__score')).toEqual(['17', '21'])
  })

  it('changes a new score in its text alone, keeping every node, the logos above all', () => {
    const first = draw(live)
    const before = logos()
    const scoreText = element.querySelectorAll('.score-card__score')[1].firstChild
    const { rows, added, removed } = draw({ ...live, rows: [buffalo, { ...kansasCity, score: '28' }] })
    expect([added, removed]).toEqual([[], []])
    expect(text('.score-card__score')).toEqual(['17', '28'])
    expect(element.querySelectorAll('.score-card__score')[1].firstChild).toBe(scoreText)
    expect(logos()).toEqual(before)
    expect(rows).toEqual(first.rows)
  })

  it('changes a new clock in its text alone', () => {
    draw(live)
    const { added, removed } = draw({ ...live, clockLine: 'Q3 8:05' })
    expect([added, removed]).toEqual([[], []])
    expect(text('.score-card__clock')).toEqual(['Q3 8:05'])
  })

  it('shows the status for the clock while it has no clock line, and takes the status look, keeping its nodes', () => {
    draw(live)
    const { added, removed } = draw({ ...live, status: 'Final', clockLine: '' })
    expect([added, removed]).toEqual([[], []])
    expect(text('.score-card__clock')).toEqual(['Final'])
    expect(element.className).toBe('score-card score-card--final')
  })

  it('takes its selection, its pulse and its color as they change, keeping its nodes', () => {
    draw(live)
    const { added, removed } = draw(live, { selected: true, color: '#00ff00' })
    expect([added, removed]).toEqual([[], []])
    expect(element.classList.contains('score-card--selected')).toBe(true)
    expect(element.style.getPropertyValue('--game-color')).toBe('#00ff00')
    drawing.draw(live, '#00ff00', false, 'score')
    expect(element.className).toBe('score-card score-card--live score-card--animate-score')
    drawing.draw(live, '#00ff00', false)
    expect(element.className).toBe('score-card score-card--live')
  })

  it('puts its hot indicator on as its game turns hot, ahead of its trail dot, and takes it off as it cools', () => {
    draw(live)
    const hot = draw({ ...live, hotIndicator: true })
    expect(hot.removed).toEqual([])
    expect(hot.added).toHaveLength(1)
    expect(hot.added[0]).toBe(element.querySelector('.score-card__hot-indicator'))
    expect((hot.added[0] as Element).getAttribute('aria-hidden')).toBe('true')
    expect(element.lastElementChild?.className).toBe('score-card__trail-dot')
    expect(draw({ ...live, hotIndicator: true }).added).toEqual([])
    const cooled = draw(live)
    expect(cooled.added).toEqual([])
    expect(cooled.removed).toEqual(hot.added)
    expect(element.querySelector('.score-card__hot-indicator')).toBeNull()
  })

  it('swaps a logo that changes, keeping the other', () => {
    draw(live)
    const [buffaloLogo, kansasCityLogo] = logos()
    const { added, removed } = draw({ ...live, rows: [buffalo, { ...kansasCity, logoUrl: logoUrl('KC alternate') }] })
    expect(removed).toEqual([kansasCityLogo])
    expect(added).toHaveLength(1)
    expect(logos()).toEqual([buffaloLogo, added[0]])
    expect((added[0] as HTMLImageElement).src).toBe(logoUrl('KC alternate'))
    const dropped = draw({ ...live, rows: [buffalo, { ...kansasCity, logoUrl: null }] })
    expect(text('.score-card__logo--mark')).toEqual(['K'])
    expect(dropped.removed).toEqual(added)
  })

  it('falls back to the mark once a logo fails to load, and keeps the mark as it is redrawn', async () => {
    const failing = { ...live, rows: [buffalo, { ...kansasCity, logoUrl: missingLogo }] }
    draw(failing)
    await expect.poll(() => text('.score-card__logo--mark')).toEqual(['K'])
    const mark = element.querySelector('.score-card__logo--mark')
    const { added, removed } = draw({ ...failing, clockLine: 'Q3 7:40' })
    expect([added, removed]).toEqual([[], []])
    expect(element.querySelector('.score-card__logo--mark')).toBe(mark)
  })

  it('marks the side in possession between its abbreviation and score, moving the mark as possession changes, keeping every node', () => {
    const possessed = () => [...element.querySelectorAll('.score-card__team')].map((row) => row.classList.contains('score-card__team--possession'))
    draw({ ...live, rows: [{ ...buffalo, possession: true }, { ...kansasCity, possession: false }] })
    expect(possessed()).toEqual([true, false])
    expect([...element.querySelectorAll('.score-card__team')[1].children].map((child) => child.className)).toEqual(['score-card__logo', 'score-card__abbreviation', 'score-card__possession', 'score-card__score'])
    const { added, removed } = draw({ ...live, rows: [{ ...buffalo, possession: false }, { ...kansasCity, possession: true }] })
    expect([added, removed]).toEqual([[], []])
    expect(possessed()).toEqual([false, true])
  })

  it('keeps no room for a possession mark in a sport without possession', () => {
    draw(live)
    expect(element.querySelectorAll('.score-card__possession')).toHaveLength(0)
  })

  it('redraws a label whose rank changes, keeping the rest of its row', () => {
    draw(live)
    const [, kansasCityLogo] = logos()
    draw({ ...live, rows: [buffalo, { ...kansasCity, rank: '5' }] })
    expect(text('.score-card__abbreviation')).toEqual(['BUF', '5 KC'])
    expect(text('.score-card__rank')).toEqual(['5'])
    expect(logos()[1]).toBe(kansasCityLogo)
  })

  it("puts a Detailed card's Situation under its clock line, changing it in place and taking it away when it goes", () => {
    const detailed: ScoreCard = { ...live, situation: { kind: 'football', down: '3rd & 7', spot: 'KC 34', centered: false } }
    draw(detailed)
    expect([...element.children].map((child) => child.className)).toEqual([
      'score-card__team', 'score-card__team', 'score-card__clock-line', 'score-card__situation score-card__situation--football', 'score-card__trail-dot',
    ])
    const line = element.querySelector('.score-card__situation')
    expect(text('.score-card__situation .score-card__room-text')).toEqual(['3rd & 7', 'KC 34'])
    draw({ ...detailed, situation: { kind: 'football', down: null, spot: null, centered: true } })
    expect(element.querySelector('.score-card__situation')).toBe(line)
    expect(text('.score-card__situation .score-card__room-text')).toEqual(['', ''])
    expect(element.querySelector('.score-card__clock-line--centered')).not.toBeNull()
    draw(live)
    expect(element.querySelector('.score-card__situation')).toBeNull()
    expect(element.querySelector('.score-card__clock-line--centered')).toBeNull()
  })

  it("shows a baseball game's bases, count and outs, lighting the runners' bases and the outs made", () => {
    draw({ ...live, situation: { kind: 'baseball', count: { balls: 3, strikes: 2, outs: 1, bases: [true, false, true] }, centered: false } })
    expect(text('.score-card__count')).toEqual(['3-2'])
    const lit = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)].map((node) => node.dataset.on !== undefined)
    // Second at the top, then third and first.
    expect(lit('.score-card__base')).toEqual([false, true, true])
    expect(lit('.score-card__out')).toEqual([true, false, false])
    draw({ ...live, situation: { kind: 'baseball', count: null, centered: false } })
    expect(element.querySelector('.score-card__situation')?.childElementCount).toBe(0)
  })

  it('adds and takes away rows as a field grows and shrinks, ahead of its hot indicator', () => {
    const field = { ...live, hotIndicator: true }
    const [first] = draw(field).rows
    const third: ScoreCardRow = { label: 'K. Larson', logoUrl: null, score: '' }
    const grown = draw({ ...field, rows: [buffalo, kansasCity, third] })
    expect(grown.rows).toHaveLength(3)
    expect(grown.rows[0]).toBe(first)
    expect(grown.removed).toEqual([])
    expect(grown.added).toEqual([grown.rows[2]])
    expect([...element.children].map((child) => child.className)).toEqual([
      'score-card__team', 'score-card__team', 'score-card__team', 'score-card__clock-line', 'score-card__hot-indicator', 'score-card__trail-dot',
    ])
    const shrunk = draw(field)
    expect(shrunk.removed).toEqual([grown.rows[2]])
    expect(shrunk.rows).toEqual(grown.rows.slice(0, 2))
  })

  it('draws afresh once something else has emptied its element', () => {
    draw(live)
    element.textContent = 'BUF 17 KC 21'
    draw(live)
    expect(text('.score-card__score')).toEqual(['17', '21'])
    expect(element.lastElementChild?.className).toBe('score-card__trail-dot')
  })
})

describe("turning the scorer's score over to +N", () => {
  const away = { score: '17' } as GameTeam
  const home = { score: '21' } as GameTeam
  // Away on top (see sidesTopFirst).
  const game = { sport: 'Football', contest: { kind: 'sides', home, away } } as unknown as Game
  const turned = (rows: readonly Element[]) => rows.map((row) => row.querySelector('.score-card__score')!.classList.contains('score-card__score--turned'))
  const plus = (row: Element) => row.querySelector('.score-card__plus')
  const delay = (row: Element) => (row as HTMLElement).style.getPropertyValue('--score-plus-delay')

  it('turns the scorer’s score as it was over to its points, as far in as its spotlight is, and keeps it so through a redraw', () => {
    const scorer: Scorer = { side: 'home', points: 3, at: performance.now() - 1000 }
    const { rows } = draw(live)
    drawing.spotlight(game, scorer)
    expect(turned(rows)).toEqual([false, true])
    expect(plus(rows[1])?.textContent).toBe('+3')
    expect(rows[1].querySelector('.score-card__was')?.textContent).toBe('18')
    expect(plus(rows[0])).toBeNull()
    const started = delay(rows[1])
    expect(Number.parseFloat(started)).toBeLessThanOrEqual(-1000)
    const shown = plus(rows[1])
    const redrawn = draw({ ...live, clockLine: 'Q3 8:05' }).rows
    drawing.spotlight(game, scorer)
    expect(turned(redrawn)).toEqual([false, true])
    expect(plus(redrawn[1])).toBe(shown)
    expect(delay(redrawn[1])).toBe(started)
  })

  it('starts over for a new score by the same side, and moves to the other side when it scores', () => {
    const { rows } = draw(live)
    drawing.spotlight(game, { side: 'home', points: 3, at: performance.now() - 2000 })
    drawing.spotlight(game, { side: 'home', points: 7, at: performance.now() })
    expect(Number.parseFloat(delay(rows[1]))).toBeGreaterThan(-1000)
    expect(rows[1].querySelectorAll('.score-card__plus, .score-card__was')).toHaveLength(2)
    expect(plus(rows[1])?.textContent).toBe('+7')
    drawing.spotlight(game, { side: 'away', points: 2, at: performance.now() })
    expect(turned(rows)).toEqual([true, false])
    expect(plus(rows[1])).toBeNull()
    expect(delay(rows[1])).toBe('')
  })

  it('shows the scores again once the spotlight is over, or with no scorer', () => {
    const { rows } = draw(live)
    drawing.spotlight(game, { side: 'home', points: 3, at: performance.now() })
    drawing.spotlight(game, { side: 'home', points: 3, at: performance.now() - 60_000 })
    expect(turned(rows)).toEqual([false, false])
    drawing.spotlight(game, { side: 'away', points: 3, at: performance.now() })
    drawing.spotlight(game, undefined)
    expect(turned(rows)).toEqual([false, false])
    expect(rows.map(plus)).toEqual([null, null])
  })
})
