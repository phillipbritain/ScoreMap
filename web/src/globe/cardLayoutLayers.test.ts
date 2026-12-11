import type { Feature, FeatureCollection, Point } from 'geojson'
import { describe, expect, it } from 'vitest'
import type { CardLayout, Gathering, Showing } from './cardLayout'
import { cardCornerRadius } from './cardDot'
import { CardLayoutSubmitter, cardLayoutDrawing, maxDrift, type CardOnGlobe } from './cardLayoutLayers'
import { mixColors } from '../theme/palette'
import { themeWith } from '../theme/testTheme'

// A stand-in for the map's: screen pixels to longitude and latitude, simply scaled.
const unproject = (x: number, y: number): [number, number] => [x / 10, -y / 10]

const card = (gameId: string, venueX: number, venueY: number, lngLat: [number, number]): CardOnGlobe => ({
  gameId,
  status: 'Live',
  color: `#${gameId}${gameId}${gameId}${gameId}${gameId}${gameId}`,
  venueX,
  venueY,
  width: 100,
  height: 60,
  lngLat,
  hotIndicator: false,
})

const sitting: Showing = { as: 'card', offset: { dx: 0, dy: -6 }, moved: false, trail: { x1: 100, y1: 194, x2: 100, y2: 200 } }
const moved: Showing = { as: 'card', offset: { dx: 120, dy: -6 }, moved: true, trail: { x1: 170, y1: 164, x2: 100, y2: 200 } }

// Each in a color of its own: a's is #aaaaaa.
const a = card('a', 100, 200, [10, -20.5])
const b = card('b', 100, 200, [10, -20.5])
const c = { ...card('c', 300, 400, [30, -40.5]), status: 'Final' as const }
const d = { ...card('d', 300, 400, [30, -40.5]), status: 'Final' as const }

/** A card layout's result, as the card layout would give it (see cardLayout). */
const laidOut = (showing: Record<string, Showing>, gatherings: Gathering[]): Pick<CardLayout, 'shows' | 'gatherings'> => ({
  shows: (gameId) => showing[gameId] ?? { as: 'notLaidOut' },
  gatherings: () => gatherings,
})

const dot = (gameId: string): Gathering => ({ kind: 'venueDot', trails: [gameId], noRoom: [], at: { venueOf: gameId } })

// a and b at one venue, their trails meeting at a venue cluster there; c and d in a card cluster at c's venue.
const allFour = laidOut(
  { a: sitting, b: moved, c: { as: 'inCardCluster', cardCluster: ['c', 'd'] }, d: { as: 'inCardCluster', cardCluster: ['c', 'd'] } },
  [
    { kind: 'venueCluster', trails: ['a', 'b'], noRoom: [], at: { x: 100, y: 200 } },
    { kind: 'cardCluster', trails: [], noRoom: ['c', 'd'], at: { venueOf: 'c' } },
  ],
)

const drawing = (cards: CardOnGlobe[] = [a, b, c, d], layout = allFour) => cardLayoutDrawing(cards, layout, unproject, themeWith())
const features = (kind: string, cards?: CardOnGlobe[], layout?: Pick<CardLayout, 'shows' | 'gatherings'>) =>
  drawing(cards, layout).source.features.filter((feature) => feature.properties?.kind === kind)

describe('cardLayoutDrawing', () => {
  it("draws a card's trail from the card's edge, as far from its venue on screen as the card, to its venue dot, moved or not, in its game's color, named for its game", () => {
    expect(drawing([a], laidOut({ a: sitting }, [dot('a')])).trails).toEqual([
      { gameId: 'a', color: '#aaaaaa', venue: [10, -20.5], start: { dx: 0, dy: -6 }, end: [10, -20.5], dot: true },
    ])
    expect(drawing([b], laidOut({ b: moved }, [dot('b')])).trails).toEqual([
      { gameId: 'b', color: '#bbbbbb', venue: [10, -20.5], start: { dx: 70, dy: -36 }, end: [10, -20.5], dot: true },
    ])
  })

  it("starts a trail leaving at its card's corner on the rounded corner, so it touches the card's border", () => {
    // Its card's bottom left corner, from its box: the card's box is 100 by 60, from (70, -66) to (170, -6) from its venue.
    const atCorner: Showing = { ...moved, trail: { x1: 170, y1: 194, x2: 100, y2: 200 } }
    const [{ start }] = drawing([b], laidOut({ b: atCorner }, [dot('b')])).trails
    const inset = cardCornerRadius * (1 - Math.SQRT1_2)
    expect(start.dx).toBeCloseTo(70 + inset)
    expect(start.dy).toBeCloseTo(-6 - inset)
  })

  it('draws no trail for a game in a card cluster', () => {
    expect(drawing().trails.map(({ gameId }) => gameId)).toEqual(['a', 'b'])
  })

  it('has the trails of a venue cluster meet at it, with no dots of their own, where it is on the globe', () => {
    expect(drawing().trails.map(({ gameId, end, dot }) => [gameId, end, dot])).toEqual([
      ['a', [10, -20], false],
      ['b', [10, -20], false],
    ])
    expect(features('venueCluster').map(({ geometry }) => (geometry as Point).coordinates)).toEqual([[10, -20]])
  })

  it('draws a venue cluster with the status the most prominent of its games shows as', () => {
    const upcoming = { ...a, status: 'Upcoming' as const }
    expect(features('venueCluster', [upcoming, b, c, d]).map(({ properties }) => properties?.status)).toEqual(['Live'])
  })

  it("draws a card cluster at its first game's venue, with its count and the status it shows as", () => {
    expect(features('cardCluster')).toEqual([
      {
        type: 'Feature',
        // c's and d's colors differ (see clusterColor).
        properties: { kind: 'cardCluster', status: 'Final', sharedColor: 'mixed', count: 2, firstGameId: 'c', hotIndicator: false },
        geometry: { type: 'Point', coordinates: [30, -40.5] },
      } satisfies Feature<Point>,
    ])
    expect(drawing().cardClusters).toEqual([{ gameIds: ['c', 'd'], lngLat: [30, -40.5] }])
  })

  it('draws a lone game with no room as its small pin at its venue, named for its game', () => {
    const lone = { ...c, status: 'Live' as const, hotIndicator: true }
    const alone = drawing([lone], laidOut({ c: { as: 'smallPin' } }, [{ kind: 'smallPin', trails: [], noRoom: ['c'], at: { venueOf: 'c' } }]))
    expect(alone.cardClusters).toEqual([])
    expect(alone.source.features).toEqual([
      {
        type: 'Feature',
        properties: { kind: 'smallPin', gameId: 'c', status: 'Live', color: '#cccccc', hotIndicator: true },
        geometry: { type: 'Point', coordinates: [30, -40.5] },
      } satisfies Feature<Point>,
    ])
  })

  it("dims an Upcoming or Final game's color toward the paper, as far as its status's dim, on its trail, small pin and venue cluster", () => {
    const dimmed = themeWith((draft) => {
      draft.pin.upcoming.dim = 0.5
      draft.pin.final.dim = 1
    })
    const paper = dimmed.palette.background.paper
    const draw = (cards: CardOnGlobe[], layout: Pick<CardLayout, 'shows' | 'gatherings'>) => cardLayoutDrawing(cards, layout, unproject, dimmed)
    const kind = (drawn: ReturnType<typeof draw>, k: string) => drawn.source.features.filter((f) => f.properties?.kind === k)

    // A Live game's trail keeps its color; an Upcoming game's is mixed halfway; a Final game's all the way.
    const upcoming = { ...a, status: 'Upcoming' as const }
    expect(draw([a], laidOut({ a: sitting }, [dot('a')])).trails[0].color).toBe('#aaaaaa')
    expect(draw([upcoming], laidOut({ a: sitting }, [dot('a')])).trails[0].color).toBe(mixColors('#aaaaaa', paper, 0.5))
    expect(draw([c], laidOut({ c: sitting }, [dot('c')])).trails[0].color).toBe(paper)

    const pin = draw([c], laidOut({ c: { as: 'smallPin' } }, [{ kind: 'smallPin', trails: [], noRoom: ['c'], at: { venueOf: 'c' } }]))
    expect(kind(pin, 'smallPin')[0].properties?.color).toBe(paper)

    // A venue cluster dims by the status it shows as: Final only when all its games are, in the accent
    // where their colors differ.
    const atOneVenue = laidOut({ a: sitting, b: moved }, [{ kind: 'venueCluster', trails: ['a', 'b'], noRoom: [], at: { x: 100, y: 200 } }])
    const finals = [{ ...a, status: 'Final' as const }, { ...b, status: 'Final' as const }]
    expect(kind(draw(finals, atOneVenue), 'venueCluster')[0].properties?.color).toBe(paper)
    const sameColor = [upcoming, { ...a, gameId: 'b', status: 'Final' as const }]
    expect(kind(draw(sameColor, atOneVenue), 'venueCluster')[0].properties?.color).toBe(mixColors('#aaaaaa', paper, 0.5))
    expect(kind(draw([a, b], atOneVenue), 'venueCluster')[0].properties?.color).toBe(dimmed.palette.accent)
  })

  it("dims nothing in Past events, where every game is Final: a trail, small pin and venue cluster keep their game's color, and a card cluster is marked whole", () => {
    const dimmed = themeWith((draft) => {
      draft.pin.final.dim = 1
    })
    const draw = (cards: CardOnGlobe[], layout: Pick<CardLayout, 'shows' | 'gatherings'>) => cardLayoutDrawing(cards, layout, unproject, dimmed, true)
    const kind = (drawn: ReturnType<typeof draw>, k: string) => drawn.source.features.filter((f) => f.properties?.kind === k)

    expect(draw([c], laidOut({ c: sitting }, [dot('c')])).trails[0].color).toBe('#cccccc')
    const pin = draw([c], laidOut({ c: { as: 'smallPin' } }, [{ kind: 'smallPin', trails: [], noRoom: ['c'], at: { venueOf: 'c' } }]))
    expect(kind(pin, 'smallPin')[0].properties?.color).toBe('#cccccc')
    const atOneVenue = laidOut({ c: sitting, d: moved }, [{ kind: 'venueCluster', trails: ['c', 'd'], noRoom: [], at: { x: 300, y: 400 } }])
    expect(kind(draw([c, { ...c, gameId: 'd' }], atOneVenue), 'venueCluster')[0].properties?.color).toBe('#cccccc')
    expect(kind(draw([a, b, c, d], allFour), 'cardCluster')[0].properties?.undimmed).toBe(true)
    // Not on the running game board.
    expect(features('cardCluster')[0].properties?.undimmed).toBeUndefined()
  })

  it('shows the hot indicator on a card cluster holding a game showing it, but never on a venue cluster', () => {
    const hot = [{ ...a, hotIndicator: true }, b, c, { ...d, hotIndicator: true }]

    expect(features('cardCluster', hot).map(({ properties }) => properties?.hotIndicator)).toEqual([true])
    expect(features('venueCluster', hot).map(({ properties }) => properties?.hotIndicator)).toEqual([undefined])
  })

  it('gives every card with room a footprint where it is, moved or not, at its venue and offset to it on screen', () => {
    expect(features('footprint').map(({ geometry, properties }) => [(geometry as Point).coordinates, properties?.offset])).toEqual([
      // Each centered on its card, 36 px above its venue and 120 px to the side when moved, so its foot
      // is half a footprint (50) below that.
      [[10, -20.5], [0, -11]],
      [[10, -20.5], [120, -11]],
    ])
  })

  describe('a card cluster that cards’ trails meet at', () => {
    // p and q with no room, r's and s's cards on screen, their trails meeting at the card cluster between their venues.
    const p = card('p', 500, 500, [50, -50])
    const q = { ...card('q', 500, 500, [50, -50]), hotIndicator: true }
    const r = { ...card('r', 490, 500, [49, -50]), status: 'Upcoming' as const }
    const s = { ...card('s', 510, 500, [51, -50]), status: 'Final' as const }
    const games = ['p', 'q', 'r', 's']
    const layout = laidOut(
      {
        p: { as: 'inCardCluster', cardCluster: games },
        q: { as: 'inCardCluster', cardCluster: games },
        r: { ...moved, cardCluster: games },
        s: { ...moved, cardCluster: games },
      },
      [{ kind: 'cardCluster', trails: ['r', 's'], noRoom: ['p', 'q'], at: { x: 500, y: 500 } }],
    )
    const crowd = (cards: CardOnGlobe[] = [p, q, r, s]) => drawing(cards, layout)

    it('counts every game, and shows as the most prominent status among them, with the hot indicator only for a game with no room', () => {
      const [cluster] = crowd().source.features.filter((feature) => feature.properties?.kind === 'cardCluster')
      expect([cluster.properties?.count, cluster.properties?.status, cluster.properties?.hotIndicator]).toEqual([4, 'Live', true])
      const onlyOnScreenHot = [p, { ...q, hotIndicator: false }, { ...r, hotIndicator: true }, s]
      expect(crowd(onlyOnScreenHot).source.features.find((feature) => feature.properties?.kind === 'cardCluster')?.properties?.hotIndicator).toBe(false)
      // A Live event whose trail joins a cluster of Final events raises the cluster's displayed status to Live.
      const finalClusterWithLiveTrail = [
        { ...p, status: 'Final' as const },
        { ...q, status: 'Final' as const },
        { ...r, status: 'Live' as const },
        s,
      ]
      expect(crowd(finalClusterWithLiveTrail).source.features.find((feature) => feature.properties?.kind === 'cardCluster')?.properties?.status).toBe('Live')
    })

    it('has the trails of its games with cards on screen meet at it, where it is on the globe', () => {
      expect(crowd().trails.map(({ gameId, end, dot }) => [gameId, end, dot])).toEqual([
        ['r', [50, -50], false],
        ['s', [50, -50], false],
      ])
    })

    it('gives all its games, those with no room first, for pulses over it', () => {
      expect(crowd().cardClusters).toEqual([{ gameIds: ['p', 'q', 'r', 's'], lngLat: [50, -50] }])
    })
  })
})

describe('CardLayoutSubmitter', () => {
  // A stand-in for the map's camera, with the globe turned `turned` px to the right: places on the
  // globe to screen pixels, and back.
  let turned = 0
  const project = ([lng, lat]: [number, number]) => ({ x: lng * 10 + turned, y: -lat * 10 })
  const turnedUnproject = (x: number, y: number): [number, number] => [(x - turned) / 10, -y / 10]
  const source = () => {
    const given: FeatureCollection[] = []
    return { given, setData: (data: FeatureCollection) => given.push(data) }
  }
  // a's card nudged `dx` px to the side, its footprint with it; a and b's venue cluster at (100, 200) on screen.
  const nudged = (dx: number, cards = [a, b, c, d]) => {
    const inCluster: Showing = { as: 'inCardCluster', cardCluster: ['c', 'd'] }
    const layout = laidOut({ a: { ...sitting, offset: { dx, dy: -6 } }, b: moved, c: inCluster, d: inCluster }, [
      { kind: 'venueCluster', trails: ['a', 'b'], noRoom: [], at: { x: 100, y: 200 } },
      { kind: 'cardCluster', trails: [], noRoom: ['c', 'd'], at: { venueOf: 'c' } },
    ])
    return cardLayoutDrawing(cards, layout, turnedUnproject, themeWith())
  }
  const submitter = () => {
    turned = 0
    return new CardLayoutSubmitter(project)
  }

  it('gives a source its first drawing, and a new source (a new style’s) the same drawing again', () => {
    const submitting = submitter()
    const [first, second] = [source(), source()]
    expect(submitting.submit(nudged(0), first, false)).toBe(true)
    expect(submitting.submit(nudged(0), first, false)).toBe(false)
    expect(submitting.submit(nudged(0), second, false)).toBe(true)
    expect(second.given).toEqual([nudged(0).source])
  })

  it('gives a drawing again once a point worked out on screen has drifted, frame by frame, past the threshold since the last given', () => {
    const submitting = submitter()
    const map = source()
    submitting.submit(nudged(0), map, false)
    // Each frame the globe turns 0.3 px, under the threshold, and the venue cluster stays at (100, 200) on screen.
    turned = 0.3
    expect(submitting.submit(nudged(0), map, false)).toBe(false)
    turned = 0.6
    expect(submitting.submit(nudged(0), map, false)).toBe(true)
    turned = 0.9
    expect(submitting.submit(nudged(0), map, false)).toBe(false)
    expect(map.given).toHaveLength(2)
  })

  it('gives a drawing again once a footprint has drifted, frame by frame, past the threshold since the last given', () => {
    const submitting = submitter()
    const map = source()
    submitting.submit(nudged(0), map, false)
    expect(submitting.submit(nudged(maxDrift.still.footprint * 0.6), map, false)).toBe(false)
    expect(submitting.submit(nudged(maxDrift.still.footprint * 1.2), map, false)).toBe(true)
  })

  it('lets a point or footprint drift further while the camera moves than while it is still', () => {
    const points = submitter()
    const map = source()
    points.submit(nudged(0), map, true)
    turned = (maxDrift.still.point + maxDrift.moving.point) / 2
    expect(points.submit(nudged(0), map, true)).toBe(false)
    expect(points.submit(nudged(0), map, false)).toBe(true)

    const footprints = submitter()
    const other = source()
    const between = (maxDrift.still.footprint + maxDrift.moving.footprint) / 2
    footprints.submit(nudged(0), other, true)
    expect(footprints.submit(nudged(between), other, true)).toBe(false)
    expect(footprints.submit(nudged(between), other, false)).toBe(true)
  })

  it('gives a drawing again when anything fixed changes, however little it drifted', () => {
    const submitting = submitter()
    const map = source()
    submitting.submit(nudged(0), map, true)
    expect(submitting.submit(nudged(0, [{ ...a, lngLat: [10, -20.4] }, b, c, d]), map, true)).toBe(true)
    expect(submitting.submit(nudged(0, [a, b, { ...c, status: 'Live' }, d]), map, true)).toBe(true)
    expect(submitting.submit(nudged(0, [a, b, { ...c, status: 'Live' }, d]), map, true)).toBe(false)
  })
})
