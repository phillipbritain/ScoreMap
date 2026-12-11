import { Map as MapLibreMap, Marker, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../index.css'
import type { Game } from '../games/game'
import { cardComingDuration } from './cardComings'
import { PlacedCard, type CardDrawnFrom, type PlacedCardEvents } from './placedCard'

// MapLibre's default worker path doesn't survive Vite's bundling (see globeMap).
setWorkerUrl(workerUrl)

/** Nothing to fetch: the card only needs a map to sit on. */
const plainStyle: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#0b1526' } }],
}

let container: HTMLElement
let map: MapLibreMap

beforeEach(() => {
  container = document.createElement('div')
  container.style.cssText = 'position: relative; width: 400px; height: 300px'
  document.body.append(container)
  map = new MapLibreMap({ container, style: plainStyle, center: [0, 0], zoom: 3, attributionControl: false })
})

afterEach(() => {
  vi.restoreAllMocks()
  map.remove()
  container.remove()
})

const noEvents: PlacedCardEvents = { select: () => {}, hover: () => {} }

/** A card placed at the middle of the map, with something in it to focus. */
function place(events: PlacedCardEvents = noEvents) {
  const card = new PlacedCard(map, 'A', [0, 0], events)
  card.element.textContent = 'BUF 17 KC 21'
  return card
}

function game({ status = 'Live', away = 'BUF', home = 'KC', score = '21' }: { status?: Game['status']; away?: string; home?: string; score?: string } = {}): Game {
  return {
    id: 'A',
    league: 'NFL',
    sport: 'Football',
    startTime: '2026-10-04T17:00:00+00:00',
    status,
    delayed: false,
    endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: home, fullName: 'Kansas City Chiefs', logoUrl: null, score, rank: null, record: null, conference: null },
      away: { abbreviation: away, fullName: 'Buffalo Bills', logoUrl: null, score: '17', rank: null, record: null, conference: null },
    },
    clock: '8:12',
    period: 3,
    hot: false,
    venue: { name: 'Arrowhead Stadium', city: null, region: null, country: null, latitude: 0, longitude: 0, timeZone: null, photo: null, court: null },
    streamLinks: [],
    note: null,
    situation: null,
    keyEvents: [],
    topEvent: false,
    scoreline: null,
    espnUrl: null,
    tv: null,
  }
}

/** What a card is drawn from, its game Live and nothing else on it. */
const drawnFrom = (from: Partial<CardDrawnFrom> = {}): CardDrawnFrom => ({
  game: game(),
  color: '#f5a623',
  hotIndicator: false,
  detailed: false,
  selected: false,
  scorer: undefined,
  pinned: undefined,
  ...from,
})

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Ends the pulse playing on the card, as the browser does when its animation finishes. */
const endAnimation = (element: Element, target: Element = element) =>
  target.dispatchEvent(new AnimationEvent('animationend', { bubbles: true }))

describe('a placed card', () => {
  it('tells its owner when it is selected or hovered by a mouse', () => {
    const events = { select: vi.fn(), hover: vi.fn() }
    const card = place(events)
    card.element.click()
    card.markerElement.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    card.markerElement.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }))
    card.markerElement.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
    expect(events.select).toHaveBeenCalledOnce()
    expect(events.hover.mock.calls).toEqual([[true], [false]])
  })

  it('stays exactly on its venue as the globe moves by fractions of a pixel, as its trail does, rather than jumping from pixel to pixel', () => {
    const card = place()
    // Where the card is from its venue, on screen.
    const fromVenue = () => {
      const venue = map.project([0, 0])
      const box = card.element.getBoundingClientRect()
      return [box.left - venue.x, box.top - venue.y]
    }
    const start = fromVenue()
    for (const step of [0.3, 0.3, 0.3, 0.3]) {
      map.panBy([step, step], { animate: false })
      const [dx, dy] = fromVenue()
      expect(dx).toBeCloseTo(start[0], 1)
      expect(dy).toBeCloseTo(start[1], 1)
    }
  })

  it('is measured once it is first drawn, keeping that size, cutting short what grows after, until measured afresh', () => {
    expect(document.fonts.status).toBe('loaded')
    const card = place()
    expect([card.width, card.height]).toEqual([0, 0])
    card.draw(drawnFrom())
    const { width, height } = card
    expect(width).toBeGreaterThan(0)
    expect(height).toBeGreaterThan(0)
    expect(card.draw(drawnFrom({ game: game({ away: 'BUFFALO BILLS OF WESTERN NEW YORK', score: '121' }) }))).toBe(true)
    expect([card.width, card.height]).toEqual([width, height])
    expect(card.element.offsetWidth).toBe(width)
    card.measureAfresh()
    expect(card.width).toBeGreaterThan(width)
  })

  it('is measured afresh as it gains or loses its Situation line: turning Detailed, or its game finishing', () => {
    const card = place()
    card.draw(drawnFrom())
    const compact = card.height
    card.draw(drawnFrom({ detailed: true }))
    expect(card.height).toBeGreaterThan(compact)
    card.draw(drawnFrom({ detailed: true, game: game({ status: 'Final' }) }))
    expect(card.height).toBe(compact)
  })

  it('is redrawn only when something it is drawn from has changed', () => {
    const card = place()
    const from = drawnFrom()
    expect(card.draw(from)).toBe(true)
    const rows = card.rows
    expect(rows.map((row) => row.textContent)).toEqual(['BBUF17', 'KKC21'])
    expect(card.draw(from)).toBe(false)
    // A game given afresh, but the same card for it.
    expect(card.draw(drawnFrom({ game: game() }))).toBe(false)
    expect(card.draw(drawnFrom({ game: game({ score: '28' }) }))).toBe(true)
    expect(card.rows).toEqual(rows)
    expect(rows.map((row) => row.textContent)).toEqual(['BBUF17', 'KKC28'])
    expect(card.draw(drawnFrom({ game: game({ score: '28' }), selected: true }))).toBe(true)
  })

  it('marks whether it is pinned without being redrawn for it', () => {
    const card = place()
    card.draw(drawnFrom({ pinned: false }))
    expect(card.element.hasAttribute('data-pinnable')).toBe(true)
    expect(card.element.hasAttribute('data-pinned')).toBe(false)
    expect(card.draw(drawnFrom({ pinned: true }))).toBe(false)
    expect(card.element.hasAttribute('data-pinned')).toBe(true)
    expect(card.element.getAttribute('aria-description')).toBe('Pinned score card')
    card.draw(drawnFrom({ pinned: false }))
    expect(card.element.hasAttribute('aria-description')).toBe(false)
  })

  it('draws Live cards above the rest, and the selected card above all, as it changes', () => {
    const cards = (['Final', 'Upcoming', 'Live'] as const).map((status) => {
      const card = place()
      card.draw(drawnFrom({ game: game({ status }) }))
      return card
    })
    const [final, upcoming, live] = cards
    const stacked = (card: PlacedCard) => Number(card.markerElement.style.zIndex)
    expect(stacked(live)).toBeGreaterThan(stacked(upcoming))
    expect(stacked(upcoming)).toBeGreaterThan(stacked(final))
    final.draw(drawnFrom({ game: game({ status: 'Final' }), selected: true }))
    expect(stacked(final)).toBeGreaterThan(stacked(live))
    final.draw(drawnFrom({ game: game({ status: 'Final' }) }))
    expect(stacked(final)).toBeLessThan(stacked(upcoming))
  })

  it('puts its trail dot where its trail meets it once it is laid out, kept as it is redrawn', () => {
    const card = place()
    card.draw(drawnFrom())
    card.showTrailDot({ dx: 0, dy: -10 })
    expect(card.element.hasAttribute('data-trail-dot')).toBe(false)
    card.placeAt({ dx: 0, dy: -40 }, true)
    card.showTrailDot({ dx: 0, dy: -10 })
    expect(card.element.hasAttribute('data-trail-dot')).toBe(true)
    const dotAt = () => {
      const dot = card.element.querySelector<HTMLElement>('.score-card__trail-dot')!
      return [dot.style.getPropertyValue('--trail-dot-x'), dot.style.getPropertyValue('--trail-dot-y')]
    }
    expect(dotAt()).toEqual([`${card.width / 2}px`, `${card.height + 30}px`])
    card.draw(drawnFrom({ game: game({ score: '28' }) }))
    expect(card.element.hasAttribute('data-trail-dot')).toBe(true)
    expect(dotAt()).toEqual([`${card.width / 2}px`, `${card.height + 30}px`])
    // Drawn afresh, as when something else has changed what's in it.
    card.element.replaceChildren()
    card.draw(drawnFrom({ game: game({ score: '35' }) }))
    expect(dotAt()).toEqual([`${card.width / 2}px`, `${card.height + 30}px`])
    card.showTrailDot(null)
    expect(card.element.hasAttribute('data-trail-dot')).toBe(false)
  })

  it('keeps a pulse through a redraw, until the pulse is over', () => {
    const card = place()
    card.draw(drawnFrom())
    card.pulse('score')
    expect(card.animation).toBe('score')
    // A redraw sets the card's classes afresh, from what it's drawn with (see ScoreCardDrawing.draw).
    expect(card.draw(drawnFrom({ game: game({ score: '28' }) }))).toBe(true)
    expect(card.animation).toBe('score')
    expect(card.element.classList.contains('score-card--animate-score')).toBe(true)
    // The score inside ends its own flash first: the card's pulse plays on.
    const score = document.createElement('span')
    card.element.append(score)
    endAnimation(card.element, score)
    expect(card.animation).toBe('score')
    endAnimation(card.element)
    expect(card.animation).toBeUndefined()
  })

  it('restarts a pulse played again, and ends only the latest', () => {
    const card = place()
    card.pulse('start')
    card.pulse('score')
    expect(card.element.classList.contains('score-card--animate-start')).toBe(false)
    expect(card.element.classList.contains('score-card--animate-score')).toBe(true)
    endAnimation(card.element)
    expect(card.animation).toBeUndefined()
    expect(card.element.classList.contains('score-card--animate-score')).toBe(false)
  })

  it('comes in, and is told once it is over', async () => {
    const card = place()
    const over = vi.fn()
    card.comeIn(over)
    expect(card.markerElement.classList.contains('score-card-coming')).toBe(true)
    await vi.waitFor(() => expect(over).toHaveBeenCalledOnce())
    card.cameIn()
    expect(card.markerElement.classList.contains('score-card-coming')).toBe(false)
  })

  it('goes out from partway in, as far in as it got, taking no input meanwhile', async () => {
    const card = place()
    card.comeIn(() => {})
    card.element.focus()
    expect(document.activeElement).toBe(card.element)
    card.pulse('score')
    const over = vi.fn()
    const since = cardComingDuration - 100
    card.goOut(since, over)

    expect(card.markerElement.classList.contains('score-card-coming')).toBe(false)
    expect(card.markerElement.classList.contains('score-card-going')).toBe(true)
    expect(card.markerElement.style.animationDelay).toBe(`${-since}ms`)
    expect(card.markerElement.inert).toBe(true)
    expect(card.markerElement.getAttribute('aria-hidden')).toBe('true')
    expect(card.element.contains(document.activeElement)).toBe(false)
    expect(card.animation).toBeUndefined()
    // Only what's left of going out, not the whole of it.
    expect(over).not.toHaveBeenCalled()
    await pause(cardComingDuration - since + 60)
    expect(over).toHaveBeenCalledOnce()
    expect(card.markerElement.isConnected).toBe(true)
  })

  it('lets a new card come in while the old one, going out, is disposed: its game came back', async () => {
    const old = place()
    old.goOut(0, () => {})
    const back = place()
    back.comeIn(() => {})
    old.dispose()
    expect(old.markerElement.isConnected).toBe(false)
    expect(back.markerElement.isConnected).toBe(true)
    expect(back.markerElement.classList.contains('score-card-coming')).toBe(true)
    expect(container.querySelectorAll('.maplibregl-marker')).toHaveLength(1)
  })

  it('is disposed with its coming in still pending, its owner still told when it would have been over', async () => {
    const card = place()
    const over = vi.fn()
    const notified = new Promise<void>((resolve) => {
      card.comeIn(() => {
        over()
        resolve()
      })
    })
    card.dispose()
    expect(card.markerElement.isConnected).toBe(false)
    expect(over).not.toHaveBeenCalled()
    await notified
    expect(over).toHaveBeenCalledOnce()
    card.cameIn()
    expect(card.markerElement.isConnected).toBe(false)
  })

  it('sends focus back as it joins a card cluster, and shows again as it leaves one', () => {
    const card = place()
    card.element.focus()
    card.setInCardCluster(true)
    expect(card.markerElement.hasAttribute('data-in-card-cluster')).toBe(true)
    expect(document.activeElement).toBe(map.getCanvas())
    card.setInCardCluster(false)
    expect(card.markerElement.hasAttribute('data-in-card-cluster')).toBe(false)
  })

  describe('leaves the globe once, whichever way it leaves', () => {
    const exits: Record<string, (card: PlacedCard) => void> = {
      'no longer wanted': (card) => card.dispose(),
      'gone out': (card) => {
        card.goOut(0, () => {})
        card.dispose()
      },
      'from a card cluster': (card) => {
        card.setInCardCluster(true)
        card.dispose()
      },
      'pulsing, its coming in pending': (card) => {
        card.comeIn(() => {})
        card.pulse('start')
        card.dispose()
      },
    }

    for (const [exit, leave] of Object.entries(exits)) {
      it(exit, () => {
        const card = place()
        // From now: placing a marker removes it from wherever it was first.
        const removed = vi.spyOn(Marker.prototype, 'remove')
        card.element.focus()
        leave(card)
        card.dispose()
        expect(removed).toHaveBeenCalledOnce()
        expect(card.markerElement.isConnected).toBe(false)
        expect(document.activeElement).toBe(map.getCanvas())
        expect(card.animation).toBeUndefined()
      })
    }
  })
})
