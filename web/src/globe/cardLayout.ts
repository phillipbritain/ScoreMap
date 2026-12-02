import type { GameStatus } from '../games/game'
import type { CardCount, CardPositionPriority } from '../settings/viewerSettings'
import { cardJump } from './cardJump'
import type { ScreenBox } from './cityNameBox'
import { routeTrails, untangle, type Route, type RouteChoice, type TrailCard, type TrailExit } from './crowdTrails'
import { groupStatus, statusProminence } from './statusLook'
import type { FirstLeg, Point } from './trailRoute'

/** One game's score card, as the map shows it: its venue on screen and the card's measured size. */
export interface ScreenCard {
  gameId: string
  status: GameStatus
  /** The venue the card points at, in screen pixels. */
  venueX: number
  venueY: number
  width: number
  height: number
  /** Which cards get room first, lowest first (see cardRank); by status, most prominent first, unless given. */
  rank?: number
  /** Whether it's the selected game's card, which is never left out for the card count. */
  selected?: boolean
  /** A pinned card's fixed position relative to its venue. */
  lockedOffset?: ScreenOffset
  /** A viewer asked for this card by clicking its small pin or card cluster. */
  revealed?: boolean
}

/** What the cards are laid out around. */
export interface CardScene {
  /** The map's size on screen. Cards whose venues are well off it aren't laid out. */
  width: number
  height: number
  /** How far a card keeps from its venue at the least, its trail between: it sits this far above it. */
  venueGap: number
  /** Where the names of games' cities are written, which cards keep clear of. */
  names?: readonly ScreenBox[]
  /**
   * Whether the camera has moved since the cards were last laid out. While it moves, the cards in
   * card clusters take turns to look for room, one a layout, as looking takes a while (see arrange).
   * While it's still, the cards hold where they were (see layOutCards).
   */
  moving?: boolean
  /**
   * Whether the camera is in the middle of a move (a pan, a zoom, or its easing out), whether or not it
   * moved since the cards were last laid out. Cards are laid out only while it moves, and hold where
   * they were while it's still (see layOutCards); trails keep their routes as it goes (see routeTrails).
   */
  cameraMoving?: boolean
  /** How to choose a spot for a score card, defaulting to proximity to its venue. */
  cardPositionPriority?: CardPositionPriority
  /**
   * The most cards with room at once (see mostCards): the rest, least worth watching, are counted in
   * card clusters. No limit, unless given.
   */
  mostCards?: number
  /** Apply the count to the whole layout after revealing cards, including the selected card. */
  hardCardLimit?: boolean
  /**
   * Whether only pins that would overlap gather, as in split view, where nearly every event shows as its
   * small pin: a game with no room then starts a card cluster of its own rather than joining one within
   * cardClusterRadius, gathering only as its pin would overlap another mark (see gatherMarks). A cluster
   * otherwise counts games whose pins are a little apart, which suits a screen of cards, not of pins.
   */
  gatherOnlyOverlapping?: boolean
  /**
   * Whether the card count changed since the cards were last laid out (the viewer picked another card
   * count). On a still camera, the cards are laid out afresh, each looking for room, rather than holding
   * where they were (see layOutCards), so the new count shows at once.
   */
  mostCardsChanged?: boolean
}

/**
 * The most score cards a screen this wide shows at once where it's busy, at the viewer's card count,
 * so a crowded view keeps to the games most worth watching (see cardRank): 10 more past a phone's width.
 */
export function mostCards(screenWidth: number, count: CardCount): number {
  return mostCardsOnPhone[count] + (screenWidth <= phoneWidth ? 0 : 10)
}
// The most cards at each card count on a phone.
const mostCardsOnPhone: Record<CardCount, number> = { fewer: 10, default: 20, more: 30 }
// The widest screen laid out as a phone's, as the page's CSS has it (max-width: 640px).
const phoneWidth = 640

/** A distance on screen, in pixels. */
export interface ScreenOffset {
  dx: number
  dy: number
}

/** A line on screen, in pixels. */
export interface Segment {
  x1: number
  y1: number
  x2: number
  y2: number
}

/** Where one card goes. */
export interface CardPlacement {
  /** Where the card's bottom center sits, from its venue: the venue gap above it, or moved aside. */
  offset: ScreenOffset
  /** True when there's no room for the card and its game is counted in a card cluster instead. */
  inCardCluster: boolean
  /** Whether the card was moved aside from above its venue to make room. */
  moved: boolean
  /** From the edge of the card to its gathered endpoint; null for a card in a card cluster. */
  trail: Segment | null
  /** The trail end's offset from its venue, when they differ. A held card can keep its route while this holds. */
  endOffset?: ScreenOffset
  /** Which way the trail goes first from the card, drawn as a transit line (see trailCorners): straight, unless given. */
  firstLeg?: FirstLeg
  /** Where on the card the trail leaves (see routeTrails): where it faces the endpoint, unless given. */
  exit?: TrailExit
  /** For a card in a card cluster, how many layouts ago it last looked for room (see CardScene.moving). */
  lookedAgo?: number
}

/**
 * Games with no room for a card near each other, as placing leaves them: counted at the first one's
 * venue, until gathering takes in the clusters and venue dots that would overlap (see gatherMarks).
 */
export interface CardCluster {
  gameIds: string[]
  /** The status the count shows as (see groupStatus). */
  status: GameStatus
  x: number
  y: number
}

/** Where placing puts the cards (see layOutCards). */
export interface CardPlacements {
  /** Where every card goes, by game. */
  cards: Map<string, CardPlacement>
  cardClusters: CardCluster[]
}

/**
 * How far, on screen, a trail's venue dot reaches, a venue cluster, and a card cluster, ring or
 * outline and all: what gathering keeps from overlapping (see gatherMarks).
 */
export interface VenueSizes {
  dot: number
  venueCluster: number
  cardCluster: number
  /**
   * A lone game's small pin, where only overlapping pins gather (see gatherOnlyOverlapping): a little
   * less than a card cluster, so two pins come a little closer before they gather. A card cluster's
   * reach otherwise.
   */
  smallPin?: number
}

/** What the card layout is given each frame beside the cards: what they're laid out around, and how big what they gather into is. */
export interface LayoutScene extends CardScene {
  venueSizes: VenueSizes
}

/** Where on screen something gathering makes is: at a game's venue, or at a point between venues. */
export type ScreenSpot = { venueOf: string } | { x: number; y: number }

/**
 * Where cards' trails end, or games with no room are counted, once gathered: a venue dot for one card,
 * a venue cluster for more, a card cluster once it counts a game with no room, and a small pin for a
 * lone game with no room that nothing gathers in.
 */
export interface Gathering {
  kind: 'venueDot' | 'venueCluster' | 'cardCluster' | 'smallPin'
  /** The games with cards on screen whose trails end here. */
  trails: string[]
  /** The games with no room for a card counted here. */
  noRoom: string[]
  at: ScreenSpot
}

/**
 * How a game shows this frame: as its card, with the card cluster its trail meets at if any (whose
 * games are given, those with no room first); counted in a card cluster; as its small pin; or not at
 * all, as it wasn't given.
 */
export type Showing =
  | { as: 'card'; offset: ScreenOffset; moved: boolean; trail: Segment; firstLeg?: FirstLeg; cardCluster?: readonly string[] }
  | { as: 'inCardCluster'; cardCluster: readonly string[] }
  | { as: 'smallPin' }
  | { as: 'notLaidOut' }

/**
 * The card layout of one globe: given the measured cards and the scene each frame, it places the cards
 * (see layOutCards), gathers venue dots and card clusters that would overlap (see gatherMarks), and shows
 * lone games with no room as their small pins. It keeps the frame before itself, so cards stay put
 * from one frame to the next: offsets, who's in a card cluster, and their turns at looking for room;
 * games no longer given drop out of it. All in screen pixels; turning them into places on the globe,
 * and color and hot indicator, are for the drawing.
 */
export interface CardLayout {
  /** Lays out a frame. True if it differs from the last: a card moved, or a game changed how it shows. */
  layOut(cards: readonly ScreenCard[], scene: LayoutScene): boolean
  /** How a game shows, as last laid out. */
  shows(gameId: string): Showing
  /** Each card cluster's games, as last laid out, those with no room first. */
  cardClusters(): readonly (readonly string[])[]
  /** Where trails end and games with no room are counted, as last laid out, for drawing. */
  gatherings(): readonly Gathering[]
}

const notLaidOut: Showing = { as: 'notLaidOut' }

/** A card layout with nothing laid out yet. */
export function cardLayout(): CardLayout {
  let previous: ReadonlyMap<string, CardPlacement> = new Map()
  let showing = new Map<string, Showing>()
  let gathered: Gathering[] = []
  let cardClusters: (readonly string[])[] = []
  return {
    layOut(cards, scene) {
      const { placements, marks } = layOutFrame(cards, scene, previous)
      previous = placements.cards
      const was = showing
      ;({ showing, gathered, cardClusters } = showGatherings(placements.cards, marks))
      return differs(was, showing)
    },
    shows: (gameId) => showing.get(gameId) ?? notLaidOut,
    cardClusters: () => cardClusters,
    gatherings: () => gathered,
  }
}

/** Whether a game shows differently in one frame from the other, or a card moved, or a game came or went. */
function differs(was: ReadonlyMap<string, Showing>, now: ReadonlyMap<string, Showing>): boolean {
  if (was.size !== now.size) return true
  for (const [gameId, showing] of now) {
    const before = was.get(gameId)
    if (!before || before.as !== showing.as) return true
    if (showing.as === 'card' && before.as === 'card' && (showing.offset.dx !== before.offset.dx || showing.offset.dy !== before.offset.dy))
      return true
  }
  return false
}

/** The card placements for one frame. Without venue sizes, each trail ends at its own venue. */
export function layOutCards(
  cards: readonly ScreenCard[],
  scene: CardScene & { venueSizes?: VenueSizes },
  previous: ReadonlyMap<string, CardPlacement> = new Map(),
): CardPlacements {
  return layOutFrame(cards, scene, previous).placements
}

/** Place the cards, gather the venues, then choose each trail's exit and bend for the mark where it ends. */
function layOutFrame(cards: readonly ScreenCard[], scene: CardScene & { venueSizes?: VenueSizes }, previous: ReadonlyMap<string, CardPlacement>) {
  const placements = positionCards(cards, scene, previous)
  const byGame = new Map(cards.map((card) => [card.gameId, card]))
  const withRoom = cards.filter((card) => !placements.cards.get(card.gameId)!.inCardCluster)
  const sizes = scene.venueSizes ?? { dot: 0, venueCluster: 0, cardCluster: 0 }
  const marks = gatherMarks(
    withRoom,
    placements.cardClusters.map(({ gameIds }) => gameIds.map((id) => byGame.get(id)!)),
    scene.gatherOnlyOverlapping ? sizes : { ...sizes, smallPin: undefined },
  )
  routePlacedCards(withRoom, placements.cards, marks, previous, scene)
  return { placements, marks }
}

/** Routes the trails to the same marks the drawing will use, in placement order so later trails can avoid earlier ones. */
function routePlacedCards(
  withRoom: ScreenCard[],
  placements: Map<string, CardPlacement>,
  marks: readonly Mark[],
  previous: ReadonlyMap<string, CardPlacement>,
  scene: CardScene,
) {
  const ends = new Map<string, Point>()
  for (const mark of marks) for (const { gameId } of mark.cards) ends.set(gameId, mark)
  const trailCards: TrailCard[] = []
  withRoom.sort((a, b) => rankOf(a, scene) - rankOf(b, scene) || (a.gameId < b.gameId ? -1 : a.gameId > b.gameId ? 1 : 0))
  for (const card of withRoom) {
    const { gameId, width, height, venueX, venueY } = card
    const position = placements.get(gameId)!
    const end = ends.get(gameId)!
    const endOffset = { dx: end.x - venueX, dy: end.y - venueY }
    const was = previous.get(gameId)
    const last: RouteChoice | undefined = was?.trail ? { exit: was.exit ?? 'facing', firstLeg: was.firstLeg ?? 'straight' } : undefined
    let held: Route | undefined
    if (position === was) {
      if (!was.trail) continue
      // Translate a held route with its card, unless gathering moved the endpoint relative to its venue.
      if (last && sameOffset(endOffset, was.endOffset ?? { dx: 0, dy: 0 })) {
        const from = { x: was.trail.x1 + (end.x - was.trail.x2), y: was.trail.y1 + (end.y - was.trail.y2) }
        held = { ...last, from }
      }
    }
    trailCards.push({
      gameId, width, height, venueX, venueY, end, last, held,
      moved: position.moved,
      x: venueX + position.offset.dx,
      y: venueY + position.offset.dy - height / 2,
    })
  }
  const routes = routeTrails(trailCards, scene.moving || scene.cameraMoving)
  for (const { gameId, end, venueX, venueY } of trailCards) {
    const { offset, moved } = placements.get(gameId)!
    const { from, firstLeg, exit } = routes.get(gameId)!
    const endOffset = { dx: end.x - venueX, dy: end.y - venueY }
    placements.set(gameId, {
      offset, moved, inCardCluster: false, trail: { x1: from.x, y1: from.y, x2: end.x, y2: end.y },
      ...(isMoved(endOffset) && { endOffset }),
      ...(firstLeg === 'diagonal' && { firstLeg }),
      ...(exit !== 'facing' && { exit }),
    })
  }
}

/** Hold existing positions on a still camera. Place new cards around them, or lay out afresh when the card count changes. */
function positionCards(cards: readonly ScreenCard[], scene: CardScene, previous: ReadonlyMap<string, CardPlacement>): CardPlacements {
  const moving = scene.moving === true || scene.cameraMoving === true
  if (moving || scene.mostCardsChanged || !cards.some((card) => previous.has(card.gameId))) return placeCards(cards, scene, previous)
  const placed = cards.every((card) => previous.has(card.gameId)) ? undefined : placeCards(cards, scene, previous)
  const placements = new Map(placed?.cards)
  for (const card of cards) {
    const was = previous.get(card.gameId)
    if (was) placements.set(card.gameId, was)
  }
  // The card clusters as before, of those still given, by rank as placing has them.
  const cardClusters: Omit<CardCluster, 'status'>[] = []
  const inCardClusters = cards
    .filter((card) => placements.get(card.gameId)!.inCardCluster)
    .sort((a, b) => rankOf(a, scene) - rankOf(b, scene) || (a.gameId < b.gameId ? -1 : a.gameId > b.gameId ? 1 : 0))
  const joinWithin = scene.gatherOnlyOverlapping ? 0 : cardClusterRadius
  for (const { gameId, venueX, venueY } of inCardClusters) {
    const cardCluster = cardClusters.find((c) => Math.hypot(c.x - venueX, c.y - venueY) <= joinWithin)
    if (cardCluster) cardCluster.gameIds.push(gameId)
    else cardClusters.push({ gameIds: [gameId], x: venueX, y: venueY })
  }
  const statuses = new Map(cards.map((card) => [card.gameId, card.status]))
  return {
    cards: placements,
    cardClusters: cardClusters.map((cluster) => ({ ...cluster, status: groupStatus(cluster.gameIds.map((id) => statuses.get(id)!)) })),
  }
}

/**
 * Places the score cards. Each sits the venue gap above its venue, with a short trail down
 * to it, unless that overlaps another card, a venue or a city's name: then it's moved aside, wholly on
 * screen and as near its venue as it can be but never nearer than the gap, its trail following it (see
 * arrange). A crowd's cards are then handed round their spots so their trails don't cross (see
 * untangle). Cards get room by rank
 * (see cardRank; by status, most prominent first, unless given), those whose venues are on screen
 * first, whichever is selected, so selecting a card never moves it; a card with no room within reach
 * joins a card cluster, as does every card past the card count (see mostCards) but the selected game's. Cards whose venues are well off screen stay where they'd
 * sit: nothing on screen can get in their way. Given where the cards were last time (`previous`), a
 * card stays where it was while that still has room, moving only back over its venue, a card the
 * globe turns off screen pushes the cards in its way along rather than leave them, and a card looking
 * for room leaves others where they were, so cards don't jump about as the globe turns.
 */
function placeCards(cards: readonly ScreenCard[], scene: CardScene, previous: ReadonlyMap<string, CardPlacement>): CardPlacements {
  const sitting: CardPlacement = {
    trail: null,
    offset: { dx: 0, dy: -scene.venueGap },
    inCardCluster: false,
    moved: false,
  }
  const statuses = new Map(cards.map((card) => [card.gameId, card.status]))
  const rank = (card: ScreenCard) => rankOf(card, scene)
  const boxes = cards
    .filter((card) => nearScreen(card.venueX, card.venueY, scene))
    .map(
      (card): CardBox => ({
        gameId: card.gameId,
        x: card.venueX,
        y: card.venueY - scene.venueGap - card.height / 2,
        width: card.width,
        height: card.height,
        venueX: card.venueX,
        venueY: card.venueY,
        rank: rank(card),
        previous: shiftOf(previous.get(card.gameId), scene.venueGap),
        lookedAgo: lookedAgoOf(previous.get(card.gameId)),
        selected: card.selected,
        revealed: card.revealed,
        locked: card.lockedOffset && { dx: card.lockedOffset.dx, dy: card.lockedOffset.dy + scene.venueGap },
      }),
    )
  const names = (scene.names ?? []).filter((name) => nearScreen(name.x, name.y, scene))
  const { shifts, cardClusters, lookedAgo } = arrange(pushOnScreen(boxes, scene), names, scene)
  // Handed round, the cards with room, by rank and then game order as they're placed, each where it's centered.
  const withRoom = boxes
    .filter((box) => shifts.has(box.gameId))
    .sort((a, b) => a.rank - b.rank || (a.gameId < b.gameId ? -1 : a.gameId > b.gameId ? 1 : 0))
    .map((box) => ({
      ...box,
      x: box.x + shifts.get(box.gameId)!.dx,
      y: box.y + shifts.get(box.gameId)!.dy,
      moved: isMoved(shifts.get(box.gameId)),
      locked: Boolean(box.locked || (scene.cardPositionPriority === 'fewer-adjustments' && box.previous)),
    }))
  const venues = boxes.map(({ venueX, venueY }) => ({ x: venueX, y: venueY }))
  // Only once the camera is still: handing cards round as it moves would have them swap places as it goes.
  const cameraMoving = scene.moving === true || scene.cameraMoving === true
  const centers = cameraMoving ? new Map(withRoom.map(({ gameId, x, y }) => [gameId, { x, y }])) : untangle(withRoom, { width: scene.width, height: scene.height, venueGap: scene.venueGap, gap, venueRadius, venues, names })
  const unmoved = new Map(boxes.map((box) => [box.gameId, box]))
  for (const [gameId, { x, y }] of centers) {
    const box = unmoved.get(gameId)!
    if (box.locked) continue
    shifts.set(gameId, { dx: x - box.x, dy: y - box.y })
  }
  const placements = new Map(cards.map((card) => [card.gameId, sitting]))
  for (const box of boxes) {
    const shift = shifts.get(box.gameId)
    if (!shift) {
      placements.set(box.gameId, {
        offset: { dx: 0, dy: -scene.venueGap },
        inCardCluster: true,
        moved: false,
        trail: null,
        lookedAgo: lookedAgo.get(box.gameId),
      })
      continue
    }
    placements.set(box.gameId, {
      offset: { dx: shift.dx, dy: shift.dy - scene.venueGap },
      inCardCluster: false,
      moved: isMoved(shift),
      trail: null,
    })
  }
  return {
    cards: placements,
    cardClusters: cardClusters.map((cluster) => ({ ...cluster, status: groupStatus(cluster.gameIds.map((id) => statuses.get(id)!)) })),
  }
}

// Cards whose venues are this far off screen aren't laid out: nothing on screen can get in their way.
const offScreenMargin = 200
// Added to the rank of a card whose venue is off screen: more than any card's rank.
const offScreenRank = 100

/** Which cards get room first, lowest first: by rank, a card whose venue is off screen after those on it, so it never takes their room. */
function rankOf(card: ScreenCard, scene: CardScene): number {
  return (card.rank ?? statusProminence.indexOf(card.status)) + (onScreen(card.venueX, card.venueY, scene) ? 0 : offScreenRank)
}

function onScreen(x: number, y: number, { width, height }: CardScene): boolean {
  return x >= 0 && x <= width && y >= 0 && y <= height
}

/** Whether a point is on screen, or near enough that what's drawn there could reach it. */
function nearScreen(x: number, y: number, { width, height }: CardScene): boolean {
  return x > -offScreenMargin && x < width + offScreenMargin && y > -offScreenMargin && y < height + offScreenMargin
}

/** How far a card was moved from where it would sit, if it had room. */
function shiftOf(placement: CardPlacement | undefined, venueGap: number): ScreenOffset | undefined {
  if (!placement || placement.inCardCluster) return undefined
  return { dx: placement.offset.dx, dy: placement.offset.dy + venueGap }
}

/** How many layouts ago a card in a card cluster last looked for room; undefined for a card that had room. */
function lookedAgoOf(placement: CardPlacement | undefined): number | undefined {
  return placement?.inCardCluster ? (placement.lookedAgo ?? 0) : undefined
}


/** One score card where it would sit undisturbed, in screen pixels. */
interface CardBox {
  gameId: string
  /** The card's center, the venue gap above its venue. */
  x: number
  y: number
  width: number
  height: number
  /** The card's venue, which no card may cover. */
  venueX: number
  venueY: number
  /** Which cards get room first where there isn't room for all: lowest first, then in game order. */
  rank: number
  /** How far the card was moved last time it was laid out, if it had room. */
  previous?: ScreenOffset
  /** If it was in a card cluster last time, how many layouts ago it last looked for room. */
  lookedAgo?: number
  /** Whether it's the selected game's card, never left out for the card count. */
  selected?: boolean
  revealed?: boolean
  /** The shift from where the card would sit, fixed while its position is locked. */
  locked?: ScreenOffset
}

interface Arrangement {
  /** How far each card that has room is moved from where it would sit. */
  shifts: Map<string, ScreenOffset>
  /** The rest, grouped with others nearby. */
  cardClusters: Omit<CardCluster, 'status'>[]
  /** For each card in a card cluster, how many layouts ago it last looked for room. */
  lookedAgo: Map<string, number>
}

// Space left between cards that had to be moved apart.
const gap = 4
// Half the size of the spot around each venue that cards keep clear of: its trail's dot and a margin.
const venueRadius = 6
// The furthest a card is moved from where it would sit, in pixels; a card with no room within reach
// joins a card cluster.
const reach = 400
// How much longer a trail may be, in pixels, to keep it clear of cards and other trails.
const clearTrailAllowance = 40
// How far, in pixels, a moved card may sit from its venue (its trail's length) as the camera moves,
// before it comes nearer where there's room; and how much nearer a spot must be for it to, so it
// doesn't creep a few pixels at a time (see arrange).
const venueReach = 80
const comesNearer = 8
// How far, in pixels, a card may come into what it keeps clear of, or off screen, and keep where it
// was last time: as the globe turns, what's on screen shifts a little against itself, and cards
// packed against each other would otherwise jump apart.
const drift = 4
// The spacing, in pixels, of the grid every move tried lies on (see moves and takenSpots).
const spotGrid = 4
// Moves tried for a card that doesn't fit where it would sit: every 4 pixels out to 160, then every 8
// out to the reach, which is close enough that far out and keeps laying out quick.
const moves: ScreenOffset[] = []
for (const [step, from, to] of [
  [spotGrid, 0, 160],
  [2 * spotGrid, 160, reach],
]) {
  for (let dx = -to; dx <= to; dx += step) {
    for (let dy = -to; dy <= to; dy += step) {
      const distance = Math.hypot(dx, dy)
      if (distance > from && distance <= to) moves.push({ dx, dy })
    }
  }
}
// Games with no room join a count within this distance of their venue, rather than starting their own.
const cardClusterRadius = 40

/**
 * For the card looking for room, which spots on the grid of moves (out to the reach either way) are
 * taken, so each spot it tries is looked up rather than checked against everything near: spots off
 * screen, kept out by what it keeps clear of or too near its own venue; and, apart, spots where a card
 * still to be placed was last time. Kept for the next card that looks, as making them anew each time
 * would take a while.
 */
const gridHalf = reach / spotGrid
const gridSize = 2 * gridHalf + 1
const takenSpots = new Uint8Array(gridSize * gridSize)
const heldSpots = new Uint8Array(gridSize * gridSize)

/** Where a move is in takenSpots and heldSpots, by its steps across and down the grid. */
const gridCell = (across: number, down: number) => (down + gridHalf) * gridSize + across + gridHalf

/** Part of the grid of moves, in steps across and down from where the card would sit, ends and all. */
interface GridPart {
  left: number
  right: number
  top: number
  bottom: number
}
const wholeGrid: GridPart = { left: -gridHalf, right: gridHalf, top: -gridHalf, bottom: gridHalf }

/** A move, how long the trail of a card moved that way is, and where it is in takenSpots and heldSpots. */
interface Spot extends ScreenOffset {
  trail: number
  cell: number
}

/**
 * The moves for a card, nearest first: by trail length, from the venue to the card's nearest edge,
 * the same in every direction; then the shorter move. They're the same for every card of a size, so
 * they're kept for the next card and the next layout.
 */
function spotsFor({ width, height, x, y, venueX, venueY }: CardBox): Spot[] {
  const key = `${width} ${height} ${venueX - x} ${venueY - y}`
  let spots = spotsBySize.get(key)
  if (spots) return spots
  spots = moves
    .map(({ dx, dy }) => ({
      dx,
      dy,
      trail: trailLength({ width, height, x: x + dx, y: y + dy, venueX, venueY }),
      cell: gridCell(dx / spotGrid, dy / spotGrid),
    }))
    .sort((a, b) => a.trail - b.trail || Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy) || a.dy - b.dy || a.dx - b.dx)
  // Cards come in a few sizes; in case they come in many, only the latest are kept.
  if (spotsBySize.size >= 50) spotsBySize.clear()
  spotsBySize.set(key, spots)
  return spots
}
const spotsBySize = new Map<string, Spot[]>()
// Where a card would sit, which it keeps when that has room.
const unmovedSpot: Spot = { dx: 0, dy: 0, trail: 0, cell: gridCell(0, 0) }

/**
 * The part of the grid holding every spot whose trail is at most `trail` long, for a card of this size
 * and venue (see trailLength): a step wider each way, so a rounding error in a trail can't leave a
 * spot out.
 */
function spotsWithin(trail: number, { width, height, x, y, venueX, venueY }: CardBox): GridPart {
  const halfAcross = width / 2 + trail
  const halfDown = height / 2 + trail
  return {
    left: Math.max(-gridHalf, Math.floor((venueX - x - halfAcross) / spotGrid) - 1),
    right: Math.min(gridHalf, Math.ceil((venueX - x + halfAcross) / spotGrid) + 1),
    top: Math.max(-gridHalf, Math.floor((venueY - y - halfDown) / spotGrid) - 1),
    bottom: Math.min(gridHalf, Math.ceil((venueY - y + halfDown) / spotGrid) + 1),
  }
}

/**
 * The first and last steps along one way of the grid at which `isIn` holds, which it does for a run of
 * steps, if any, from `low` to `high`. `from` and `to` are about where the run starts and ends, worked
 * out by division; `isIn` itself settles the ends, so they agree to the last bit with the sums it makes.
 */
function stepsWhere(isIn: (step: number) => boolean, from: number, to: number, low: number, high: number): [number, number] | null {
  let first = Math.max(low, Math.ceil(from) - 1)
  let last = Math.min(high, Math.floor(to) + 1)
  while (first <= last && !isIn(first)) first++
  while (last >= first && !isIn(last)) last--
  return first <= last ? [first, last] : null
}

/** How long a card's trail is: from its venue to the card's nearest edge. */
function trailLength({ width, height, x, y, venueX, venueY }: Omit<CardBox, 'gameId' | 'rank'>): number {
  return Math.hypot(Math.max(0, Math.abs(venueX - x) - width / 2), Math.max(0, Math.abs(venueY - y) - height / 2))
}

/**
 * Finds room for score cards that would overlap. Cards are placed one at a time, by rank and then
 * game order so the same cards always land the same way: each stays where it would sit if that's
 * clear, or else is moved to the spot with the shortest trail that keeps on screen, overlaps no card
 * already placed, covers no venue, so every venue (a trail's end) stays in sight, and keeps the venue
 * gap from its own venue. No card covers a name in `names`; trails may cross them. A spot
 * whose trail crosses no card and that sits on no trail is taken over a nearer one while its trail
 * is at most clearTrailAllowance longer. A card with no spot within reach joins a card cluster
 * instead, as does a card once the card count have room on screen (but the selected game's). So cards don't jump about as the globe turns, a card keeps where it was last time while it
 * fits, give or take the drift, moving only back over its venue once that's clear; and a card looking
 * for room leaves the cards still to be placed where they were.
 *
 * A card with no room looks at every spot within reach, which takes a while. So while the camera moves,
 * the cards in card clusters last time take turns to look, one a layout, the one that looked longest
 * ago; the rest stay in their card clusters unless there's room where they'd sit. Once it stops, they
 * all look.
 */
function arrange(cards: readonly CardBox[], names: readonly ScreenBox[], screen: CardScene): Arrangement {
  const fewerAdjustments = screen.cardPositionPriority === 'fewer-adjustments'
  const boxes = [...cards].sort((a, b) => Number(Boolean(b.locked)) - Number(Boolean(a.locked)) ||
    a.rank - b.rank || (a.gameId < b.gameId ? -1 : a.gameId > b.gameId ? 1 : 0))
  const looking = screen.moving
    ? boxes.reduce<CardBox | undefined>(
        (longest, box) => (box.lookedAgo !== undefined && (!longest || box.lookedAgo > longest.lookedAgo!) ? box : longest),
        undefined,
      )
    : undefined
  const lookedAgo = new Map<string, number>()
  const placed: CardBox[] = []
  // How many cards placed show on screen, at least in part: a card sitting wholly off it (above a venue
  // at the screen's edge) can't be seen, so it takes none of the card count's room.
  let shown = 0
  // From each card's center to its venue: the part outside the card is its trail.
  const trails: Segment[] = []
  const shifts = new Map<string, ScreenOffset>()
  const cardClusters: Omit<CardCluster, 'status'>[] = []

  const visible = (card: CardBox, x: number, y: number) =>
    x + card.width / 2 > 0 && x - card.width / 2 < screen.width &&
    y + card.height / 2 > 0 && y - card.height / 2 < screen.height
  const place = (card: CardBox, shift: ScreenOffset) => {
    const x = card.x + shift.dx
    const y = card.y + shift.dy
    shifts.set(card.gameId, shift)
    placed.push({ ...card, x, y })
    if (visible(card, x, y)) shown++
    trails.push({ x1: x, y1: y, x2: card.venueX, y2: card.venueY })
  }
  const joinWithin = screen.gatherOnlyOverlapping ? 0 : cardClusterRadius
  const cluster = (card: CardBox) => {
    const cardCluster = cardClusters.find((c) => Math.hypot(c.x - card.venueX, c.y - card.venueY) <= joinWithin)
    if (cardCluster) cardCluster.gameIds.push(card.gameId)
    else cardClusters.push({ gameIds: [card.gameId], x: card.venueX, y: card.venueY })
  }

  for (const [index, card] of boxes.entries()) {
    // Past the card count: counted in a card cluster, without looking for room.
    const counted = (!card.selected || screen.hardCardLimit) && screen.mostCards !== undefined && shown >= screen.mostCards
    if (card.locked) {
      const x = card.x + card.locked.dx
      const y = card.y + card.locked.dy
      const overlaps = placed.some(other => Math.abs(x - other.x) < (card.width + other.width) / 2 &&
        Math.abs(y - other.y) < (card.height + other.height) / 2)
      if (!counted && visible(card, x, y) && !overlaps) place(card, card.locked)
      else cluster(card)
      continue
    }
    // Only what's within reach of the card can get in its way.
    const near = (x: number, y: number, halfWidth: number, halfHeight: number) =>
      Math.abs(x - card.x) < reach + card.width / 2 + halfWidth && Math.abs(y - card.y) < reach + card.height / 2 + halfHeight
    // What the card keeps clear of, each as a box its center stays out of, `halfWidth` and `halfHeight`
    // wider either way than the card: cards placed, venues and names near. Each is given to `see` in
    // turn, until it says to stop. Most cards try a spot or two, so nothing is made for them.
    type KeepOut = (x: number, y: number, halfWidth: number, halfHeight: number) => boolean
    const someKeepOut = (see: KeepOut) => {
      for (const other of placed) {
        const halfWidth = other.width / 2 + gap
        const halfHeight = other.height / 2 + gap
        if (near(other.x, other.y, halfWidth, halfHeight) && see(other.x, other.y, halfWidth, halfHeight)) return true
      }
      // A card keeps the venue gap from its own venue rather than the venue's spot (see fits).
      for (const other of boxes) {
        if (other !== card && near(other.venueX, other.venueY, venueRadius, venueRadius) && see(other.venueX, other.venueY, venueRadius, venueRadius))
          return true
      }
      for (const name of names) {
        if (near(name.x, name.y, name.width / 2, name.height / 2) && see(name.x, name.y, name.width / 2 + gap, name.height / 2 + gap)) return true
      }
      return false
    }
    // Where the cards still to be placed were last time, which this card keeps out of unless it was there.
    const someHeld = (see: KeepOut) => {
      for (let later = index + 1; later < boxes.length; later++) {
        const other = boxes[later]
        if (card.revealed && !other.revealed) continue
        if (!other.previous) continue
        const x = other.x + other.previous.dx
        const y = other.y + other.previous.dy
        const halfWidth = other.width / 2 + gap
        const halfHeight = other.height / 2 + gap
        if (near(x, y, halfWidth, halfHeight) && see(x, y, halfWidth, halfHeight)) return true
      }
      return false
    }
    // Whether a card centered at (x, y) is inside a box the card keeps out of, by more than `slack` pixels.
    const inside = (x: number, y: number, slack: number) => (boxX: number, boxY: number, halfWidth: number, halfHeight: number) =>
      Math.abs(x - boxX) < (card.width + 2 * halfWidth) / 2 - slack && Math.abs(y - boxY) < (card.height + 2 * halfHeight) / 2 - slack
    // Whether a card centered at x (or y) is on screen, by `slack` pixels.
    const onScreenAcross = (x: number, slack: number) => x - card.width / 2 >= -slack && x + card.width / 2 <= screen.width + slack
    const onScreenDown = (y: number, slack: number) => y - card.height / 2 >= -slack && y + card.height / 2 <= screen.height + slack

    // Whether the card fits moved this way: `slack` is how far it may come into what it keeps clear
    // of, or off screen, for keeping where it was last time.
    const fits = ({ dx, dy }: ScreenOffset, slack = 0) => {
      const x = card.x + dx
      const y = card.y + dy
      const moved = dx !== 0 || dy !== 0
      // A card that isn't moved sits where it would whatever the screen's edges, as its venue may be off it.
      if (moved && !(onScreenAcross(x, slack) && onScreenDown(y, slack))) return false
      if (someKeepOut(inside(x, y, slack))) return false
      // Sitting above its venue, it's the gap away by its making: measured, a rounding error could put it inside.
      if (moved && inside(x, y, slack)(card.venueX, card.venueY, screen.venueGap, screen.venueGap)) return false
      const wasHere = card.previous !== undefined && dx === card.previous.dx && dy === card.previous.dy
      return wasHere || !someHeld(inside(x, y, 0))
    }

    // The same as fits, for every move on the grid at once (see takenSpots), for a card looking for room:
    // in `part` of the grid alone, where it's to look; the rest of the grid is left as it was.
    const markTakenSpots = ({ left, right, top, bottom }: GridPart = wholeGrid) => {
      for (let row = top; row <= bottom; row++) {
        takenSpots.fill(0, gridCell(left, row), gridCell(right, row) + 1)
        heldSpots.fill(0, gridCell(left, row), gridCell(right, row) + 1)
      }
      // Taken where a card centered there is inside the box, by the same sums as inside.
      const mark = (spots: Uint8Array) => (boxX: number, boxY: number, halfWidth: number, halfHeight: number) => {
        const halfAcross = (card.width + 2 * halfWidth) / 2
        const halfDown = (card.height + 2 * halfHeight) / 2
        const across = stepsWhere(
          (step) => Math.abs(card.x + step * spotGrid - boxX) < halfAcross,
          (boxX - halfAcross - card.x) / spotGrid,
          (boxX + halfAcross - card.x) / spotGrid,
          left,
          right,
        )
        if (!across) return false
        const down = stepsWhere(
          (step) => Math.abs(card.y + step * spotGrid - boxY) < halfDown,
          (boxY - halfDown - card.y) / spotGrid,
          (boxY + halfDown - card.y) / spotGrid,
          top,
          bottom,
        )
        if (!down) return false
        for (let row = down[0]; row <= down[1]; row++) spots.fill(1, gridCell(across[0], row), gridCell(across[1], row) + 1)
        return false
      }
      someKeepOut(mark(takenSpots))
      mark(takenSpots)(card.venueX, card.venueY, screen.venueGap, screen.venueGap)
      someHeld(mark(heldSpots))
      // Off screen.
      const across = stepsWhere(
        (step) => onScreenAcross(card.x + step * spotGrid, 0),
        (card.width / 2 - card.x) / spotGrid,
        (screen.width - card.width / 2 - card.x) / spotGrid,
        left,
        right,
      )
      const down = stepsWhere(
        (step) => onScreenDown(card.y + step * spotGrid, 0),
        (card.height / 2 - card.y) / spotGrid,
        (screen.height - card.height / 2 - card.y) / spotGrid,
        top,
        bottom,
      )
      for (let row = top; row <= bottom; row++) {
        if (!across || !down || row < down[0] || row > down[1]) {
          takenSpots.fill(1, gridCell(left, row), gridCell(right, row) + 1)
          continue
        }
        takenSpots.fill(1, gridCell(left, row), gridCell(across[0], row))
        takenSpots.fill(1, gridCell(across[1] + 1, row), gridCell(right, row) + 1)
      }
    }
    // Whether a move on the grid fits, once markTakenSpots has marked the spots taken.
    const spotFits = (spot: Spot) => {
      if (takenSpots[spot.cell]) return false
      const wasHere = card.previous !== undefined && spot.dx === card.previous.dx && spot.dy === card.previous.dy
      return wasHere || !heldSpots[spot.cell]
    }

    // The cards and trails near, which the card's trail and the card keep clear of; worked out when first needed.
    let clearOf: { cards: CardBox[]; trails: Segment[] } | undefined
    // Whether a card moved this way would keep clear of trails: its own crossing no card, and no trail
    // already drawn crossing it.
    const trailsClear = ({ dx, dy }: ScreenOffset) => {
      clearOf ??= {
        cards: placed.filter((other) => near(other.x, other.y, other.width / 2 + gap, other.height / 2 + gap)),
        trails: trails.filter((trail) =>
          near((trail.x1 + trail.x2) / 2, (trail.y1 + trail.y2) / 2, Math.abs(trail.x1 - trail.x2) / 2, Math.abs(trail.y1 - trail.y2) / 2),
        ),
      }
      const x = card.x + dx
      const y = card.y + dy
      const halfWidth = card.width / 2 + gap
      const halfHeight = card.height / 2 + gap
      if (clearOf.trails.some((trail) => crosses(trail, x, y, halfWidth, halfHeight))) return false
      const own = { x1: x, y1: y, x2: card.venueX, y2: card.venueY }
      return clearOf.cards.every((other) => !crosses(own, other.x, other.y, other.width / 2 + gap, other.height / 2 + gap))
    }

    const oldSpot = card.previous
    const wasMoved = isMoved(oldSpot)
    const previous = !counted && wasMoved && fits(oldSpot, drift) ? oldSpot : undefined
    if (fewerAdjustments && !counted && oldSpot) {
      if (previous || (!wasMoved && fits(oldSpot, drift))) {
        place(card, oldSpot)
        continue
      }
      // The old position no longer fits. Minimize how far the card moves using the same places and
      // clearance checks as the usual venue-first search.
      markTakenSpots()
      const closest = closestTo(oldSpot, spotsFor(card), spotFits, fits(unmovedSpot) ? unmovedSpot : undefined)
      if (closest) place(card, closest)
      else {
        lookedAgo.set(card.gameId, 0)
        cluster(card)
      }
      continue
    }

    // Where it would sit, if that's clear (give or take the drift, if it sat there last time); or else
    // the nearest spot clear of trails, while it's little further than the nearest spot at all.
    let nearest: Spot | undefined = !counted && fits(unmovedSpot, card.previous && !wasMoved ? drift : 0) ? unmovedSpot : undefined
    let clear: Spot | undefined = nearest && trailsClear(unmovedSpot) ? unmovedSpot : undefined
    // A card in a card cluster last time looks for room only when its turn comes (see above).
    const looks = card.revealed || card.lookedAgo === undefined || !screen.moving || card === looking
    if (!counted && !clear && !previous && looks) {
      markTakenSpots()
      for (const spot of spotsFor(card)) {
        if (nearest && spot.trail > nearest.trail + clearTrailAllowance) break
        if (!spotFits(spot)) continue
        nearest ??= spot
        if (trailsClear(spot)) {
          clear = spot
          break
        }
      }
    }
    // As the camera moves, a card moved further than venueReach from its venue comes nearer, where there's room.
    let kept = previous
    if (previous && clear !== unmovedSpot && (screen.moving || screen.cameraMoving)) {
      const was = trailLength({ ...card, x: card.x + previous.dx, y: card.y + previous.dy })
      if (was > venueReach) {
        // Only a spot comesNearer nearer can take its place, so only those are marked.
        markTakenSpots(spotsWithin(was - comesNearer, card))
        for (const spot of spotsFor(card)) {
          if (spot.trail + comesNearer > was) break
          if (spotFits(spot)) {
            clear = spot
            kept = undefined
            break
          }
        }
      }
    }
    const best = clear ?? nearest
    const shift = kept && clear !== unmovedSpot ? kept : best && { dx: best.dx, dy: best.dy }
    if (shift) {
      place(card, shift)
      continue
    }
    lookedAgo.set(card.gameId, looks ? 0 : card.lookedAgo! + 1)
    cluster(card)
  }
  return { shifts, cardClusters, lookedAgo }
}

function closestTo(
  previous: ScreenOffset,
  candidates: readonly Spot[],
  fits: (spot: Spot) => boolean,
  closest: ScreenOffset | undefined,
): ScreenOffset | undefined {
  const distanceSquared = ({ dx, dy }: ScreenOffset) => (dx - previous.dx) ** 2 + (dy - previous.dy) ** 2
  let bestDistance = closest ? distanceSquared(closest) : Infinity
  for (const candidate of candidates) {
    const distance = distanceSquared(candidate)
    if (distance >= bestDistance || !fits(candidate)) continue
    bestDistance = distance
    closest = candidate
  }
  return closest
}

/** One way across the screen: where a card is along it, how far it was moved, and how big it is. */
interface Axis {
  center: 'x' | 'y'
  shift: 'dx' | 'dy'
  size: 'width' | 'height'
}
const horizontal: Axis = { center: 'x', shift: 'dx', size: 'width' }
const vertical: Axis = { center: 'y', shift: 'dy', size: 'height' }

/**
 * Brings the moved cards the globe has turned off screen since last time back on, by where they were
 * then, pushing the moved cards in their way along with them. A crowd of cards reaching to the edge
 * of the screen is packed against it, so as the globe turns the crowd toward that edge, the card
 * there would otherwise find every spot near it taken, and leave for the room opening up on the far
 * side of the crowd. A card is pushed no further than a jump, and a push stops at a card sitting over
 * its venue or at the other edge of the screen, leaving the card to find room as it would. A card
 * pushed onto a venue or a name finds room elsewhere (see arrange): the one card nearest the crowd
 * leaves, rather than every card pushing it.
 */
function pushOnScreen(cards: readonly CardBox[], screen: CardScene): CardBox[] {
  // Where each card was moved to last time, as pushed so far.
  const was = new Map(cards.flatMap((card) => (card.previous ? [[card.gameId, card.previous] as const] : [])))

  // Pushes a card `distance` pixels along an axis, and the moved cards in its way as far as it takes
  // to keep the gap between them; or, if that would push a card off screen, further than a jump or
  // from over its venue, nothing.
  const push = (pushed: CardBox, along: Axis, distance: number) => {
    const across = along === horizontal ? vertical : horizontal
    const direction = Math.sign(distance)
    const pushes = new Map([[pushed.gameId, distance]])
    const centerAfterPush = (card: CardBox, axis: Axis) =>
      card[axis.center] + was.get(card.gameId)![axis.shift] + (axis === along ? (pushes.get(card.gameId) ?? 0) : 0)
    const queue = [pushed]
    for (const card of queue) {
      const center = centerAfterPush(card, along)
      if (center - card[along.size] / 2 < 0 || center + card[along.size] / 2 > screen[along.size]) return
      for (const other of cards) {
        if (other === card || !was.has(other.gameId)) continue
        // Cards beside each other across the push, give or take the drift, aren't in each other's way.
        const besideBy = (card[across.size] + other[across.size]) / 2 + gap - drift
        if (Math.abs(centerAfterPush(other, across) - centerAfterPush(card, across)) >= besideBy) continue
        // How far the other card is ahead of this one, in the push's direction, and must be.
        const ahead = (centerAfterPush(other, along) - center) * direction
        const needed = (card[along.size] + other[along.size]) / 2 + gap
        if (ahead < 0 || ahead >= needed) continue
        if (other.locked || !isMoved(was.get(other.gameId))) return
        const pushedBy = (pushes.get(other.gameId) ?? 0) + (needed - ahead) * direction
        if (Math.abs(pushedBy) > cardJump) return
        pushes.set(other.gameId, pushedBy)
        queue.push(other)
      }
    }
    for (const [gameId, pushedBy] of pushes) {
      const at = was.get(gameId)!
      was.set(gameId, { ...at, [along.shift]: at[along.shift] + pushedBy })
    }
  }

  // By rank and then game order, as cards are arranged, so the same cards always land the same way.
  const order = [...cards].sort((a, b) => a.rank - b.rank || (a.gameId < b.gameId ? -1 : a.gameId > b.gameId ? 1 : 0))
  for (const along of [horizontal, vertical]) {
    for (const card of order) {
      if (card.locked) continue
      const at = was.get(card.gameId)
      if (!isMoved(at)) continue
      const center = card[along.center] + at[along.shift]
      const half = card[along.size] / 2
      // How far it takes to bring the card back on screen, off one edge or the other.
      const backOn = Math.max(0, half - center) || Math.min(0, screen[along.size] - half - center)
      if (backOn !== 0 && Math.abs(backOn) <= cardJump) push(card, along, backOn)
    }
  }
  return cards.map((card) => (was.get(card.gameId) === card.previous ? card : { ...card, previous: was.get(card.gameId) }))
}

/** Whether a card was moved from where it would sit: it had room, somewhere other than above its venue. */
function isMoved(shift: ScreenOffset | undefined): shift is ScreenOffset {
  return shift !== undefined && (shift.dx !== 0 || shift.dy !== 0)
}

/** Whether a line passes through a box, given by its center and half its size. */
function crosses({ x1, y1, x2, y2 }: Segment, x: number, y: number, halfWidth: number, halfHeight: number): boolean {
  // Narrow down the part of the line within the box one axis at a time.
  let from = 0
  let to = 1
  for (const [start, delta, low, high] of [
    [x1, x2 - x1, x - halfWidth, x + halfWidth],
    [y1, y2 - y1, y - halfHeight, y + halfHeight],
  ]) {
    if (delta === 0) {
      if (start <= low || start >= high) return false
      continue
    }
    const a = (low - start) / delta
    const b = (high - start) / delta
    from = Math.max(from, Math.min(a, b))
    to = Math.min(to, Math.max(a, b))
    if (from >= to) return false
  }
  return true
}

/** How each game shows once the card layout has gathered the venues and routed the trails. */
function showGatherings(
  placements: ReadonlyMap<string, CardPlacement>,
  marks: readonly Mark[],
): { showing: Map<string, Showing>; gathered: Gathering[]; cardClusters: (readonly string[])[] } {
  const showing = new Map<string, Showing>()
  for (const [gameId, { offset, moved, trail, firstLeg }] of placements) {
    if (trail) showing.set(gameId, { as: 'card', offset, moved, trail, ...(firstLeg && { firstLeg }) })
  }
  const gathered: Gathering[] = []
  const cardClusters: (readonly string[])[] = []
  for (const mark of marks) {
    const trails = mark.cards.map(({ gameId }) => gameId)
    const counted = mark.clustered.map(({ gameId }) => gameId)
    const at: ScreenSpot = mark.at !== undefined ? { venueOf: mark.at } : { x: mark.x, y: mark.y }
    const kind =
      counted.length === 0 ? (trails.length === 1 ? 'venueDot' : 'venueCluster') : counted.length + trails.length === 1 ? 'smallPin' : 'cardCluster'
    gathered.push({ kind, trails, noRoom: counted, at })
    if (kind === 'smallPin') showing.set(counted[0], { as: 'smallPin' })
    if (kind !== 'cardCluster') continue
    const games = [...counted, ...trails]
    cardClusters.push(games)
    for (const gameId of counted) showing.set(gameId, { as: 'inCardCluster', cardCluster: games })
    for (const gameId of trails) {
      const card = showing.get(gameId)
      if (card?.as === 'card') showing.set(gameId, { ...card, cardCluster: games })
    }
  }
  return { showing, gathered, cardClusters }
}

/**
 * Where cards' trails end on screen, or a card cluster: a venue dot for one card, a venue cluster for
 * more, and a card cluster once it holds a game with no room.
 */
interface Mark {
  /** The games whose cards are on screen, their trails ending here. */
  cards: ScreenCard[]
  /** The games with no room for a card. */
  clustered: ScreenCard[]
  x: number
  y: number
  /** While it's a venue dot or a card cluster as placing left it: the game at whose venue it is. */
  at?: string
}

/**
 * Gathers cards' venue dots and card clusters so no two overlap: the two marks that overlap most become
 * one in the middle of their games' venues on screen (a venue cluster is wider than a dot; a card
 * cluster is as wide as cardLayoutLayers draws it), and again until none overlap; of two that
 * overlap as much, the first. How far apart each pair is is worked out once, and again only for the
 * mark just made: a crowd of cards can make many clusters a frame.
 */
function gatherMarks(cards: readonly ScreenCard[], noRoom: readonly ScreenCard[][], sizes: VenueSizes): Mark[] {
  // The cards' venues, then the card clusters, each at its first game's venue (see CardCluster), in
  // order; a mark gathered into another leaves an empty place.
  const marks: (Mark | null)[] = [
    ...cards.map((card): Mark => ({ cards: [card], clustered: [], x: card.venueX, y: card.venueY, at: card.gameId })),
    ...noRoom.map((games): Mark => ({ cards: [], clustered: games, x: games[0].venueX, y: games[0].venueY, at: games[0].gameId })),
  ]
  const count = marks.length
  const reach = ({ cards, clustered }: Mark) =>
    clustered.length === 1 && cards.length === 0 ? sizes.smallPin ?? sizes.cardCluster
      : clustered.length > 0 ? sizes.cardCluster : cards.length === 1 ? sizes.dot : sizes.venueCluster
  // How far apart two marks are, edge to edge, the first before the second: they overlap below 0.
  const gaps = new Float64Array(count * count)
  const gapBetween = (i: number, j: number) => {
    const [a, b] = [marks[i]!, marks[j]!]
    gaps[i * count + j] = Math.hypot(a.x - b.x, a.y - b.y) - reach(a) - reach(b)
  }
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) gapBetween(i, j)
  for (;;) {
    let most: { i: number; j: number; gap: number } | null = null
    for (let i = 0; i < count; i++) {
      if (!marks[i]) continue
      for (let j = i + 1; j < count; j++) {
        const gap = gaps[i * count + j]
        if (marks[j] && gap < 0 && (!most || gap < most.gap)) most = { i, j, gap }
      }
    }
    if (!most) return marks.filter((mark) => mark !== null)
    const [a, b] = [marks[most.i]!, marks[most.j]!]
    const cards = [...a.cards, ...b.cards]
    const clustered = [...a.clustered, ...b.clustered]
    const games = [...cards, ...clustered]
    const middle = (of: (card: ScreenCard) => number) => games.reduce((sum, card) => sum + of(card), 0) / games.length
    marks[most.i] = { cards, clustered, x: middle((card) => card.venueX), y: middle((card) => card.venueY) }
    marks[most.j] = null
    for (let k = 0; k < count; k++) {
      if (k === most.i || !marks[k]) continue
      if (k < most.i) gapBetween(k, most.i)
      else gapBetween(most.i, k)
    }
  }
}

/** Whether two offsets match to well under a pixel: a gathered endpoint is a mean of venues, so a resize can change its last bits. */
function sameOffset(a: { dx: number; dy: number }, b: { dx: number; dy: number }): boolean {
  return Math.abs(a.dx - b.dx) < 0.01 && Math.abs(a.dy - b.dy) < 0.01
}
