import type { FeatureCollection } from 'geojson'
import { describe, expect, it, vi } from 'vitest'
import type { Game, GameSides, GameStatus } from '../games/game'
import type { PlacedGame } from '../games/placedGames'
import { cardComingDuration } from './cardComings'
import { defaultScoreCardDisplay, scoreCardDisplay, type ScoreCardDisplaySettings } from './globeDisplay'
import { globeSettling, maxSettlingFrames, type GlobeSettling } from './globeSettling'
import type { ScreenOffset } from './cardLayout'
import type { DrawingSource } from './cardLayoutLayers'
import { cardRank, nearCenter, scoreCardScene, type CardEntrance, type CardsOnPage, type SceneFrame, type ScoreCardScene } from './scoreCardScene'
import type { TrailOnGlobe } from './trailLayer'

const screen = { width: 1000, height: 600 }
// Far enough apart that their cards sit over their venues.
const venues: Record<string, [number, number]> = { A: [-3, 0], B: [0, 0], C: [3, 0] }

function game(id: string, [longitude, latitude]: [number, number] = venues[id]): PlacedGame {
  // All a game's card needs of it here: where its venue is, and what it ranks by.
  const side = { rank: null }
  return { id, status: 'Live', hot: false, venue: { longitude, latitude }, contest: { kind: 'sides', home: side, away: side } } as unknown as PlacedGame
}

/** A card on the fake page: where it is, how it entered, and where the layout last put it. */
interface CardShown {
  lngLat: [number, number]
  entrance: CardEntrance
  /** Whether it's done coming in or appearing (see CardsOnPage.cameIn). */
  cameIn: boolean
  /** Where the layout last put it, once it's been laid out. */
  placed?: { offset: ScreenOffset; moved: boolean; inCardCluster: boolean; glides: boolean; trailDot: ScreenOffset | null }
}

/** A card's size on the fake page, unless given another. */
const cardSize = { width: 80, height: 40 }

/**
 * The page the scene tells, keeping the cards on it and those going out, as the page would, and each
 * card's trail as the map would draw it. It throws on a call no page could follow, such as placing a
 * card already placed or removing one not going out.
 */
function fakePage() {
  const cardsShown = new Map<string, CardShown>()
  /** Cards going out: how far in each started, and whether it's fading out of view rather than going. */
  const goingOut = new Map<string, { since: number; outOfView: boolean }>()
  let trailsShown: TrailOnGlobe[] = []
  const drawings: FeatureCollection[] = []
  const source: DrawingSource = { setData: (data) => drawings.push(data) }
  const page = {
    /** Whether each card drawn is redrawn, as a card whose clock changes every frame would be. */
    redraws: false,
    /** Each card's size as measured when it's drawn, if not cardSize. */
    sizes: new Map<string, { width: number; height: number }>(),
    /** How many times the cards have been put where a layout has them, and the layout drawn. */
    layoutsDrawn: 0,
    source,
    drawings,
  }
  const shown = (gameId: string) => {
    const card = cardsShown.get(gameId)
    if (!card) throw new Error(`No card for ${gameId} on the page`)
    return card
  }
  const cardsOnPage: CardsOnPage = {
    place: (gameId, lngLat, entrance) => {
      if (cardsShown.has(gameId)) throw new Error(`A card for ${gameId} is on the page already`)
      if (goingOut.has(gameId)) throw new Error(`The old card for ${gameId} is still going out`)
      cardsShown.set(gameId, { lngLat, entrance, cameIn: false })
    },
    drawCards: (cards) => {
      for (const card of cards) {
        shown(card.gameId).lngLat = card.lngLat
        const { width, height } = page.sizes.get(card.gameId) ?? cardSize
        card.width = width
        card.height = height
      }
      return page.redraws
    },
    placeCards: (cards) => {
      for (const { gameId, offset, moved, glide, inCardCluster, trailDot } of cards) {
        shown(gameId).placed = { offset, moved, inCardCluster, glides: glide !== undefined, trailDot }
      }
      page.layoutsDrawn++
    },
    cameIn: (gameId) => {
      shown(gameId).cameIn = true
    },
    showTrails: (trails) => (trailsShown = trails),
    goOut: (gameId, since, outOfView) => {
      shown(gameId)
      cardsShown.delete(gameId)
      goingOut.set(gameId, { since, outOfView })
    },
    dispose: (gameId) => {
      shown(gameId)
      cardsShown.delete(gameId)
    },
    removeGoingOut: (gameId) => {
      if (!goingOut.delete(gameId)) throw new Error(`No card for ${gameId} going out`)
    },
  }
  return { cardsOnPage, page, cardsShown, goingOut, trailsShown: () => trailsShown }
}

function sceneOnPage(syncCards = () => false, display: ScoreCardDisplaySettings = defaultScoreCardDisplay) {
  const page = fakePage()
  /** Whether the map's card layout source has loaded the layout, as the settling asks on going idle. */
  const layout = { loaded: true }
  // By default the tests draw the scene's frames themselves (see framesUntilSettled).
  const settling = globeSettling({ onStage: () => {}, onReady: () => {}, syncCards, askForFrame: () => {}, layoutLoaded: () => layout.loaded })
  const clock = { now: 0 }
  const scene = scoreCardScene({ page: page.cardsOnPage, settling, display, reducedMotion: () => false, now: () => clock.now })
  return { scene, settling, layout, clock, ...page }
}

/**
 * A frame of the map on a flat globe, the camera over `pan` degrees of longitude: a degree is 100
 * pixels, the point under the camera in the middle of the screen, and past 90° from it behind the globe.
 */
function frame(pan = 0, source: DrawingSource = { setData() {} }): SceneFrame {
  const venueOf = ([longitude, latitude]: [number, number]) => ({ x: screen.width / 2 + (longitude - pan) * 100, y: screen.height / 2 - latitude * 100 })
  return {
    behindGlobe: ([longitude]) => Math.abs(longitude - pan) > 90,
    onScreen: (lngLat) => {
      const { x, y } = venueOf(lngLat)
      return x >= 0 && y >= 0 && x <= screen.width && y <= screen.height
    },
    venue: venueOf,
    unproject: (x, y) => [pan + (x - screen.width / 2) / 100, (screen.height / 2 - y) / 100],
    drawingSource: () => source,
    screen: () => screen,
    layoutScene: () => ({ venueGap: 10, names: [], cameraMoving: false, venueSizes: { dot: 5, venueCluster: 5, cardCluster: 20 } }),
  }
}

/** Frames until the scene asks for no more, as the map draws them while it does: how many it asked for. */
function framesUntilSettled(scene: ScoreCardScene, pan = 0): number {
  let asked = 0
  while (scene.frame(frame(pan)) === 'askForFrame') asked++
  return asked
}

/** Brings the globe to Ready, as the map going idle after the cards settle does: cards then fade and glide. */
function ready(scene: ScoreCardScene, settling: GlobeSettling) {
  settling.gamesArrived()
  framesUntilSettled(scene)
  settling.wentIdle()
  expect(settling.stage()).toBe('ready')
}

describe('scoreCardScene', () => {
  it('locks the displayed offset through camera moves and restores it when a pinned card returns to view', () => {
    const { scene } = sceneOnPage()
    scene.showGames([game('A', [0, 0]), game('B', [0, 0])])
    framesUntilSettled(scene)
    const moved = scene.shows('B')
    expect(moved).toMatchObject({ as: 'card', moved: true })

    scene.setPinned(['B'])
    // The game it was moved apart from leaves: the pinned card keeps its place.
    scene.showGames([game('B', [0, 0])])
    framesUntilSettled(scene)
    scene.cameraMoved()
    framesUntilSettled(scene, -20)
    expect(scene.shows('B').as).toBe('notLaidOut')
    scene.cameraMoved()
    framesUntilSettled(scene, -1)
    if (moved.as !== 'card') throw new Error('Expected the moved card to have an offset')
    expect(scene.shows('B')).toMatchObject({ as: 'card', offset: moved.offset })

    scene.setPinned([])
    framesUntilSettled(scene, -1)
    expect(scene.shows('B')).toMatchObject({ as: 'card', moved: false })
  })

  describe('Ready', () => {
    it('waits for the first frame to lay out the cards, and the map to go idle with that layout loaded', () => {
      const { scene, settling, layout } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      settling.gamesArrived()
      // Idle before any frame placed the cards, as before the style loads.
      settling.wentIdle()
      expect(settling.stage()).toBe('drawing')

      expect(framesUntilSettled(scene)).toBeGreaterThan(0)
      layout.loaded = false
      settling.wentIdle()
      expect(settling.stage()).toBe('drawing')
      layout.loaded = true
      settling.wentIdle()
      expect(settling.stage()).toBe('ready')
    })
  })

  it("lays a card out at the size it's measured at as it's first drawn", () => {
    // B's venue 300 px from A's: cards 80 px wide sit over their venues, but 400 px wide they'd overlap.
    const narrow = sceneOnPage()
    narrow.scene.showGames([game('A'), game('B')])
    narrow.scene.frame(frame())
    expect([...narrow.cardsShown.values()].map(({ placed }) => placed?.moved)).toEqual([false, false])

    const wide = sceneOnPage()
    for (const gameId of ['A', 'B']) wide.page.sizes.set(gameId, { width: 400, height: 40 })
    wide.scene.showGames([game('A'), game('B')])
    wide.scene.frame(frame())
    expect([...wide.cardsShown.values()].map(({ placed }) => placed?.moved)).toContain(true)
  })

  describe('giving up settling', () => {
    const changesFromOutside: [string, (scene: ScoreCardScene) => void][] = [
      ['the camera moving', (scene) => scene.cameraMoved()],
      ['the camera stopping', (scene) => scene.cameraStopped()],
      ['a selection', (scene) => scene.select('A')],
      ['a restyle', (scene) => scene.setDisplay(scoreCardDisplay({ hotIndicator: false }))],
      ['new games', (scene) => scene.showGames([game('A'), game('B')])],
      ['a change of card count', (scene) => scene.setDisplay(scoreCardDisplay({ cardCount: 'more' }))],
      ['a change of card events', (scene) => scene.setDisplay(scoreCardDisplay({ cardEvents: ['A'] }))],
    ]

    it.each(changesFromOutside)('holds the layout as last drawn, frame after frame, until %s', (_change, change) => {
      const { scene, page } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      // Cards redrawn every frame never settle: the scene asks for frames up to the budget, then gives up.
      page.redraws = true
      expect(framesUntilSettled(scene)).toBe(maxSettlingFrames)
      const layoutsDrawn = page.layoutsDrawn

      for (let i = 0; i < 5; i++) {
        expect(scene.frame(frame())).toBe('held')
        expect(page.layoutsDrawn).toBe(layoutsDrawn)
      }

      change(scene)
      expect(scene.frame(frame())).toBe('askForFrame')
      expect(page.layoutsDrawn).toBe(layoutsDrawn + 1)
    })

    it('keeps holding the layout on a reveal with nothing to reveal and none revealed before', () => {
      const { scene, page } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      page.redraws = true
      expect(framesUntilSettled(scene)).toBe(maxSettlingFrames)
      const layoutsDrawn = page.layoutsDrawn

      // A and B are cards, so there's nothing to reveal.
      scene.reveal(['A', 'B'])
      expect(scene.frame(frame())).toBe('held')
      expect(page.layoutsDrawn).toBe(layoutsDrawn)
    })

    it('lays out a card new to the layout while holding it, and settles afresh', () => {
      const { scene, page, cardsShown } = sceneOnPage()
      scene.showGames([game('A'), game('B'), game('C')])
      page.redraws = true
      // C's venue off screen, the others on it.
      framesUntilSettled(scene, -2.5)
      expect(scene.frame(frame(-2.5))).toBe('held')
      expect(cardsShown.has('C')).toBe(false)
      const layoutsDrawn = page.layoutsDrawn

      // C's venue on screen in a frame with no change from outside to settle afresh.
      expect(scene.frame(frame())).toBe('askForFrame')
      expect(cardsShown.get('C')?.placed).toBeDefined()
      expect(page.layoutsDrawn).toBe(layoutsDrawn + 1)
    })
  })

  describe('the camera moving fast', () => {
    /** A frame of the camera panning to `pan`, a 60th of a second after the last. */
    const panned = (scene: ScoreCardScene, clock: { now: number }, pan: number) => {
      clock.now += 16
      scene.cameraMoved()
      return scene.frame(frame(pan))
    }

    it('holds each card where it was from its venue while the camera moves fast, and lays them out again as it slows', () => {
      const { scene, page, clock, cardsShown } = sceneOnPage()
      scene.showGames([game('A', [0, 0]), game('B', [0, 0])])
      framesUntilSettled(scene)
      const layoutsDrawn = page.layoutsDrawn
      const placed = new Map([...cardsShown].map(([gameId, { placed }]) => [gameId, placed]))

      // A tenth of a degree a frame: 10 px, faster than fastCameraSpeed.
      for (let pan = 0.1; pan < 1; pan += 0.1) expect(panned(scene, clock, pan)).toBe('held')
      expect(page.layoutsDrawn).toBe(layoutsDrawn)
      for (const [gameId, card] of cardsShown) expect(card.placed).toBe(placed.get(gameId))

      // A hundredth of a degree a frame: 1 px, slower.
      expect(panned(scene, clock, 1.01)).not.toBe('held')
      expect(page.layoutsDrawn).toBe(layoutsDrawn + 1)
    })

    it('lays the cards out on a change other than the camera moving, however fast it moves', () => {
      const { scene, page, clock } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      framesUntilSettled(scene)
      expect(panned(scene, clock, 0.1)).toBe('held')
      const layoutsDrawn = page.layoutsDrawn

      scene.select('A')
      expect(panned(scene, clock, 0.2)).not.toBe('held')
      expect(page.layoutsDrawn).toBe(layoutsDrawn + 1)
      expect(panned(scene, clock, 0.3)).toBe('held')

      scene.cameraStopped()
      expect(panned(scene, clock, 0.4)).not.toBe('held')
    })

    it('hides a card come into view while the camera moves fast until the cards are laid out again', () => {
      const { scene, clock, cardsShown } = sceneOnPage()
      // C's venue off screen until the camera pans a degree and more toward it.
      scene.showGames([game('A'), game('B'), game('C', [6, 0])])
      framesUntilSettled(scene)
      expect(cardsShown.has('C')).toBe(false)

      expect(panned(scene, clock, 1)).toBe('held')
      expect(panned(scene, clock, 2)).toBe('held')
      expect(cardsShown.get('C')?.placed).toMatchObject({ inCardCluster: true })

      scene.cameraStopped()
      scene.frame(frame(2))
      expect(cardsShown.get('C')?.placed).toMatchObject({ inCardCluster: false })
    })
  })

  describe('display settings', () => {
    it('applies display settings given at construction on the first frame', () => {
      const { scene } = sceneOnPage(() => false, scoreCardDisplay({ cardEvents: ['A'], pastEvents: true }))
      scene.showGames([game('A'), game('B')])
      framesUntilSettled(scene)
      expect(scene.shows('A').as).toBe('card')
      expect(scene.shows('B').as).toBe('smallPin')
      expect(scene.display.pastEvents).toBe(true)
    })

    it('settles a combined display change in one layout pass', () => {
      let syncs = 0
      const page = fakePage()
      let scene!: ScoreCardScene
      const askForFrame = vi.fn()
      const settling = globeSettling({
        onStage: () => {},
        onReady: () => {},
        syncCards: () => {
          syncs++
          scene.frame(frame())
          return true
        },
        askForFrame,
        layoutLoaded: () => true,
      })
      scene = scoreCardScene({ page: page.cardsOnPage, settling, display: defaultScoreCardDisplay, reducedMotion: () => false })
      scene.showGames([game('A'), game('B'), game('C')])
      settling.frameDrawn()
      settling.wentIdle()
      syncs = 0
      askForFrame.mockClear()
      const changed = vi.spyOn(settling, 'changed')
      const beforeLayouts = page.page.layoutsDrawn

      scene.setDisplay(
        scoreCardDisplay({
          cardCount: 'fewer',
          cardPositionPriority: 'fewer-adjustments',
          cardEvents: ['A'],
          hotIndicator: false,
          scoreCardDetail: 'detailed',
          pastEvents: true,
        }),
      )

      expect(changed).toHaveBeenCalledTimes(1)
      expect(changed).toHaveBeenCalledWith('cardCount', 'cardPositionPriority', 'cardEvents', 'restyle')
      expect(syncs).toBe(1)
      expect(page.page.layoutsDrawn).toBe(beforeLayouts + 1)
      expect(askForFrame).toHaveBeenCalled()
      expect(scene.shows('A').as).toBe('card')
      expect(scene.shows('B').as).toBe('smallPin')
      expect(scene.shows('C').as).toBe('smallPin')
    })

    it('does nothing when display settings have not changed', () => {
      const { scene, page } = sceneOnPage(() => {
        scene.frame(frame())
        return true
      }, scoreCardDisplay({ cardEvents: ['A'] }))
      scene.showGames([game('A'), game('B')])
      page.redraws = true
      framesUntilSettled(scene)
      expect(scene.frame(frame())).toBe('held')
      const layoutsDrawn = page.layoutsDrawn

      scene.setDisplay(scoreCardDisplay({ cardEvents: ['A'] }))

      expect(page.layoutsDrawn).toBe(layoutsDrawn)
      expect(scene.frame(frame())).toBe('held')
    })

    it('applies card placement priority on the next layout without syncing immediately', () => {
      let syncs = 0
      const page = fakePage()
      const askForFrame = vi.fn()
      const settling = globeSettling({
        onStage: () => {},
        onReady: () => {},
        syncCards: () => {
          syncs++
          return true
        },
        askForFrame,
        layoutLoaded: () => true,
      })
      const scene = scoreCardScene({ page: page.cardsOnPage, settling, display: defaultScoreCardDisplay, reducedMotion: () => false })
      scene.showGames([game('A', [0, 0]), game('B', [0, 0])])
      framesUntilSettled(scene)
      expect(scene.shows('B')).toMatchObject({ as: 'card', moved: true })
      syncs = 0
      askForFrame.mockClear()

      scene.setDisplay(scoreCardDisplay({ cardPositionPriority: 'fewer-adjustments' }))

      expect(syncs).toBe(0)
      expect(askForFrame).not.toHaveBeenCalled()
      // When A leaves and the camera moves, B keeps its displaced offset under fewer-adjustments.
      scene.showGames([game('B', [0, 0])])
      scene.cameraMoved()
      framesUntilSettled(scene, 0.1)
      expect(scene.shows('B')).toMatchObject({ as: 'card', moved: true })
    })
  })

  describe('cards coming in and going out', () => {
    it('brings in no card for the games first shown, the board as ScoreMap opened on it, but brings in those arriving later', () => {
      const { scene, cardsShown } = sceneOnPage()
      scene.showGames([game('A')])
      scene.frame(frame())
      expect(cardsShown.get('A')?.entrance).toBeNull()

      scene.showGames([game('A'), game('B')])
      scene.frame(frame())
      expect(cardsShown.get('B')?.entrance).toEqual({ as: 'comingIn' })
    })

    it('brings in no card for an arrival out of view on the frame after it arrives: it appears later as cards do', () => {
      const { scene, settling, cardsShown } = sceneOnPage()
      scene.showGames([game('A')])
      ready(scene, settling)
      scene.showGames([game('A'), game('B', [20, 0])])
      scene.frame(frame())
      expect(cardsShown.has('B')).toBe(false)

      scene.cameraMoved()
      scene.frame(frame(20))
      expect(cardsShown.get('B')?.entrance).toEqual({ as: 'appearing', since: 0 })
    })

    it('brings in no card for an arrival out of view in a later change of games either', () => {
      const { scene, settling, cardsShown } = sceneOnPage()
      scene.showGames([game('A')])
      ready(scene, settling)
      scene.showGames([game('A'), game('B')])
      scene.frame(frame())
      expect(cardsShown.get('B')?.entrance).toEqual({ as: 'comingIn' })

      scene.showGames([game('A'), game('B'), game('C', [-20, 0])])
      scene.frame(frame())
      expect(cardsShown.has('C')).toBe(false)
      scene.cameraMoved()
      scene.frame(frame(-20))
      expect(cardsShown.get('C')?.entrance).toEqual({ as: 'appearing', since: 0 })
    })

    it('brings in no card for an arrival behind the globe: it appears as its venue crosses the horizon', () => {
      const { scene, settling, cardsShown } = sceneOnPage()
      scene.showGames([game('A')])
      ready(scene, settling)
      scene.showGames([game('A'), game('B', [120, 0])])
      scene.select('B')
      scene.frame(frame())
      // Not even the selected game's, behind the globe.
      expect(cardsShown.has('B')).toBe(false)

      scene.cameraMoved()
      scene.frame(frame(120))
      expect(cardsShown.get('B')?.entrance).toEqual({ as: 'appearing', since: 0 })
    })

    it("places the selected game's card though its venue is off screen", () => {
      const { scene, cardsShown } = sceneOnPage()
      scene.showGames([game('A'), game('B', [20, 0])])
      scene.frame(frame())
      expect(cardsShown.has('B')).toBe(false)

      scene.select('B')
      scene.frame(frame())
      expect(cardsShown.has('B')).toBe(true)
    })

    it.each([true, false])('publishes all 12 departing trails once before the next map draw (immediate card sync: %s)', (syncNow) => {
      const { scene, settling, clock, cardsOnPage, trailsShown, goingOut } = sceneOnPage(() => {
        if (syncNow) scene.frame(frame())
        return syncNow
      })
      const events = Array.from('ABCDEFGHIJKL', (id, i) => game(id, [(i % 4) * 2 - 3, Math.floor(i / 4) * 1.5 - 1.5]))
      scene.showGames(events)
      ready(scene, settling)
      const trails = trailsShown()
      expect(trails.map(({ gameId }) => gameId)).toEqual(events.map(({ id }) => id))
      const publish = vi.spyOn(cardsOnPage, 'showTrails')

      clock.now = 1000
      scene.showGames([])
      expect(publish).toHaveBeenCalledTimes(1)
      expect(publish).toHaveBeenCalledWith(trails.map(trail => ({ ...trail, coming: { in: false, at: 1000 } })))
      expect([...goingOut.keys()].sort()).toEqual(events.map(({ id }) => id))

      clock.now += cardComingDuration
      scene.comingsOver()
      expect(goingOut.size).toBe(0)
      expect(trailsShown()).toEqual([])
    })

    it('replaces the fading trail of a returning event while other departures keep their fade times', () => {
      const { scene, clock, trailsShown, cardsShown, goingOut } = sceneOnPage()
      scene.showGames([game('A'), game('B'), game('C')])
      framesUntilSettled(scene)

      scene.showGames([game('A'), game('B')])
      clock.now = 50
      scene.showGames([game('A')])
      expect(cardsShown.has('B')).toBe(false)
      expect(goingOut.get('B')).toEqual({ since: 0, outOfView: false })
      expect(trailsShown().filter(({ gameId }) => gameId === 'B')).toEqual([expect.objectContaining({ coming: { in: false, at: 50 } })])
      scene.frame(frame())
      expect(trailsShown().filter(({ gameId }) => gameId === 'B')).toHaveLength(1)

      clock.now = 100
      scene.showGames([game('A'), game('B')])
      // Its old card goes at once; the fake page throws should the scene try to remove it again.
      expect(goingOut.has('B')).toBe(false)
      expect(goingOut.has('C')).toBe(true)
      expect(trailsShown().some(({ gameId }) => gameId === 'B')).toBe(false)
      scene.frame(frame())
      expect(cardsShown.get('B')?.entrance).toEqual({ as: 'comingIn' })
      // One trail for the game: the new card's, coming in.
      expect(trailsShown().filter(({ gameId }) => gameId === 'B')).toEqual([expect.objectContaining({ coming: { in: true, at: 100 } })])
      expect(trailsShown().filter(({ gameId }) => gameId === 'C')).toEqual([expect.objectContaining({ coming: { in: false, at: 0 } })])

      // Its old card done going out is long gone: the new card is left coming in.
      clock.now = cardComingDuration + 50
      scene.comingsOver()
      expect(goingOut.size).toBe(0)
      expect(cardsShown.get('B')).toMatchObject({ entrance: { as: 'comingIn' }, cameIn: false })
      expect(trailsShown().map(({ gameId }) => gameId)).toEqual(['A', 'B'])
    })

    it('fades a card out as its venue crosses the horizon, and one back in view meanwhile replaces it, fading in from as far as it got', () => {
      const { scene, settling, clock, trailsShown, cardsShown, goingOut } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      ready(scene, settling)

      clock.now = 1000
      scene.cameraMoved()
      scene.frame(frame(95))
      expect(cardsShown.has('B')).toBe(false)
      expect(goingOut.get('B')).toEqual({ since: 0, outOfView: true })

      clock.now = 1075
      scene.cameraMoved()
      scene.frame(frame())
      expect(goingOut.has('B')).toBe(false)
      // A quarter of the way out, it fades in from three quarters in.
      expect(cardsShown.get('B')?.entrance).toEqual({ as: 'appearing', since: 225 })
      expect(trailsShown().filter(({ gameId }) => gameId === 'B')).toHaveLength(1)
    })

    it('just takes off a card with no room, or not yet laid out, as its game goes', () => {
      const { scene, cardsShown, goingOut } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      scene.showGames([game('A')])
      scene.frame(frame())
      expect(cardsShown.has('B')).toBe(false)

      // C's venue out of view: it has no card to take off.
      scene.showGames([game('A'), game('C', [20, 0])])
      scene.frame(frame())
      scene.showGames([game('A')])
      expect(goingOut.size).toBe(0)
    })
  })

  describe('drawing, trails, and drawn clusters', () => {
    it('submits GeoJSON drawings through the drift submitter, sets trail dots on cards, and tracks small pins', () => {
      const { scene, page, cardsShown, trailsShown } = sceneOnPage(() => false, scoreCardDisplay({ cardEvents: ['A'] }))
      scene.showGames([game('A'), game('B')])
      scene.frame(frame(0, page.source))

      expect(page.drawings).toHaveLength(1)
      expect(cardsShown.get('A')?.placed?.trailDot).not.toBeNull()
      expect(cardsShown.get('B')?.placed?.trailDot).toBeNull()
      expect(trailsShown().map(({ gameId }) => gameId)).toEqual(['A'])
      expect(scene.smallPins).toEqual([{ gameId: 'B', lngLat: venues.B }])
      expect(scene.cardClusters).toEqual([])

      // An identical frame submits no duplicate GeoJSON to MapLibre.
      scene.frame(frame(0, page.source))
      expect(page.drawings).toHaveLength(1)
    })
  })
})

describe('cardRank and nearCenter', () => {
  const sides: GameSides = {
    kind: 'sides',
    home: { abbreviation: 'KC', fullName: 'Kansas City Chiefs', logoUrl: null, score: '21', rank: null, record: null, conference: null },
    away: { abbreviation: 'BUF', fullName: 'Buffalo Bills', logoUrl: null, score: '3', rank: null, record: null, conference: null },
  }
  const rankedGame = (changes: Partial<Game> = {}): Game => ({
    id: '401',
    league: 'NFL',
    sport: 'Football',
    startTime: '2026-10-04T17:00:00+00:00',
    status: 'Live',
    delayed: false,
    endTime: null,
    contest: sides,
    clock: '4:12',
    period: 3,
    hot: false,
    venue: { name: 'Arrowhead', city: 'Kansas City', region: 'Missouri', country: 'USA', latitude: 39, longitude: -94, timeZone: 'America/Chicago', photo: null, court: null },
    streamLinks: [],
    note: null,
    situation: null,
    keyEvents: [],
    topEvent: false,
    scoreline: null,
    espnUrl: null,
    tv: null,
    ...changes,
  })
  const ranked = (home: number | null, away: number | null): GameSides => ({ ...sides, home: { ...sides.home, rank: home }, away: { ...sides.away, rank: away } })
  const status = (status: GameStatus) => rankedGame({ status })
  const byRank = (games: Record<string, Game | [Game, boolean]>) =>
    Object.entries(games)
      .map(([name, given]) => [name, Array.isArray(given) ? cardRank(...given) : cardRank(given, false)] as const)
      .sort(([, a], [, b]) => a - b)
      .map(([name]) => name)

  it('orders near-center ahead of outer, then hot, Live, Upcoming, Final, with ranked teams forward within each tier', () => {
    expect(byRank({ final: status('Final'), upcoming: status('Upcoming'), live: rankedGame(), hot: rankedGame({ hot: true }) })).toEqual([
      'hot',
      'live',
      'upcoming',
      'final',
    ])
    expect(
      byRank({
        hot: rankedGame({ hot: true }),
        live: rankedGame(),
        centeredFinal: [status('Final'), true],
        centeredHot: [rankedGame({ hot: true }), true],
      }),
    ).toEqual(['centeredHot', 'centeredFinal', 'hot', 'live'])
    expect(
      byRank({
        unranked: rankedGame(),
        twentyFifth: rankedGame({ contest: ranked(25, null) }),
        first: rankedGame({ contest: ranked(1, null) }),
        both: rankedGame({ contest: ranked(1, 2) }),
      }),
    ).toEqual(['both', 'first', 'twentyFifth', 'unranked'])
  })

  it("counts a venue within a fifth of the screen's shorter side of its middle", () => {
    expect(nearCenter(640, 400, 1280, 800)).toBe(true)
    expect(nearCenter(640 + 160, 400, 1280, 800)).toBe(true)
    expect(nearCenter(640, 400 - 161, 1280, 800)).toBe(false)
    expect(nearCenter(195 + 78, 422, 390, 844)).toBe(true)
    expect(nearCenter(195 + 79, 422, 390, 844)).toBe(false)
  })
})
