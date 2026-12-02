import { describe, expect, it, vi } from 'vitest'
import type { PlacedGame } from '../games/placedGames'
import { cardComingDuration } from './cardComings'
import { globeSettling, maxSettlingFrames, type GlobeSettling } from './globeSettling'
import { scoreCardScene, type CardsOnPage, type SceneFrame, type ScoreCardScene } from './scoreCardScene'
import type { TrailOnGlobe } from './trailLayer'

const screen = { width: 1000, height: 600 }
// Far enough apart that their cards sit over their venues.
const venues: Record<string, [number, number]> = { A: [-3, 0], B: [0, 0], C: [3, 0] }

function game(id: string, [longitude, latitude]: [number, number] = venues[id]): PlacedGame {
  // All a game's card needs of it here: where its venue is, and what it ranks by.
  const side = { rank: null }
  return { id, status: 'Live', hot: false, venue: { longitude, latitude }, contest: { kind: 'sides', home: side, away: side } } as unknown as PlacedGame
}

/** The page the scene tells, recording what it's told, and each card's trail as the map would draw it. */
function fakePage() {
  const told: string[] = []
  let trailsShown: TrailOnGlobe[] = []
  /** Whether each card drawn is redrawn, as a card whose clock changes every frame would be. */
  const page = { redraws: false }
  const cardsOnPage: CardsOnPage = {
    place: (gameId) => told.push(`place ${gameId}`),
    comeIn: (gameId) => told.push(`comeIn ${gameId}`),
    appear: (gameId, since) => told.push(`appear ${gameId} ${since}`),
    cameIn: (gameId) => told.push(`cameIn ${gameId}`),
    moveTo: (gameId, lngLat) => told.push(`moveTo ${gameId} ${lngLat.join(',')}`),
    draw: () => page.redraws,
    size: () => ({ width: 80, height: 40 }),
    placeAt: (gameId) => told.push(`placeAt ${gameId}`),
    drawLayout: (cards) => {
      told.push('drawLayout')
      return cards.map(({ gameId, lngLat }) => ({ gameId, color: 'red', venue: lngLat, start: { dx: 0, dy: -10 }, end: lngLat, dot: true }))
    },
    showTrails: (trails) => (trailsShown = trails),
    goOut: (gameId, since, trail, outOfView) => told.push(`goOut ${gameId} ${since} ${trail ? 'withTrail' : 'noTrail'}${outOfView ? ' outOfView' : ''}`),
    dispose: (gameId) => told.push(`dispose ${gameId}`),
    removeGoingOut: (gameId) => told.push(`removeGoingOut ${gameId}`),
  }
  return {
    cardsOnPage,
    page,
    /** What the page was told since it was last asked, in order. */
    told: () => told.splice(0),
    trailsShown: () => trailsShown,
  }
}

function sceneOnPage(syncCards = () => false) {
  const page = fakePage()
  /** Whether the map's card layout source has loaded the layout, as the settling asks on going idle. */
  const layout = { loaded: true }
  // By default the tests draw the scene's frames themselves (see framesUntilSettled).
  const settling = globeSettling({ onStage: () => {}, onReady: () => {}, syncCards, askForFrame: () => {}, layoutLoaded: () => layout.loaded })
  const clock = { now: 0 }
  const scene = scoreCardScene({ page: page.cardsOnPage, settling, cardCount: 'default', reducedMotion: () => false, now: () => clock.now })
  return { scene, settling, layout, clock, ...page }
}

/**
 * A frame of the map on a flat globe, the camera over `pan` degrees of longitude: a degree is 100
 * pixels, the point under the camera in the middle of the screen, and past 90° from it behind the globe.
 */
function frame(pan = 0): SceneFrame {
  const venueOf = ([longitude, latitude]: [number, number]) => ({ x: screen.width / 2 + (longitude - pan) * 100, y: screen.height / 2 - latitude * 100 })
  return {
    behindGlobe: ([longitude]) => Math.abs(longitude - pan) > 90,
    onScreen: (lngLat) => {
      const { x, y } = venueOf(lngLat)
      return x >= 0 && y >= 0 && x <= screen.width && y <= screen.height
    },
    venue: venueOf,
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

  describe('giving up settling', () => {
    const changesFromOutside: [string, (scene: ScoreCardScene) => void][] = [
      ['the camera moving', (scene) => scene.cameraMoved()],
      ['the camera stopping', (scene) => scene.cameraStopped()],
      ['a selection', (scene) => scene.select('A')],
      ['a restyle', (scene) => scene.restyled()],
      ['new games', (scene) => scene.showGames([game('A'), game('B')])],
      ['a change of card count', (scene) => scene.setCardCount('more')],
    ]

    it.each(changesFromOutside)('holds the layout as last drawn, frame after frame, until %s', (_change, change) => {
      const { scene, page, told } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      // Cards redrawn every frame never settle: the scene asks for frames up to the budget, then gives up.
      page.redraws = true
      expect(framesUntilSettled(scene)).toBe(maxSettlingFrames)
      told()

      for (let i = 0; i < 5; i++) {
        expect(scene.frame(frame())).toBe('held')
        expect(told().filter((said) => said.startsWith('placeAt') || said === 'drawLayout')).toEqual([])
      }

      change(scene)
      expect(scene.frame(frame())).toBe('askForFrame')
      expect(told()).toContain('drawLayout')
    })

    it('keeps holding the layout on a reveal with nothing to reveal and none revealed before', () => {
      const { scene, page, told } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      page.redraws = true
      expect(framesUntilSettled(scene)).toBe(maxSettlingFrames)
      told()

      // A and B are cards, so there's nothing to reveal.
      scene.reveal(['A', 'B'])
      expect(scene.frame(frame())).toBe('held')
      expect(told().filter((said) => said.startsWith('placeAt') || said === 'drawLayout')).toEqual([])
    })

    it('lays out a card new to the layout while holding it, and settles afresh', () => {
      const { scene, page, told } = sceneOnPage()
      scene.showGames([game('A'), game('B'), game('C')])
      page.redraws = true
      // C's venue off screen, the others on it.
      framesUntilSettled(scene, -2.5)
      expect(scene.frame(frame(-2.5))).toBe('held')
      told()

      // C's venue on screen in a frame with no change from outside to settle afresh.
      expect(scene.frame(frame())).toBe('askForFrame')
      expect(told()).toEqual(expect.arrayContaining(['place C', 'placeAt C', 'drawLayout']))
    })
  })

  describe('cards coming in and going out', () => {
    it('brings in no card for the games first shown, the board as ScoreMap opened on it, but brings in those arriving later', () => {
      const { scene, told } = sceneOnPage()
      scene.showGames([game('A')])
      scene.frame(frame())
      expect(told()).not.toContain('comeIn A')

      scene.showGames([game('A'), game('B')])
      scene.frame(frame())
      expect(told()).toContain('comeIn B')
    })

    it('brings in no card for an arrival out of view on the frame after it arrives: it appears later as cards do', () => {
      const { scene, settling, told } = sceneOnPage()
      scene.showGames([game('A')])
      ready(scene, settling)
      scene.showGames([game('A'), game('B', [20, 0])])
      scene.frame(frame())
      expect(told()).not.toContain('place B')

      scene.cameraMoved()
      scene.frame(frame(20))
      const said = told()
      expect(said).toContain('appear B 0')
      expect(said).not.toContain('comeIn B')
    })

    it('brings in no card for an arrival out of view in a later change of games either', () => {
      const { scene, settling, told } = sceneOnPage()
      scene.showGames([game('A')])
      ready(scene, settling)
      scene.showGames([game('A'), game('B')])
      scene.frame(frame())
      expect(told()).toContain('comeIn B')

      scene.showGames([game('A'), game('B'), game('C', [-20, 0])])
      scene.frame(frame())
      expect(told()).not.toContain('place C')
      scene.cameraMoved()
      scene.frame(frame(-20))
      const said = told()
      expect(said).toContain('appear C 0')
      expect(said).not.toContain('comeIn C')
    })

    it('brings in no card for an arrival behind the globe: it appears as its venue crosses the horizon', () => {
      const { scene, settling, told } = sceneOnPage()
      scene.showGames([game('A')])
      ready(scene, settling)
      scene.showGames([game('A'), game('B', [120, 0])])
      scene.select('B')
      scene.frame(frame())
      // Not even the selected game's, behind the globe.
      expect(told()).not.toContain('place B')

      scene.cameraMoved()
      scene.frame(frame(120))
      const said = told()
      expect(said).toContain('appear B 0')
      expect(said).not.toContain('comeIn B')
    })

    it("places the selected game's card though its venue is off screen", () => {
      const { scene, told } = sceneOnPage()
      scene.showGames([game('A'), game('B', [20, 0])])
      scene.frame(frame())
      expect(told()).not.toContain('place B')

      scene.select('B')
      scene.frame(frame())
      expect(told()).toContain('place B')
    })

    it.each([true, false])('publishes all 12 departing trails once before the next map draw (immediate card sync: %s)', (syncNow) => {
      const { scene, settling, clock, cardsOnPage, trailsShown, told } = sceneOnPage(() => {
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

      told()
      clock.now += cardComingDuration
      scene.comingsOver()
      expect(told().sort()).toEqual(events.map(({ id }) => `removeGoingOut ${id}`))
      expect(trailsShown()).toEqual([])
    })

    it('replaces the fading trail of a returning event while other departures keep their fade times', () => {
      const { scene, clock, told, trailsShown } = sceneOnPage()
      scene.showGames([game('A'), game('B'), game('C')])
      framesUntilSettled(scene)
      told()

      scene.showGames([game('A'), game('B')])
      clock.now = 50
      told()
      scene.showGames([game('A')])
      expect(told()).toEqual(['goOut B 0 withTrail'])
      expect(trailsShown().filter(({ gameId }) => gameId === 'B')).toEqual([expect.objectContaining({ coming: { in: false, at: 50 } })])
      scene.frame(frame())
      expect(trailsShown().filter(({ gameId }) => gameId === 'B')).toHaveLength(1)
      told()

      clock.now = 100
      scene.showGames([game('A'), game('B')])
      expect(told()).toEqual(['removeGoingOut B'])
      expect(trailsShown().some(({ gameId }) => gameId === 'B')).toBe(false)
      scene.frame(frame())
      const said = told()
      expect(said.indexOf('place B')).toBeGreaterThanOrEqual(0)
      expect(said).toContain('comeIn B')
      expect(said).not.toContain('removeGoingOut B')
      // One trail for the game: the new card's, coming in.
      expect(trailsShown().filter(({ gameId }) => gameId === 'B')).toEqual([expect.objectContaining({ coming: { in: true, at: 100 } })])
      expect(trailsShown().filter(({ gameId }) => gameId === 'C')).toEqual([expect.objectContaining({ coming: { in: false, at: 0 } })])

      // Its old card done going out is long gone: the new card is left as it came in.
      clock.now = cardComingDuration + 50
      scene.comingsOver()
      expect(told()).toEqual(['removeGoingOut C'])
      expect(trailsShown().map(({ gameId }) => gameId)).toEqual(['A', 'B'])
    })

    it('fades a card out as its venue crosses the horizon, and one back in view meanwhile replaces it, fading in from as far as it got', () => {
      const { scene, settling, clock, told, trailsShown } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      ready(scene, settling)
      told()

      clock.now = 1000
      scene.cameraMoved()
      scene.frame(frame(95))
      expect(told()).toContain('goOut B 0 noTrail outOfView')

      clock.now = 1075
      scene.cameraMoved()
      scene.frame(frame())
      const said = told()
      expect(said.indexOf('removeGoingOut B')).toBeLessThan(said.indexOf('place B'))
      // A quarter of the way out, it fades in from three quarters in.
      expect(said).toContain('appear B 225')
      expect(trailsShown().filter(({ gameId }) => gameId === 'B')).toHaveLength(1)
    })

    it('just takes off a card with no room, or not yet laid out, as its game goes', () => {
      const { scene, told } = sceneOnPage()
      scene.showGames([game('A'), game('B')])
      scene.showGames([game('A')])
      scene.frame(frame())
      expect(told()).not.toContain('place B')

      // C's venue out of view: it has no card to take off.
      scene.showGames([game('A'), game('C', [20, 0])])
      scene.frame(frame())
      scene.showGames([game('A')])
      expect(told().some((said) => said.startsWith('goOut'))).toBe(false)
    })
  })
})
