import type { ScreenBox } from './cityNameBox'
import { trailCorners, type FirstLeg, type Point } from './trailRoute'

/** A score card with room, as the card layout has placed it: its center on screen, its size, its venue, and whether it was moved aside. */
export interface PlacedBox {
  gameId: string
  moved: boolean
  locked?: boolean
  x: number
  y: number
  width: number
  height: number
  venueX: number
  venueY: number
}

/** What a card handed a new spot keeps clear of, as the card layout's placing does (see cardLayout's arrange). */
export interface KeepClear {
  /** The map's size on screen. */
  width: number
  height: number
  /** How far a card keeps from its own venue. */
  venueGap: number
  /** Space kept between cards, and from names. */
  gap: number
  /** Half the size of the spot around each venue that cards keep clear of. */
  venueRadius: number
  /** Every venue being laid out, whether its card has room or not. */
  venues: readonly Point[]
  names: readonly ScreenBox[]
}

// Venues within this many pixels of each other on screen, linked one to the next, are one crowd: about
// one city's, so cards aren't handed between cities.
const crowdRadius = 90

/**
 * Hands each crowd's moved cards round the spots they've been moved to (a card above its venue keeps
 * its place), so they go round the crowd's middle
 * in the same order as their venues do, and their trails don't cross: where that leaves fewer trails
 * crossing than before, and every card fits its new spot. Of the ways round, the one with the shortest
 * trails. Cards placed this way last time stay put, as their trails already cross no more than they
 * would handed round. Gives each card's center, moved or not.
 */
export function untangle(cards: readonly PlacedBox[], clear: KeepClear): Map<string, Point> {
  const at = new Map(cards.map((card) => [card.gameId, { x: card.x, y: card.y }]))
  for (const all of crowdsOf(cards)) {
    const crowd = all.filter(({ moved, locked }) => moved && !locked)
    if (crowd.length < 2) continue
    const middle = {
      x: crowd.reduce((sum, card) => sum + card.venueX, 0) / crowd.length,
      y: crowd.reduce((sum, card) => sum + card.venueY, 0) / crowd.length,
    }
    const angle = (x: number, y: number) => Math.atan2(y - middle.y, x - middle.x)
    const spots = crowd.map(({ gameId }) => at.get(gameId)!).sort((a, b) => angle(a.x, a.y) - angle(b.x, b.y))
    const byVenue = [...crowd].sort((a, b) => angle(a.venueX, a.venueY) - angle(b.venueX, b.venueY))
    let best: Map<string, Point> | undefined
    let shortest = Infinity
    for (let turn = 0; turn < spots.length; turn++) {
      const handed = new Map(byVenue.map((card, i) => [card.gameId, spots[(i + turn) % spots.length]]))
      const length = byVenue.reduce((sum, card) => sum + Math.hypot(handed.get(card.gameId)!.x - card.venueX, handed.get(card.gameId)!.y - card.venueY), 0)
      if (length < shortest) [best, shortest] = [handed, length]
    }
    const before = new Map(all.map(({ gameId }) => [gameId, at.get(gameId)!]))
    const handed = new Map([...before, ...best!])
    if (crossings(all, handed) >= crossings(all, before)) continue
    const after = new Map(at)
    for (const [gameId, spot] of best!) after.set(gameId, spot)
    // A card left where it was fits as placing found it (which allows it a little drift).
    const handedOn = crowd.filter(({ gameId }) => best!.get(gameId) !== before.get(gameId))
    if (handedOn.every((card) => fitsAt(card, after, cards, clear))) for (const [gameId, spot] of best!) at.set(gameId, spot)
  }
  return at
}

/** Cards whose venues are near each other, linked one to the next. */
function crowdsOf(cards: readonly PlacedBox[]): PlacedBox[][] {
  const crowd = cards.map((_, i) => i)
  const root = (i: number): number => (crowd[i] === i ? i : (crowd[i] = root(crowd[i])))
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++)
      if (Math.hypot(cards[i].venueX - cards[j].venueX, cards[i].venueY - cards[j].venueY) < crowdRadius) crowd[root(i)] = root(j)
  const crowds = new Map<number, PlacedBox[]>()
  cards.forEach((card, i) => crowds.set(root(i), [...(crowds.get(root(i)) ?? []), card]))
  return [...crowds.values()]
}

/** How many pairs of the crowd's trails cross, each drawn from its card's center to its venue. */
function crossings(crowd: readonly PlacedBox[], at: ReadonlyMap<string, Point>): number {
  let count = 0
  for (let i = 0; i < crowd.length; i++)
    for (let j = i + 1; j < crowd.length; j++) {
      const [a, b] = [crowd[i], crowd[j]]
      if (linesCross(at.get(a.gameId)!, { x: a.venueX, y: a.venueY }, at.get(b.gameId)!, { x: b.venueX, y: b.venueY })) count++
    }
  return count
}

/** Whether a card fits centered where `at` has it: on screen, clear of the other cards, the venues and the names. */
function fitsAt(card: PlacedBox, at: ReadonlyMap<string, Point>, cards: readonly PlacedBox[], clear: KeepClear): boolean {
  const { x, y } = at.get(card.gameId)!
  const inside = (boxX: number, boxY: number, halfWidth: number, halfHeight: number) =>
    Math.abs(x - boxX) < card.width / 2 + halfWidth && Math.abs(y - boxY) < card.height / 2 + halfHeight
  if (x - card.width / 2 < 0 || x + card.width / 2 > clear.width || y - card.height / 2 < 0 || y + card.height / 2 > clear.height) return false
  for (const other of cards) {
    if (other === card) continue
    const there = at.get(other.gameId)!
    if (inside(there.x, there.y, other.width / 2 + clear.gap, other.height / 2 + clear.gap)) return false
  }
  for (const venue of clear.venues) {
    const own = venue.x === card.venueX && venue.y === card.venueY
    const reach = own ? clear.venueGap : clear.venueRadius
    if (inside(venue.x, venue.y, reach, reach)) return false
  }
  return !clear.names.some((name) => inside(name.x, name.y, name.width / 2 + clear.gap, name.height / 2 + clear.gap))
}

/** Where a trail leaves its card: facing the endpoint, at the middle of a side or at the nearest corner. */
export type TrailExit = 'facing' | 'top' | 'bottom' | 'left' | 'right' | 'corner'

/** How a card's trail is routed: where it leaves the card, and which way it goes first (see trailCorners). */
export interface RouteChoice {
  exit: TrailExit
  firstLeg: FirstLeg
}

/** A card's trail as routed: its choice, and the point on screen it leaves the card at. */
export interface Route extends RouteChoice {
  from: Point
}

/** A score card where it was placed, with its trail endpoint after gathering. */
export interface TrailCard extends PlacedBox {
  end: Point
  last?: RouteChoice
  held?: Route
}

// What a route costs, to pick the cheapest: crossing its own card, crossing another card, crossing a
// trail routed already, and each pixel of its length.
const cost = { ownCard: 1000, card: 100, trail: 20, pixel: 0.05 }
// How far a trail keeps from the edges of cards, its own once it's left it, so it's plain which card it
// belongs to: running along its own card's edge, or brushing past another's, counts as crossing it.
const clearOfCards = 2
// How far, along a trail, it may stay that near its own card as it leaves: a trail leaving straight out
// or at 45° is clear of it within this.
const leaving = 4
// How much cheaper another route must be to take over from the one a card's trail had last time: once
// the camera is still, less than a card crossed, so a trail moves off a card in its way, but more than
// trails crossed or length alone; as it moves, half its own card crossed, so trails don't flip back
// and forth as cards pass each other, but leave their own card even where every way out crosses a few
// others: the cards hold once the camera stops (see layOutCards), so no still layout puts it right.
const keepLastRoute = { still: 90, moving: cost.ownCard / 2 }

/**
 * Routes each card's trail to its gathered endpoint, in the order given: leaving the card where it faces its
 * endpoint, from a side or at a corner, and going straight or at 45° first, whichever crosses the fewest
 * cards, then the fewest trails routed already, then is shortest. A trail keeps the route it had last
 * time (`last`) unless another would cross fewer cards, or, while the camera is `moving`, unless it
 * crosses its own card. An unmoved card with its own venue dot keeps its trail straight down to it.
 */
export function routeTrails(cards: readonly TrailCard[], moving = false): Map<string, Route> {
  const routes = new Map<string, Route>()
  const routed: Point[][] = []
  // Each card's box, grown by what trails keep clear of it, worked out once (see grownBox).
  const boxes = new Float64Array(cards.length * 4)
  cards.forEach((card, i) => boxes.set(grownBox(card, clearOfCards), i * 4))
  for (let index = 0; index < cards.length; index++) {
    const card = cards[index]
    const { end, held } = card
    const facing = facingEdge(card, end)
    const ownVenue = end.x === card.venueX && end.y === card.venueY
    if (held || (!card.moved && ownVenue)) {
      const route: Route = held ?? { exit: 'facing', from: facing, firstLeg: 'straight' }
      routes.set(card.gameId, route)
      routed.push(trailCorners(route.from, end, route.firstLeg))
      continue
    }
    const exits: [TrailExit, Point][] = [
      ['facing', facing],
      ['top', { x: card.x, y: card.y - card.height / 2 }],
      ['bottom', { x: card.x, y: card.y + card.height / 2 }],
      ['left', { x: card.x - card.width / 2, y: card.y }],
      ['right', { x: card.x + card.width / 2, y: card.y }],
    ]
    // When gathering shifts the endpoint, a trail can pass between two cards by leaving at the
    // nearest corner instead of running along its own edge to reach that corner.
    const toEnd = { x: Math.sign(end.x - card.x), y: Math.sign(end.y - card.y) }
    // Straight below, above or beside the card, the "corner" is the middle of an edge: an exit already tried.
    if (!ownVenue && toEnd.x !== 0 && toEnd.y !== 0) {
      exits.push(['corner', { x: card.x + toEnd.x * card.width / 2, y: card.y + toEnd.y * card.height / 2 }])
    }
    const was = card.last
    let best: { route: Route; corners: Point[]; cost: number } | undefined
    let kept: typeof best
    for (const [exit, from] of exits) {
      // Prefer the usual exits when one costs less than a card crossing.
      if (exit === 'corner' && was?.exit !== 'corner' && best && best.cost < cost.card) continue
      for (const firstLeg of ['straight', 'diagonal'] as const) {
        const corners = trailCorners(from, end, firstLeg)
        let total = 0
        // How far along the trail stays near its own card: past the first few pixels, it's running along
        // the card's edge, or back across it.
        let nearOwn = 0
        for (let i = 1; i < corners.length; i++) {
          const a = corners[i - 1]
          const b = corners[i]
          nearOwn += lengthWithin(a, b, boxes, index)
          for (let other = 0; other < cards.length; other++) if (other !== index && lengthWithin(a, b, boxes, other) > 0) total += cost.card
          for (const trail of routed) for (let j = 1; j < trail.length; j++) if (linesCross(a, b, trail[j - 1], trail[j])) total += cost.trail
          total += Math.hypot(b.x - a.x, b.y - a.y) * cost.pixel
        }
        if (nearOwn > leaving) total += cost.ownCard
        const route = { route: { exit, from, firstLeg }, corners, cost: total }
        if (!best || total < best.cost) best = route
        if (was?.exit === exit && was.firstLeg === firstLeg) kept = route
      }
    }
    const chosen = kept && kept.cost < best!.cost + (moving ? keepLastRoute.moving : keepLastRoute.still) ? kept : best!
    routes.set(card.gameId, chosen.route)
    routed.push(chosen.corners)
  }
  return routes
}

/** Where a line from a card's center to its trail endpoint leaves the card. */
function facingEdge({ x, y, width, height }: PlacedBox, end: Point): Point {
  const toX = end.x - x
  const toY = end.y - y
  const edge = Math.min(1, width / 2 / Math.abs(toX), height / 2 / Math.abs(toY))
  return { x: x + toX * edge, y: y + toY * edge }
}

/** Whether two lines cross, other than where they only touch at an end. */
function linesCross(a: Point, b: Point, c: Point, d: Point): boolean {
  // No test of the lines' boxes first, as in lengthWithin: for lines nearly in line, boxes apart, rounding
  // can put each line's ends either side of the other, so such a test would change which trails cross.
  return opposite(side(a, b, c), side(a, b, d)) && opposite(side(c, d, a), side(c, d, b))
}

/** Which side of the line from `p` to `q` the point `r` is: by the sign. */
function side(p: Point, q: Point, r: Point): number {
  return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
}

/** Whether two sides are opposite, neither on the line. */
function opposite(one: number, other: number): boolean {
  return (one > 0 && other < 0) || (one < 0 && other > 0)
}

/** A box's edges, given by its center and size, grown by `grow` pixels each way: left, right, top and bottom. */
function grownBox(box: { x: number; y: number; width: number; height: number }, grow: number): [number, number, number, number] {
  return [box.x - box.width / 2 - grow, box.x + box.width / 2 + grow, box.y - box.height / 2 - grow, box.y + box.height / 2 + grow]
}

/** How much of a line, in pixels, is inside the `index`th of these boxes (see grownBox), four numbers each. */
function lengthWithin(a: Point, b: Point, boxes: Float64Array, index: number): number {
  const left = boxes[index * 4]
  const right = boxes[index * 4 + 1]
  const top = boxes[index * 4 + 2]
  const bottom = boxes[index * 4 + 3]
  // A line whose box doesn't overlap this one, or only touches it, is outside it.
  if (Math.max(a.x, b.x) <= left || Math.min(a.x, b.x) >= right || Math.max(a.y, b.y) <= top || Math.min(a.y, b.y) >= bottom) return 0
  // Where along the line, from 0 at `a` to 1 at `b`, it's inside the box: across, then down. A line
  // straight down or across is inside the box that way all along, as it isn't outside it.
  let from = 0
  let to = 1
  const across = b.x - a.x
  if (across !== 0) {
    const p = (left - a.x) / across
    const q = (right - a.x) / across
    from = Math.max(from, Math.min(p, q))
    to = Math.min(to, Math.max(p, q))
    if (from >= to) return 0
  }
  const down = b.y - a.y
  if (down !== 0) {
    const p = (top - a.y) / down
    const q = (bottom - a.y) / down
    from = Math.max(from, Math.min(p, q))
    to = Math.min(to, Math.max(p, q))
    if (from >= to) return 0
  }
  return (to - from) * Math.hypot(b.x - a.x, b.y - a.y)
}
