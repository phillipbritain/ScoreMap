import { describe, expect, it } from 'vitest'
import type { GameStatus } from '../games/game'
import { mostCards, cardLayout, layOutCards, type CardPlacement, type CardPlacements, type CardScene, type LayoutScene, type ScreenCard, type ScreenOffset } from './cardLayout'
import { cardJump } from './cardJump'
import { cardLayoutDrawing, type CardOnGlobe } from './cardLayoutLayers'
import type { ScreenBox } from './cityNameBox'
import { gatheringRulesBroken } from './gatheringRules'
import { trailCorners, trailPoints } from './trailRoute'

const venueGap = 16
const scene: CardScene = { width: 1000, height: 800, venueGap }
// The middle of the screen, where most of these cards are, with room all round.
const mx = 500
const my = 400

// A card 106 by 60 that would sit centered at (x, y), its venue the venue gap below it as score cards sit.
const card = (gameId: string, x: number, y: number, status: GameStatus = 'Live'): ScreenCard => ({
  gameId,
  status,
  venueX: x,
  venueY: y + 30 + venueGap,
  width: 106,
  height: 60,
})

const games = (prefix: string, count: number, x: number, y: number, status: GameStatus) =>
  Array.from({ length: count }, (_, i) => card(`${prefix}${String(i).padStart(2, '0')}`, x + i, y, status))

/** A card where it ends up on screen, by its center. */
interface Box extends ScreenBox {
  gameId: string
  venueX: number
  venueY: number
}

const lay = (cards: ScreenCard[], names: ScreenBox[] = []) => layOutCards(cards, { ...scene, names })

/** How far each card that has room is moved from where it would sit. */
function shiftsOf({ cards }: CardPlacements): Map<string, ScreenOffset> {
  const shifts = new Map<string, ScreenOffset>()
  for (const [gameId, { offset, inCardCluster }] of cards) {
    if (!inCardCluster) shifts.set(gameId, { dx: offset.dx, dy: offset.dy + venueGap })
  }
  return shifts
}

const spreadCards = (cards: ScreenCard[]) => shiftsOf(lay(cards))

function boxesOf(cards: ScreenCard[], layout: CardPlacements): Box[] {
  return cards.map((c) => {
    const { offset } = layout.cards.get(c.gameId)!
    return { ...c, x: c.venueX + offset.dx, y: c.venueY + offset.dy - c.height / 2 }
  })
}

const placed = (cards: ScreenCard[], names: ScreenBox[] = []): Box[] => boxesOf(cards, lay(cards, names))

const unmoved = (cards: ScreenCard[]): Box[] =>
  cards.map((c) => ({ ...c, x: c.venueX, y: c.venueY - venueGap - c.height / 2 }))

function overlaps(a: ScreenBox, b: ScreenBox): boolean {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2
}

/** Whether the segment passes through the card's interior, including between the rounded bend's vertices. */
function lineCrossesCard(x1: number, y1: number, x2: number, y2: number, card: ScreenBox): boolean {
  const halfWidth = card.width / 2
  const halfHeight = card.height / 2
  if (Math.max(x1, x2) <= card.x - halfWidth || Math.min(x1, x2) >= card.x + halfWidth) return false
  if (Math.max(y1, y2) <= card.y - halfHeight || Math.min(y1, y2) >= card.y + halfHeight) return false
  // The segment spans the card on both axes. The line must also have card corners on opposite sides.
  const dx = x2 - x1
  const dy = y2 - y1
  if (dx === 0 && dy === 0) return true
  return Math.abs(dx * (card.y - y1) - dy * (card.x - x1)) < Math.abs(dx) * halfHeight + Math.abs(dy) * halfWidth
}

/** Whether two lines cross, other than where they only touch at an end. */
function segmentsCross(a: { x1: number; y1: number; x2: number; y2: number }, b: { x1: number; y1: number; x2: number; y2: number }): boolean {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px))
  return (
    side(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1) * side(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2) < 0 &&
    side(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1) * side(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2) < 0
  )
}

function anyOverlap(cards: ScreenBox[]): boolean {
  return cards.some((a, i) => cards.slice(i + 1).some((b) => overlaps(a, b)))
}

/** How long a moved card's trail is: from its venue to the card's nearest edge. */
const trailLength = (c: Box) =>
  Math.hypot(Math.max(0, Math.abs(c.venueX - c.x) - c.width / 2), Math.max(0, Math.abs(c.venueY - c.y) - c.height / 2))

const sitting = (c: ScreenCard) => ({
  offset: { dx: 0, dy: -venueGap },
  inCardCluster: false,
  moved: false,
  trail: { x1: c.venueX, y1: c.venueY - venueGap, x2: c.venueX, y2: c.venueY },
})

describe('layOutCards', () => {
  it('sits a card with room the venue gap above its venue, with a trail down to it', () => {
    const a = card('a', mx, my)
    expect(lay([a]).cards.get('a')).toEqual(sitting(a))
  })

  it('never brings a moved card nearer its venue than the venue gap', () => {
    const packed = [card('a', mx, my), card('b', mx, my), card('c', mx, my), card('d', mx + 20, my + 10)]
    const layout = lay(packed)
    for (const [i, c] of boxesOf(packed, layout).entries()) {
      expect(layout.cards.get(packed[i].gameId)!.trail, c.gameId).not.toBeNull()
      expect(trailLength(c), c.gameId).toBeGreaterThanOrEqual(venueGap)
    }
  })

  it('gives games at the same venue a card each, side by side, clear of the venue', () => {
    const cards = placed([card('a', mx, my), card('b', mx, my), card('c', mx, my)])
    expect(anyOverlap(cards)).toBe(false)
    for (const c of cards) {
      const coversVenue = Math.abs(c.x - c.venueX) < c.width / 2 && Math.abs(c.y - c.venueY) < c.height / 2
      expect(coversVenue, c.gameId).toBe(false)
    }
  })

  it('leaves cards that already have room where they are', () => {
    const shifts = spreadCards([card('a', mx, my), card('b', mx + 200, my), card('c', mx, my + 100)])
    for (const shift of shifts.values()) expect(shift).toEqual({ dx: 0, dy: 0 })
  })

  it('moves a card that would overlap another only as far as it needs, the shorter way', () => {
    // Side by side but overlapping across a fifth of their width: shorter to move sideways.
    const shifts = spreadCards([card('a', mx, my), card('b', mx + 90, my)])
    expect(shifts.get('a')).toEqual({ dx: 0, dy: 0 })
    expect(shifts.get('b')).toEqual({ dx: 20, dy: 0 })
  })

  it('moves a card up or down rather than sideways when venues are close, since cards are wider than tall', () => {
    const [a, b] = placed([card('a', mx, my), card('b', mx + 30, my + 10)])
    expect([a.x, a.y, b.x]).toEqual([mx, my, mx + 30])
    expect(anyOverlap([a, b])).toBe(false)
  })

  it('takes the spot with the shortest trail, beside its venue rather than above it where the move is shorter', () => {
    // A venue at the foot of the screen, so the card can't go below it, under another city's name.
    const a = card('a', mx, scene.height - 56)
    const name = { x: a.venueX, y: a.venueY - 36, width: 100, height: 50 }
    const [moved] = placed([a], [name])
    // Above the name the move would be about 60 px, beside it over 100, but the trail is shorter beside.
    expect(Math.abs(moved.x - mx)).toBeGreaterThan(100)
    expect(Math.abs(moved.y - (a.venueY - 36))).toBeLessThan(30)
    expect(trailLength(moved)).toBeLessThan(60)
  })

  it('keeps every venue in sight, moving a card off one it would cover', () => {
    // b's card sits right over a's venue.
    const packed = placed([card('a', mx, my), card('b', mx + 20, my + 60)])
    for (const c of packed) {
      for (const venue of packed) {
        const covers = Math.abs(c.x - venue.venueX) < c.width / 2 && Math.abs(c.y - venue.venueY) < c.height / 2
        expect(covers).toBe(false)
      }
    }
  })

  it('keeps trails clear of cards, moving a card a little further if its trail would cross another', () => {
    const packed = [card('a', mx, my), card('b', mx + 50, my + 20), card('c', mx + 100, my), card('d', mx + 40, my - 30), card('e', mx + 150, my + 30)]
    const before = unmoved(packed)
    const after = placed(packed)
    const trails = after.filter((c, i) => c.x !== before[i].x || c.y !== before[i].y)
    expect(trails.length).toBeGreaterThan(0)
    for (const moved of trails) {
      for (const other of after) {
        if (other === moved) continue
        expect(lineCrossesCard(moved.x, moved.y, moved.venueX, moved.venueY, other)).toBe(false)
      }
    }
  })

  it('takes the nearest spot, its trail crossing another card, when keeping clear would take it more than 40 px further', () => {
    // Two games at one venue at the foot of the screen: b can't go below, and every spot of b's whose
    // trail misses a's card (the side of it, low down, far out) is a long way off. With a narrower venue
    // gap, which leaves no room for b's trail to pass under a.
    const narrow = 6
    const at = (gameId: string) => ({ ...card(gameId, mx, scene.height - 56), venueY: scene.height - 56 + 30 + narrow })
    const pair = [at('a'), at('b')]
    const [a, b] = boxesOf(pair, layOutCards(pair, { ...scene, venueGap: narrow }))
    expect([a.x, a.y]).toEqual([mx, scene.height - 56])
    expect(trailLength(b)).toBeLessThan(65)
    expect(lineCrossesCard(b.x, b.y, b.venueX, b.venueY, a)).toBe(true)
  })

  it("draws a moved card's trail from the card's edge to its venue", () => {
    const packed = [card('a', mx, my), card('b', mx, my)]
    const layout = lay(packed)
    const after = placed(packed)
    const i = packed.findIndex((c) => layout.cards.get(c.gameId)!.moved)
    const trail = layout.cards.get(packed[i].gameId)!.trail!
    const box = after[i]
    expect([trail.x2, trail.y2]).toEqual([box.venueX, box.venueY])
    const onEdge =
      Math.abs(Math.abs(trail.x1 - box.x) - box.width / 2) < 1e-9 ||
      Math.abs(Math.abs(trail.y1 - box.y) - box.height / 2) < 1e-9
    expect(onEdge).toBe(true)
  })

  it('moves a card as far as 400 px rather than into a card cluster', () => {
    // A long name over where both cards would sit, and well out to either side.
    const name = { x: mx, y: my - 60, width: 700, height: 300 }
    const pair = [card('a', mx, my), card('b', mx, my)]
    const layout = lay(pair, [name])
    expect(layout.cardClusters).toEqual([])
    const after = boxesOf(pair, layout)
    for (const c of after) expect(overlaps(c, name)).toBe(false)
    expect(Math.max(...after.map((c) => Math.hypot(c.x - c.venueX, c.y - (c.venueY - venueGap - c.height / 2))))).toBeGreaterThan(160)
  })

  it('keeps moved cards wholly on screen', () => {
    // Games at a venue in the bottom left corner: room only up and to the right.
    const corner = games('g', 6, 40, scene.height - 50, 'Live')
    const layout = lay(corner)
    expect(layout.cardClusters).toEqual([])
    for (const [i, c] of boxesOf(corner, layout).entries()) {
      if (!layout.cards.get(corner[i].gameId)!.moved) continue
      expect(c.x - c.width / 2, c.gameId).toBeGreaterThanOrEqual(0)
      expect(c.y + c.height / 2, c.gameId).toBeLessThanOrEqual(scene.height)
    }
  })

  describe("with the names of games' cities", () => {
    const packed = [card('a', mx, my), card('b', mx + 50, my + 20), card('c', mx + 100, my), card('d', mx + 40, my - 30), card('e', mx + 150, my + 30)]
    const before = unmoved(packed)
    // Names below a, around c's venue, and where d's card would go if moved up.
    const names = [
      { x: mx, y: my + 70, width: 80, height: 24 },
      { x: mx + 100, y: my + 52, width: 70, height: 20 },
      { x: mx + 40, y: my - 110, width: 90, height: 24 },
    ]

    it('keeps cards off them', () => {
      expect(before.some((c) => names.some((name) => overlaps(c, name)))).toBe(true)
      for (const c of placed(packed, names)) {
        for (const name of names) expect(overlaps(c, name)).toBe(false)
      }
    })

    it('lets trails cross them, so a card goes past the name below its venue rather than further away', () => {
      // Two games at one venue, its city's name just below it.
      const pair = [card('a', mx, my), card('b', mx, my)]
      const below = { x: mx, y: my + 56, width: 80, height: 20 }
      const [, b] = placed(pair, [below])
      expect(b.y).toBeGreaterThan(below.y)
      expect(lineCrossesCard(b.x, b.y, b.venueX, b.venueY, below)).toBe(true)
    })

    it("still gives a card to a game whose venue is under a name, whose trail can't avoid it", () => {
      const under = [{ x: mx, y: my + 40, width: 80, height: 20 }]
      expect(shiftsOf(lay([card('a', mx, my), card('b', mx + 5, my)], under)).size).toBe(2)
    })
  })

  it('makes room for several overlapping cards', () => {
    const packed = [card('a', mx, my), card('b', mx + 50, my + 20), card('c', mx + 100, my), card('d', mx + 40, my - 30), card('e', mx + 150, my + 30)]
    expect(anyOverlap(unmoved(packed))).toBe(true)
    expect(anyOverlap(placed(packed))).toBe(false)
  })

  it('lands the same way whatever order the cards come in', () => {
    const packed = [card('a', mx, my), card('b', mx + 50, my + 20), card('c', mx + 100, my)]
    expect(lay([...packed].reverse())).toEqual(lay(packed))
  })

  it('gives every card room while there is room within reach', () => {
    const layout = lay([card('a', mx, my), card('b', mx + 5, my + 2), card('c', mx + 10, my - 3)])
    expect(shiftsOf(layout).size).toBe(3)
    expect(layout.cardClusters).toEqual([])
  })

  describe('on a small screen, with room for only a few cards', () => {
    const small: CardScene = { width: 400, height: 300, venueGap }
    const layIn = (cards: ScreenCard[]) => layOutCards(cards, small)

    it("groups games with no room for a card into a count at the first one's venue, the rest nearby joining it", () => {
      // Twenty games at nearly one spot: far more cards than fit on screen.
      const many = games('g', 20, 200, 150, 'Live')
      const layout = layIn(many)
      const { cardClusters } = layout
      expect(cardClusters).toHaveLength(1)
      expect(shiftsOf(layout).size + cardClusters[0].gameIds.length).toBe(20)
      for (const gameId of cardClusters[0].gameIds) expect(layout.cards.get(gameId)).toMatchObject({ offset: { dx: 0, dy: -venueGap }, inCardCluster: true, trail: null })
      const first = many.find((c) => c.gameId === cardClusters[0].gameIds[0])!
      expect([cardClusters[0].x, cardClusters[0].y]).toEqual([first.venueX, first.venueY])
    })

    it('gives Live games room first, so the games most worth following keep their cards', () => {
      const live = card('z', 210, 150, 'Live')
      expect(shiftsOf(layIn([...games('g', 20, 200, 150, 'Final'), live])).get('z')).toEqual({ dx: 0, dy: 0 })
    })

    it('shows a card cluster as its most prominent game, Final only when all its games are', () => {
      const mixed = [...games('g', 20, 200, 150, 'Live'), card('f', 219, 150, 'Final')]
      expect(layIn(mixed).cardClusters.map((c) => c.status)).toEqual(['Live'])
      expect(layIn(games('d', 20, 200, 150, 'Final')).cardClusters.map((c) => c.status)).toEqual(['Final'])
    })

    describe('laid out again with room for them all', () => {
      // Twenty games at nearly one spot, laid out on the small screen, then on a big one.
      const many = games('g', 20, 200, 150, 'Live')
      const first = layIn(many)
      const clustered = (layout: CardPlacements) => [...layout.cards].filter(([, { inCardCluster }]) => inCardCluster).map(([gameId]) => gameId)

      it('keeps the cards in a card cluster there, with the camera still', () => {
        expect(clustered(first).length).toBeGreaterThan(2)
        expect(clustered(layOutCards(many, scene, first.cards))).toEqual(clustered(first))
      })

      it('gives the cards in a card cluster room one a layout, taking turns, while the camera moves, and keeps the rest there once it stops', () => {
        const moving = { ...scene, moving: true }
        const second = layOutCards(many, moving, first.cards)
        const third = layOutCards(many, moving, second.cards)
        expect(clustered(second)).toHaveLength(clustered(first).length - 1)
        expect(clustered(third)).toHaveLength(clustered(first).length - 2)
        expect(clustered(layOutCards(many, scene, third.cards))).toEqual(clustered(third))
      })
    })
  })

  describe("a crowd's trails", () => {
    // Eight venues packed in a spiral, whose cards, placed one at a time, leave trails crossing.
    const crowd: ScreenCard[] = Array.from({ length: 8 }, (_, i) => ({
      gameId: `c${i}`,
      status: 'Live',
      venueX: mx + 10 * Math.sqrt(i) * Math.cos(i * 2.39996),
      venueY: my + 10 * Math.sqrt(i) * Math.sin(i * 2.39996),
      width: 106,
      height: 60,
    }))
    const moving = { ...scene, moving: true }
    // Each card's trail as a line from its center to its venue.
    const lines = (layout: CardPlacements) =>
      boxesOf(crowd, layout)
        .filter(({ gameId }) => !layout.cards.get(gameId)!.inCardCluster)
        .map((c) => ({ x1: c.x, y1: c.y, x2: c.venueX, y2: c.venueY, gameId: c.gameId }))
    const crossings = (layout: CardPlacements) => {
      const all = lines(layout)
      return all.flatMap((a, i) => all.slice(i + 1).filter((b) => segmentsCross(a, b))).length
    }

    it('are handed round once the camera is still, so they no longer cross, every card still clear of the others', () => {
      expect(crossings(layOutCards(crowd, moving))).toBeGreaterThan(0)
      const still = layOutCards(crowd, scene)
      expect(crossings(still)).toBe(0)
      expect(anyOverlap(boxesOf(crowd, still))).toBe(false)
    })

    it('leave a card above its venue where it is', () => {
      const placed = layOutCards(crowd, moving)
      const still = layOutCards(crowd, scene)
      for (const { gameId } of crowd)
        if (!placed.cards.get(gameId)!.moved) expect(still.cards.get(gameId)!.offset).toEqual(placed.cards.get(gameId)!.offset)
    })

    it('stay as they were handed round, laid out again', () => {
      const still = layOutCards(crowd, scene)
      const again = layOutCards(crowd, scene, still.cards)
      for (const { gameId } of crowd) expect(again.cards.get(gameId)!.offset).toEqual(still.cards.get(gameId)!.offset)
    })

    it('leave their cards straight away, never running along an edge, so each is plainly attached to its own', () => {
      // A spiral of forty venues, the crowd above and the pan's, laid out still and as the globe pans.
      const spiral = (frame: number): ScreenCard[] =>
        Array.from({ length: 40 }, (_, i) => ({
          gameId: `g${String(i).padStart(2, '0')}`,
          status: 'Live',
          venueX: 900 - 4 * frame + 14 * Math.sqrt(i) * Math.cos(i * 2.39996),
          venueY: my + 14 * Math.sqrt(i) * Math.sin(i * 2.39996),
          width: 106,
          height: 60,
        }))
      const layouts: [ScreenCard[], CardPlacements][] = [[crowd, layOutCards(crowd, scene)]]
      let previous: CardPlacements['cards'] = new Map()
      for (let frame = 0; frame < 100; frame += 1) {
        const cards = spiral(frame)
        const layout = layOutCards(cards, frame % 10 === 9 ? scene : moving, previous)
        layouts.push([cards, layout])
        previous = layout.cards
      }
      // Past its first few pixels, a trail keeps this far from its card's edge.
      const clearBy = 2
      const leaving = 4
      let along = 0
      for (const [cards, layout] of layouts)
        for (const box of boxesOf(cards, layout)) {
          const { trail, firstLeg, inCardCluster } = layout.cards.get(box.gameId)!
          if (inCardCluster) continue
          const corners = trailCorners({ x: trail!.x1, y: trail!.y1 }, { x: box.venueX, y: box.venueY }, firstLeg)
          let travelled = 0
          pieces: for (let i = 1; i < corners.length; i++) {
            const [a, b] = [corners[i - 1], corners[i]]
            const length = Math.hypot(b.x - a.x, b.y - a.y)
            for (let t = 0; t <= length; t += 0.5) {
              const x = a.x + ((b.x - a.x) * t) / length
              const y = a.y + ((b.y - a.y) * t) / length
              if (travelled + t > leaving && Math.abs(x - box.x) < box.width / 2 + clearBy && Math.abs(y - box.y) < box.height / 2 + clearBy) {
                along++
                break pieces
              }
            }
            travelled += length
          }
        }
      expect(along).toBe(0)
    })

    it("are routed round the cards in a trail's way, where a line from the card's edge straight to its venue would cross them", () => {
      // Forty venues packed in a spiral, as the crowd above: room enough round them for some trails to go round.
      const forty: ScreenCard[] = Array.from({ length: 40 }, (_, i) => ({
        gameId: `f${String(i).padStart(2, '0')}`,
        status: 'Live',
        venueX: mx + 10 * Math.sqrt(i) * Math.cos(i * 2.39996),
        venueY: my + 10 * Math.sqrt(i) * Math.sin(i * 2.39996),
        width: 106,
        height: 60,
      }))
      const still = layOutCards(forty, scene)
      const boxes = boxesOf(forty, still).filter(({ gameId }) => !still.cards.get(gameId)!.inCardCluster)
      const crossed = (corners: { x: number; y: number }[], own: string) =>
        boxes.filter(
          (other) =>
            other.gameId !== own &&
            corners.some((corner, i) => i > 0 && lineCrossesCard(corners[i - 1].x, corners[i - 1].y, corner.x, corner.y, other)),
        ).length
      let straight = 0
      let routed = 0
      for (const box of boxes) {
        const { trail, firstLeg } = still.cards.get(box.gameId)!
        const venue = { x: box.venueX, y: box.venueY }
        // Straight from where a line from the center to the venue leaves the card, as trails ran before.
        const edge = Math.min(1, box.width / 2 / Math.abs(box.venueX - box.x), box.height / 2 / Math.abs(box.venueY - box.y))
        const facing = { x: box.x + (box.venueX - box.x) * edge, y: box.y + (box.venueY - box.y) * edge }
        straight += crossed([facing, venue], box.gameId)
        routed += crossed(trailCorners({ x: trail!.x1, y: trail!.y1 }, venue, firstLeg), box.gameId)
      }
      expect(routed).toBeLessThan(straight)
    })
  })

  describe('laid out again, as the globe turns', () => {
    // Laid out only as the camera moves: once it's still, the cards hold (see 'with the camera still').
    const turning: CardScene = { ...scene, moving: true }
    // Two games at one venue: b is moved aside, below the venue.
    const pair = [card('a', mx, my), card('b', mx, my)]
    const lastTime = (shifts: Record<string, ScreenOffset>) =>
      new Map(
        Object.entries(shifts).map(([gameId, { dx, dy }]) => [gameId, { offset: { dx, dy: dy - venueGap }, inCardCluster: false, moved: dx !== 0 || dy !== 0, trail: null }]),
      )
    const trailOf = (shift: ScreenOffset) => {
      const b = { ...pair[1], x: pair[1].venueX + shift.dx, y: pair[1].venueY - venueGap - 30 + shift.dy }
      return trailLength(b)
    }

    it('keeps a moved card where it was while that still has room, rather than jumping to a spot a little nearer', () => {
      const nearest = spreadCards(pair).get('b')!
      const lower = { dx: 0, dy: nearest.dy + 24 }
      expect(trailOf(lower) - trailOf(nearest)).toBeLessThan(40)
      const layout = layOutCards(pair, turning, lastTime({ a: { dx: 0, dy: 0 }, b: lower }))
      expect(shiftsOf(layout).get('b')).toEqual(lower)
    })

    it('keeps a moved card within 80 px of its venue where it was while that still has room, however much nearer a spot opens up', () => {
      const nearest = spreadCards(pair).get('b')!
      const out = { dx: 0, dy: nearest.dy + 60 }
      expect(trailOf(out)).toBeLessThanOrEqual(80)
      expect(trailOf(out) - trailOf(nearest)).toBeGreaterThanOrEqual(60)
      const layout = layOutCards(pair, turning, lastTime({ a: { dx: 0, dy: 0 }, b: out }))
      expect(shiftsOf(layout).get('b')).toEqual(out)
    })

    it('brings a moved card further than 80 px from its venue nearer, where there is room', () => {
      const nearest = spreadCards(pair).get('b')!
      const far = { dx: 0, dy: nearest.dy + 160 }
      expect(trailOf(far)).toBeGreaterThan(80)
      const layout = layOutCards(pair, turning, lastTime({ a: { dx: 0, dy: 0 }, b: far }))
      expect(shiftsOf(layout).get('b')).toEqual(nearest)
      expect(anyOverlap(boxesOf(pair, layout))).toBe(false)
    })

    it('brings a moved card further than 80 px from its venue nearer, clear of a name where it would come nearest', () => {
      const nearest = spreadCards(pair).get('b')!
      const far = { dx: 0, dy: nearest.dy + 160 }
      const [, b] = boxesOf(pair, layOutCards(pair, turning, lastTime({ a: { dx: 0, dy: 0 }, b: nearest })))
      const name = { x: b.x, y: b.y, width: 60, height: 20 }
      const layout = layOutCards(pair, { ...turning, names: [name] }, lastTime({ a: { dx: 0, dy: 0 }, b: far }))
      const came = shiftsOf(layout).get('b')!
      expect(trailOf(came)).toBeLessThan(trailOf(far))
      expect(came).not.toEqual(nearest)
      const boxes = boxesOf(pair, layout)
      expect(anyOverlap(boxes)).toBe(false)
      expect(boxes.some((box) => overlaps(box, name))).toBe(false)
    })

    it('keeps a card where it was rather than let a more prominent card looking for room take its spot', () => {
      // Two games at one venue; a city's name turns up over it, so the Live card there has to move.
      const live = card('live', mx, my)
      const upcoming = card('upcoming', mx, my, 'Upcoming')
      const over = [{ x: mx, y: my, width: 80, height: 20 }]
      // Where the Live card would go, had it the venue to itself, is where the Upcoming card was.
      const taken = shiftsOf(lay([live], over)).get('live')!
      const layout = layOutCards([live, upcoming], { ...turning, names: over }, lastTime({ live: { dx: 0, dy: 0 }, upcoming: taken }))
      expect(shiftsOf(layout).get('upcoming')).toEqual(taken)
      expect(shiftsOf(layout).get('live')).not.toEqual(taken)
      expect(anyOverlap(boxesOf([live, upcoming], layout))).toBe(false)
    })

    it('keeps a moved card where it was as the globe turns its neighbor a pixel closer', () => {
      // b moved down the venue gap below its venue; as the globe turns, b's venue edges a pixel higher than a's.
      const b = { dx: 0, dy: 92 }
      expect(shiftsOf(lay([card('a', mx, my), card('b', mx + 1, my)])).get('b')).toEqual(b)
      const layout = layOutCards([card('a', mx, my), card('b', mx + 1, my - 1)], turning, lastTime({ a: { dx: 0, dy: 0 }, b }))
      expect(shiftsOf(layout).get('b')).toEqual(b)
    })

    it('keeps a card above its venue, whatever fraction of a pixel its venue is at', () => {
      // Venues as the globe had them, just off the top of the screen, which once put the card's own
      // venue a rounding error inside the card above it.
      const at = (venueX: number, venueY: number): ScreenCard => ({ gameId: 'a', status: 'Live', venueX, venueY, width: 94, height: 61 })
      const frames = [at(526.7053513415644, -53.395523840588766), at(523.7689444446646, -53.4684770992202)]
      for (const frame of frames) expect(lay([frame]).cards.get('a')).toEqual(sitting(frame))
    })

    it('moves a card back over its venue once there is room there', () => {
      const layout = layOutCards([card('b', mx, my)], turning, lastTime({ b: { dx: 0, dy: 80 } }))
      expect(shiftsOf(layout).get('b')).toEqual({ dx: 0, dy: 0 })
    })

    it('holds a fitting offset and makes the shortest move when a city label blocks it', () => {
      const previous = lastTime({ b: { dx: 0, dy: 160 } })
      const showing = [card('b', mx, my)]
      const fewerAdjustments: CardScene = { ...turning, cardPositionPriority: 'fewer-adjustments' }
      const held = layOutCards(showing, fewerAdjustments, previous)
      expect(shiftsOf(held).get('b')).toEqual({ dx: 0, dy: 160 })

      const names = [{ x: mx, y: my + 160, width: 80, height: 24 }]
      const moved = layOutCards(showing, { ...fewerAdjustments, names }, held.cards)
      const shift = shiftsOf(moved).get('b')!
      expect(Math.hypot(shift.dx, shift.dy - 160)).toBeLessThanOrEqual(48)
      expect(overlaps(boxesOf(showing, moved)[0], names[0])).toBe(false)
    })

    it('moves a card from where it was once that has no room', () => {
      const below = { dx: 0, dy: 80 }
      const blocking = { x: mx, y: my + 80, width: 80, height: 24 }
      const layout = layOutCards(pair, { ...turning, names: [blocking] }, lastTime({ a: { dx: 0, dy: 0 }, b: below }))
      expect(shiftsOf(layout).get('b')).not.toEqual(below)
      expect(anyOverlap(placed(pair, [blocking]))).toBe(false)
    })

    it('pushes cards along as the globe turns the last of a row off screen, rather than send it across the crowd', () => {
      // Four games at one venue, in a strip of screen with no room above or below their cards: a sits
      // over the venue, the rest in a row to its right, out to the screen's edge. A city's name fills
      // the strip to their left, so they can't come nearer the venue that way (see 'comes nearer').
      const strip: CardScene = { width: 1000, height: 140, venueGap, moving: true, names: [{ x: 270, y: 70, width: 540, height: 140 }] }
      const row = (x: number) => ['a', 'b', 'c', 'd'].map((gameId) => card(gameId, x, 64))
      const was = { a: { dx: 0, dy: 0 }, b: { dx: 120, dy: 0 }, c: { dx: 230, dy: 0 }, d: { dx: 340, dy: 0 } }
      const before = row(600)
      expect(boxesOf(before, layOutCards(before, strip, lastTime(was))).map(({ x, width }) => x + width / 2)).toEqual([653, 773, 883, 993])

      // The globe turns the row 15 px right: d would reach 8 px off screen, and every spot near it is taken.
      const now = row(615)
      const layout = layOutCards(now, strip, lastTime(was))
      const shifts = shiftsOf(layout)
      for (const [gameId, shift] of Object.entries(was)) {
        const moved = shifts.get(gameId)!
        expect(Math.hypot(moved.dx - shift.dx, moved.dy - shift.dy), gameId).toBeLessThanOrEqual(cardJump)
      }
      const after = boxesOf(now, layout)
      expect(anyOverlap(after)).toBe(false)
      for (const c of after) expect(c.x + c.width / 2, c.gameId).toBeLessThanOrEqual(strip.width)
    })

    it('keeps cards anchored as the globe pans across a crowd of venues', () => {
      // Forty venues packed in a spiral, panned across the screen 4 px a frame and spreading a little
      // as they go, as a globe's venues shift against each other while it turns.
      const statuses: GameStatus[] = ['Live', 'Upcoming', 'Final']
      const crowd = (frame: number): ScreenCard[] =>
        Array.from({ length: 40 }, (_, i) => {
          const r = 14 * Math.sqrt(i) * (1 + frame / 1000)
          const angle = i * 2.39996
          return {
            gameId: `g${String(i).padStart(2, '0')}`,
            status: statuses[i % 3],
            venueX: 900 - 4 * frame + r * Math.cos(angle),
            venueY: my + r * Math.sin(angle),
            width: 106,
            height: 60,
          }
        })
      const panning = { ...scene, moving: true }
      // How far a card is from its venue, placed so.
      const fromVenue = ({ venueX, venueY, height, width }: ScreenCard, { offset }: CardPlacement) =>
        trailLength({ gameId: '', venueX, venueY, width, height, x: venueX + offset.dx, y: venueY + offset.dy - height / 2 })
      // How often a card with its venue on screen leaps further than a jump from where it was, other
      // than to come nearer its venue, as a card far from it does where there's room (see arrange).
      let jumps = 0
      let previous: CardPlacements['cards'] = new Map()
      for (let frame = 0; frame < 100; frame++) {
        const cards = crowd(frame)
        const layout = layOutCards(cards, panning, previous)
        for (const card of cards) {
          const { gameId, venueX, venueY } = card
          const was = previous.get(gameId)
          const now = layout.cards.get(gameId)!
          if (!was || was.inCardCluster || now.inCardCluster) continue
          const onScreen = venueX >= 0 && venueX <= scene.width && venueY >= 0 && venueY <= scene.height
          const jumped = Math.hypot(now.offset.dx - was.offset.dx, now.offset.dy - was.offset.dy) > cardJump
          if (onScreen && jumped && fromVenue(card, now) >= fromVenue(card, was)) jumps++
        }
        previous = layout.cards
      }
      // No jumpier than the layout is now. Before #88 (21) it made 130 here, and after it 5; a change
      // that makes fewer should lower this, so the next one can't make more unseen.
      expect(jumps).toBeLessThanOrEqual(5)
    })

    it('keeps trails leaving their cards where they did, and bending the same way, as the globe pans', () => {
      // The forty venues of the pan above.
      const statuses: GameStatus[] = ['Live', 'Upcoming', 'Final']
      const crowd = (frame: number): ScreenCard[] =>
        Array.from({ length: 40 }, (_, i) => {
          const r = 14 * Math.sqrt(i) * (1 + frame / 1000)
          const angle = i * 2.39996
          return {
            gameId: `g${String(i).padStart(2, '0')}`,
            status: statuses[i % 3],
            venueX: 900 - 4 * frame + r * Math.cos(angle),
            venueY: my + r * Math.sin(angle),
            width: 106,
            height: 60,
          }
        })
      const panning = { ...scene, moving: true }
      // How often a trail leaps to another part of its card, or turns the other way first.
      let flips = 0
      let previous: CardPlacements['cards'] = new Map()
      for (let frame = 0; frame < 100; frame++) {
        const cards = crowd(frame)
        const layout = layOutCards(cards, panning, previous)
        for (const { gameId, venueX, venueY } of cards) {
          const was = previous.get(gameId)
          const now = layout.cards.get(gameId)!
          if (!was?.trail || !now.trail) continue
          // A card that jumped, to come nearer its venue or for room, takes its trail along: only the trails of cards that stayed count.
          if (Math.hypot(now.offset.dx - was.offset.dx, now.offset.dy - was.offset.dy) > cardJump) continue
          // Where the trail leaves the card, from the card's bottom center.
          const leaves = ({ trail, offset }: typeof now) => ({ x: trail!.x1 - venueX - offset.dx, y: trail!.y1 - venueY - offset.dy })
          const [before, after] = [leaves(was), leaves(now)]
          if (Math.hypot(after.x - before.x, after.y - before.y) > 8) flips++
          if ((was.firstLeg ?? 'straight') !== (now.firstLeg ?? 'straight')) flips++
        }
        previous = layout.cards
      }
      // No jumpier than the layout is now: trails routed afresh every frame made 54 here.
      expect(flips).toBeLessThanOrEqual(6)
    })
  })

  describe('with the camera still, laid out before', () => {
    // b moved aside, 160 px further than it need be; c in a card cluster; d's game given for the first time.
    const pair = [card('a', mx, my), card('b', mx, my)]
    const nearest = () => spreadCards(pair).get('b')!
    const far = () => ({ dx: 0, dy: nearest().dy + 160 })
    const before = (): CardPlacements['cards'] =>
      new Map([
        ['a', { offset: { dx: 0, dy: -venueGap }, inCardCluster: false, moved: false, trail: null }],
        ['b', { offset: { dx: far().dx, dy: far().dy - venueGap }, inCardCluster: false, moved: true, trail: { x1: mx, y1: my + 200, x2: mx, y2: my + 46 } }],
      ])

    it('holds every card where it was, trail and all, however much nearer a spot or its venue is', () => {
      const was = before()
      const layout = layOutCards(pair, scene, was)
      expect(layout.cards).toEqual(was)
      // Even with a's game gone, which leaves room over b's venue.
      expect(layOutCards([pair[1]], scene, was).cards.get('b')).toEqual(was.get('b'))
    })

    it('keeps a card cluster as it was, though there is room for its cards', () => {
      const was = new Map([...before(), ['c', { offset: { dx: 0, dy: -venueGap }, inCardCluster: true, moved: false, trail: null, lookedAgo: 3 }]])
      const cards = [...pair, card('c', mx + 300, my - 200, 'Final')]
      const layout = layOutCards(cards, scene, was)
      expect(layout.cards.get('c')).toEqual(was.get('c'))
      expect(layout.cardClusters).toEqual([{ gameIds: ['c'], status: 'Final', x: cards[2].venueX, y: cards[2].venueY }])
    })

    it('places a game given for the first time clear of the cards there, moving none of them', () => {
      const was = before()
      const cards = [...pair, card('d', mx, my)]
      const layout = layOutCards(cards, scene, was)
      for (const gameId of ['a', 'b']) expect(layout.cards.get(gameId)).toEqual(was.get(gameId))
      expect(layout.cards.get('d')!.inCardCluster).toBe(false)
      expect(anyOverlap(boxesOf(cards, layout))).toBe(false)
    })
  })

  it("leaves cards well off screen where they'd sit, however they overlap", () => {
    const { cards, cardClusters } = lay([card('a', -500, 100), card('b', -500, 100), card('c', 400, 1200)])
    for (const placement of cards.values()) expect(placement).toMatchObject({ offset: { dx: 0, dy: -venueGap }, moved: false })
    expect(cardClusters).toEqual([])
  })
})

describe('cardLayout', () => {
  // A venue dot reaches 6 pixels from its venue, ring and all; a venue cluster 12; a card cluster 15.
  const venueSizes = { dot: 6, venueCluster: 12, cardCluster: 15 }
  const big: LayoutScene = { ...scene, venueSizes }
  // A card 106 by 60 for a game at this venue.
  const at = (gameId: string, venueX: number, venueY: number, status: GameStatus = 'Live'): ScreenCard => ({
    gameId,
    status,
    venueX,
    venueY,
    width: 106,
    height: 60,
  })
  // A name over the whole screen, so no game has room for its card.
  const noRoomAnywhere: LayoutScene = { ...big, names: [{ x: 500, y: 400, width: 3000, height: 3000 }] }
  // A strip with room for one card, sitting above a venue at (65, 90).
  const strip: LayoutScene = { width: 130, height: 100, venueGap, venueSizes }

  const laidOut = (cards: ScreenCard[], with_: LayoutScene) => {
    const layout = cardLayout()
    layout.layOut(cards, with_)
    return layout
  }
  const kinds = (layout: ReturnType<typeof cardLayout>) => layout.gatherings().map(({ kind, trails, noRoom, at }) => ({ kind, trails, noRoom, at }))

  describe('gathering', () => {
    it.each(['fresh', 'held'])('routes the drawn trail to its venue cluster clear of every other score card with %s placements', (frame) => {
      const venues = [[503, 351], [485, 355], [502, 348], [511, 362], [488, 364]]
      const cards: CardOnGlobe[] = venues.map(([x, y], i) => ({
        ...at('abcde'[i], x, y), width: 84, height: 56, lngLat: [x, y], color: '#aaaaaa', hotIndicator: false,
      }))
      const scene = { width: 1000, height: 700, venueGap, venueSizes: { dot: 5, venueCluster: 5, cardCluster: 8, smallPin: 6 } }
      const layout = cardLayout()
      // Hold the same placements from a frame in which the dots were too small to gather.
      if (frame === 'held') layout.layOut(cards, { ...scene, venueSizes: { ...scene.venueSizes, dot: 1 } })
      layout.layOut(cards, scene)
      const { trails } = cardLayoutDrawing(cards, layout, (x, y) => [x, y])
      const trail = trails.find(({ gameId }) => gameId === 'e')!
      expect(trail.end).toEqual([486.5, 359.5])
      const from = { x: trail.venue[0] + trail.start.dx, y: trail.venue[1] + trail.start.dy }
      const points = trailPoints(from, { x: trail.end[0], y: trail.end[1] }, trail.firstLeg)
      for (const card of cards.filter(({ gameId }) => gameId !== trail.gameId)) {
        const showing = layout.shows(card.gameId)
        expect.assert(showing.as === 'card')
        const box = { ...card, x: card.venueX + showing.offset.dx, y: card.venueY + showing.offset.dy - card.height / 2 }
        const crosses = points.some((p, i) => i > 0 && lineCrossesCard(points[i - 1].x, points[i - 1].y, p.x, p.y, box))
        expect(crosses, `trail ${trail.gameId} crosses score card ${card.gameId}`).toBe(false)
      }
    })

    it("gives a lone game with no room that nothing gathers in as its small pin, at its venue, and no card cluster", () => {
      const layout = laidOut([at('a', 65, 90), at('c', 160, 90)], strip)
      expect(layout.shows('c')).toEqual({ as: 'smallPin' })
      expect(layout.cardClusters()).toEqual([])
      expect(kinds(layout)).toEqual([
        { kind: 'venueDot', trails: ['a'], noRoom: [], at: { venueOf: 'a' } },
        { kind: 'smallPin', trails: [], noRoom: ['c'], at: { venueOf: 'c' } },
      ])
    })

    it("makes a card cluster of two of a game with no room and another game's venue dot it would overlap, the trail meeting at it", () => {
      const layout = laidOut([at('a', 65, 90), at('c', 70, 90)], strip)
      expect(layout.shows('c')).toEqual({ as: 'inCardCluster', cardCluster: ['c', 'a'] })
      expect(layout.shows('a')).toMatchObject({ as: 'card', cardCluster: ['c', 'a'] })
      expect(layout.cardClusters()).toEqual([['c', 'a']])
      expect(kinds(layout)).toEqual([{ kind: 'cardCluster', trails: ['a'], noRoom: ['c'], at: { x: 67.5, y: 90 } }])
    })

    it("counts games with no room near each other in one card cluster at the first one's venue, while nothing overlaps it", () => {
      const layout = laidOut([at('p', 500, 400), at('q', 500, 400)], noRoomAnywhere)
      expect(layout.cardClusters()).toEqual([['p', 'q']])
      expect(kinds(layout)).toEqual([{ kind: 'cardCluster', trails: [], noRoom: ['p', 'q'], at: { venueOf: 'p' } }])
    })

    it('keeps the pins of games with no room apart, gathering only those that would overlap, when only overlapping pins gather', () => {
      // A small pin reaching 6 px each way, a card cluster 15.
      const onlyOverlapping = { ...noRoomAnywhere, gatherOnlyOverlapping: true, venueSizes: { ...venueSizes, smallPin: 6 } }
      // 35 px apart: one count with cardClusterRadius, but two pins don't overlap.
      const apart = laidOut([at('p', 500, 400), at('q', 535, 400)], onlyOverlapping)
      expect(apart.shows('p')).toEqual({ as: 'smallPin' })
      expect(apart.shows('q')).toEqual({ as: 'smallPin' })
      expect(laidOut([at('p', 500, 400), at('q', 535, 400)], noRoomAnywhere).cardClusters()).toEqual([['p', 'q']])
      // 14 px apart: two card clusters' reach would overlap, two pins' don't.
      expect(laidOut([at('p', 500, 400), at('q', 514, 400)], onlyOverlapping).shows('q')).toEqual({ as: 'smallPin' })
      // 10 px apart, they do.
      const near = laidOut([at('p', 500, 400), at('q', 510, 400)], onlyOverlapping)
      expect(kinds(near)).toEqual([{ kind: 'cardCluster', trails: [], noRoom: ['p', 'q'], at: { x: 505, y: 400 } }])
    })

    it('gathers the same crowd the same way on moving and still frames, in both globe view and split view', () => {
      const crowd = [at('p', 500, 400, 'Final'), at('q', 530, 400, 'Live'), at('r', 530, 400, 'Upcoming')]
      for (const view of [noRoomAnywhere, { ...noRoomAnywhere, gatherOnlyOverlapping: true, venueSizes: { ...venueSizes, smallPin: 6 } }]) {
        const layout = cardLayout()
        layout.layOut(crowd, { ...view, moving: true })
        const onMoving = { clusters: layout.cardClusters(), gatherings: kinds(layout) }
        layout.layOut(crowd, { ...view, moving: false })
        const onStill = { clusters: layout.cardClusters(), gatherings: kinds(layout) }
        expect(onStill).toEqual(onMoving)
      }
    })

    it('gathers card clusters that would overlap into one, in the middle of their venues', () => {
      // 45 px apart: too far for one count (see cardClusterRadius), but two card clusters 25 px wide overlap.
      const layout = laidOut([at('p', 500, 400), at('u', 545, 400)], { ...noRoomAnywhere, venueSizes: { ...venueSizes, cardCluster: 25 } })
      expect(kinds(layout)).toEqual([{ kind: 'cardCluster', trails: [], noRoom: ['p', 'u'], at: { x: 522.5, y: 400 } }])
    })

    it('has the trails of cards at one venue meet at a venue cluster there, with no dots of their own', () => {
      const layout = laidOut([at('a', 500, 400), at('b', 500, 400)], big)
      expect(kinds(layout)).toEqual([{ kind: 'venueCluster', trails: ['a', 'b'], noRoom: [], at: { x: 500, y: 400 } }])
      expect(layout.shows('b')).toMatchObject({ as: 'card', moved: true })
    })

    it('gathers venue dots that would overlap into a venue cluster in the middle of their venues, leaving a dot clear of them alone', () => {
      const layout = laidOut([at('e', 500, 400, 'Upcoming'), at('f', 510, 400), at('g', 600, 400)], big)
      expect(kinds(layout)).toEqual([
        { kind: 'venueCluster', trails: ['e', 'f'], noRoom: [], at: { x: 505, y: 400 } },
        { kind: 'venueDot', trails: ['g'], noRoom: [], at: { venueOf: 'g' } },
      ])
    })

    it('gathers into a venue cluster a dot it would overlap, though the dot is clear of each dot in it', () => {
      // h is 12 pixels from f, just clear of its dot, but 17 from the middle of e and f, where the
      // venue cluster reaches 12.
      const layout = laidOut([at('e', 500, 400), at('f', 510, 400), at('h', 522, 400)], big)
      expect(kinds(layout).map(({ kind, trails }) => [kind, trails])).toEqual([['venueCluster', ['e', 'f', 'h']]])
    })

    describe('a card cluster that venue dots would overlap', () => {
      // Room for two cards: r's above its venue, s's moved aside. p and q, less prominent, have none,
      // their card cluster between r's and s's venues.
      const crowd = [at('p', 200, 90, 'Final'), at('q', 200, 90, 'Final'), at('r', 190, 90), at('s', 210, 90)]
      const layout = laidOut(crowd, { width: 300, height: 100, venueGap, venueSizes })

      it('becomes one card cluster in the middle of all their venues, counting every game, those with no room first', () => {
        expect(kinds(layout)).toEqual([{ kind: 'cardCluster', trails: ['r', 's'], noRoom: ['p', 'q'], at: { x: 200, y: 90 } }])
        expect(layout.cardClusters()).toEqual([['p', 'q', 'r', 's']])
      })

      it('shows the games with cards as their cards, their trails meeting at it, and the rest in it', () => {
        expect(['p', 'q', 'r', 's'].map((id) => layout.shows(id))).toEqual([
          { as: 'inCardCluster', cardCluster: ['p', 'q', 'r', 's'] },
          { as: 'inCardCluster', cardCluster: ['p', 'q', 'r', 's'] },
          expect.objectContaining({ as: 'card', moved: false, cardCluster: ['p', 'q', 'r', 's'] }),
          expect.objectContaining({ as: 'card', moved: true, cardCluster: ['p', 'q', 'r', 's'] }),
        ])
      })
    })
  })

  it("doesn't lay out a game it isn't given, nor one given last frame but not this", () => {
    const layout = laidOut([at('a', 500, 400), at('b', 500, 400)], big)
    expect(layout.shows('z')).toEqual({ as: 'notLaidOut' })
    expect(layout.layOut([at('a', 500, 400)], big)).toBe(true)
    expect(layout.shows('b')).toEqual({ as: 'notLaidOut' })
    expect(kinds(layout)).toEqual([{ kind: 'venueDot', trails: ['a'], noRoom: [], at: { venueOf: 'a' } }])
  })

  describe('frame after frame', () => {
    it('keeps cards where they were as the globe turns their venues a pixel, and says nothing changed', () => {
      const layout = cardLayout()
      expect(layout.layOut([at('a', 500, 400), at('b', 500, 400)], big)).toBe(true)
      const b = layout.shows('b')
      expect(layout.layOut([at('a', 501, 400), at('b', 501, 400)], { ...big, moving: true })).toBe(false)
      expect(layout.shows('b')).toMatchObject({ as: 'card', offset: (b as { offset: ScreenOffset }).offset })
    })

    it('says a frame changed when a game moves between a card cluster and its small pin, though no card moves', () => {
      const layout = cardLayout()
      layout.layOut([at('a', 65, 90), at('c', 70, 90)], strip)
      expect(layout.layOut([at('a', 65, 90), at('c', 70, 90)], strip)).toBe(false)
      expect(layout.layOut([at('a', 65, 90), at('c', 160, 90)], strip)).toBe(true)
      expect(layout.shows('c')).toEqual({ as: 'smallPin' })
    })

    it('gives the games in card clusters turns at looking for room while the camera moves, one a frame, and keeps the rest there once it stops', () => {
      const many = games('g', 20, 200, 150, 'Live')
      const layout = cardLayout()
      layout.layOut(many, { width: 400, height: 300, venueGap, venueSizes })
      const noRoom = () => many.filter(({ gameId }) => layout.shows(gameId).as !== 'card').length
      const first = noRoom()
      expect(first).toBeGreaterThan(2)
      layout.layOut(many, { ...big, moving: true })
      expect(noRoom()).toBe(first - 1)
      layout.layOut(many, { ...big, moving: true })
      expect(noRoom()).toBe(first - 2)
      expect(layout.layOut(many, big)).toBe(false)
      expect(noRoom()).toBe(first - 2)
    })

    it('shows every game once, never as a card cluster of one, its trail ending where it should, as the globe pans across a crowd', () => {
      // Forty venues packed in a spiral, panned across a small screen 4 px a frame, as in layOutCards'
      // test of anchoring, then still.
      const statuses: GameStatus[] = ['Live', 'Upcoming', 'Final']
      // Beside it, two games at one venue.
      const crowd = (frame: number): ScreenCard[] => [
        ...Array.from({ length: 40 }, (_, i) => {
          const r = 14 * Math.sqrt(i) * (1 + frame / 1000)
          const angle = i * 2.39996
          return at(`g${String(i).padStart(2, '0')}`, 500 - 4 * frame + r * Math.cos(angle), 200 + r * Math.sin(angle), statuses[i % 3])
        }),
        at('v1', 450 - 4 * frame, 360),
        at('v2', 450 - 4 * frame, 360),
      ]
      const small: LayoutScene = { width: 500, height: 400, venueGap, venueSizes }
      const layout = cardLayout()
      const seen = new Set<string>()
      for (let frame = 0; frame < 80; frame++) {
        const cards = crowd(Math.min(frame, 70))
        layout.layOut(cards, { ...small, moving: frame < 70 })
        expect([...gatheringRulesBroken(layout, cards)], `frame ${frame}`).toEqual([])
        for (const { kind } of layout.gatherings()) seen.add(kind)
      }
      // Every way of gathering came up along the way.
      expect([...seen].sort()).toEqual(['cardCluster', 'smallPin', 'venueCluster', 'venueDot'])
    })
  })
})

describe('the card count, where it is busy', () => {
  const counted = (cards: ScreenCard[], count: number) => layOutCards(cards, { ...scene, mostCards: count })
  const withCards = (layout: CardPlacements) => [...shiftsOf(layout).keys()].sort()
  const ranked = (gameId: string, x: number, y: number, rank: number): ScreenCard => ({ ...card(gameId, x, y), rank })
  // Spread out with room for every card: x 100 to 900, y 150 and 550.
  const spread = (ranks: number[]) => ranks.map((rank, i) => ranked(`g${i}`, 100 + (i % 5) * 200, i < 5 ? 150 : 550, rank))

  it('counts the cards past the count in card clusters or as pins, though there is room for them', () => {
    const cards = spread([0, 1, 2, 3, 4, 5])

    expect(withCards(counted(cards, 4))).toEqual(['g0', 'g1', 'g2', 'g3'])
    expect(withCards(counted(cards, 4)).length).toBeLessThan(withCards(lay(cards)).length)
    expect(counted(cards, 4).cards.get('g5')).toMatchObject({ inCardCluster: true, trail: null })
  })

  it('gives the best-ranked games their cards, whatever order the cards come in', () => {
    const cards = spread([5, 0, 4, 1, 3, 2])

    expect(withCards(counted(cards, 3))).toEqual(['g1', 'g3', 'g5'])
    expect(counted([...cards].reverse(), 3)).toEqual(counted(cards, 3))
  })

  it("ranks by status, most prominent first, for cards given no rank", () => {
    const cards = [card('final', 200, 200, 'Final'), card('upcoming', 500, 200, 'Upcoming'), card('live', 800, 200, 'Live')]

    expect(withCards(counted(cards, 1))).toEqual(['live'])
  })

  it('gives every card it now allows room at once, on a still camera, when the count goes up', () => {
    const cards = spread([0, 1, 2, 3, 4, 5, 6, 7])
    const before = counted(cards, 2)

    const after = layOutCards(cards, { ...scene, mostCards: 6, mostCardsChanged: true }, before.cards)

    expect(withCards(after)).toEqual(['g0', 'g1', 'g2', 'g3', 'g4', 'g5'])
  })

  it('counts the cards past it in card clusters at once, on a still camera, when the count goes down', () => {
    const cards = spread([0, 1, 2, 3, 4, 5, 6, 7])
    const before = counted(cards, 6)

    const after = layOutCards(cards, { ...scene, mostCards: 2, mostCardsChanged: true }, before.cards)

    expect(withCards(after)).toEqual(['g0', 'g1'])
  })

  it("keeps the selected game's card past the count", () => {
    const cards = spread([0, 1, 2])
    cards[2] = { ...cards[2], selected: true }

    expect(withCards(counted(cards, 2))).toEqual(['g0', 'g1', 'g2'])
  })

  it('gives cards whose venues are on screen their room before one whose venue is just off it, whatever their ranks', () => {
    const layout = counted([ranked('offScreen', -40, my, 0), ranked('onScreen', mx, my, 5)], 1)

    expect(withCards(layout)).toEqual(['onScreen'])
  })

  it("doesn't count a card sitting wholly off screen, above a venue just inside the top edge", () => {
    // Its venue 3 px inside the top edge, the card above it.
    const layout = counted([ranked('atTheEdge', mx, 3 - 30 - venueGap, 0), ranked('below', mx, my, 5)], 1)

    expect(withCards(layout)).toEqual(['atTheEdge', 'below'])
  })

  it.each([
    ['fewer', 10, 20],
    ['default', 20, 30],
    ['more', 30, 40],
  ] as const)('shows at most so many cards at once at %s card count: on a phone, then on a wider screen', (count, phone, wider) => {
    expect(mostCards(390, count)).toBe(phone)
    expect(mostCards(640, count)).toBe(phone)
    expect(mostCards(641, count)).toBe(wider)
    expect(mostCards(1280, count)).toBe(wider)
  })
})
