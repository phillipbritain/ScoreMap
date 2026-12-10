import { describe, expect, it } from 'vitest'
import type { LoadingStage } from './globeMap'
import { globeSettling, maxSettlingFrames, type ChangeFromOutside, type GlobeSettling } from './globeSettling'

/**
 * A settling whose tests tell it of each card sync themselves (see cardsSynced), as the score card
 * scene does: it syncs no cards of its own, and the card layout has loaded unless `layout` says not.
 */
function settlingTold(): { settling: GlobeSettling; stages: LoadingStage[]; readies: () => number; layout: { loaded: boolean } } {
  const stages: LoadingStage[] = []
  let readies = 0
  const layout = { loaded: true }
  const settling = globeSettling({
    onStage: (stage) => stages.push(stage),
    onReady: () => readies++,
    syncCards: () => false,
    askForFrame: () => {},
    layoutLoaded: () => layout.loaded,
  })
  return { settling, stages, readies: () => readies, layout }
}

/**
 * A settling with score cards for it to sync, which report each sync to it as the scene does: whether
 * the sync changed them as `cards.changing` says, once they're on the map (`cards.onMap`). What it does
 * is told in order: each card sync, frame asked for and Ready.
 */
function settlingWithCards() {
  const done: string[] = []
  const cards = { onMap: true, changing: false, synced: () => {} }
  const layout = { loaded: true }
  const settling: GlobeSettling = globeSettling({
    onStage: () => {},
    onReady: () => done.push('ready'),
    syncCards: () => {
      if (!cards.onMap) return false
      done.push('sync')
      cards.synced()
      settling.cardsSynced({ changed: cards.changing })
      return true
    },
    askForFrame: () => done.push('askForFrame'),
    layoutLoaded: () => layout.loaded,
  })
  /** What it has done since last asked. */
  const told = () => done.splice(0)
  return { settling, cards, layout, told }
}

/** Settled: the cards synced on a frame and steady, the map idle with the card layout loaded. */
function settledWithCards() {
  const withCards = settlingWithCards()
  withCards.settling.frameDrawn()
  withCards.settling.wentIdle()
  withCards.told()
  expect(withCards.settling.settled()).toBe(true)
  return withCards
}

/** Card syncs that keep changing, until one doesn't ask for a frame. */
function syncsUntilNoFrame(settling: GlobeSettling): number {
  let syncs = 0
  while (settling.cardsSynced({ changed: true }) === 'askForFrame') syncs++
  return syncs
}

/** What the globe's settling did for a change from outside the score cards, seen from outside it. */
interface Scheduled {
  /** The cards, having given up, lay out again with the full count of frames to settle. */
  settlesAfresh: boolean
  /** The globe, settled, is no longer until the map goes idle again. */
  unsettles: boolean
  /** The cards sync at once. */
  syncsNow: boolean
  /** The cards sync on the map's next frame. */
  syncsOnNextFrame: boolean
  /** The map is asked for a frame. */
  asksForFrame: boolean
}

function scheduled(...changes: ChangeFromOutside[]): Scheduled {
  const { settling, told } = settledWithCards()
  settling.changed(...changes)
  const now = told()
  const unsettles = !settling.settled()
  settling.frameDrawn()
  const onNextFrame = told()

  // Given up: the cards changing on every frame drawn for them, until they ask for no more.
  const givenUp = settlingWithCards()
  givenUp.cards.changing = true
  do givenUp.settling.frameDrawn()
  while (givenUp.told().includes('askForFrame'))
  expect(givenUp.settling.holdsLayout({ everyCardLaidOut: true })).toBe(true)
  givenUp.cards.changing = false
  givenUp.settling.changed(...changes)
  const settlesAfresh = !givenUp.settling.holdsLayout({ everyCardLaidOut: true })

  return { settlesAfresh, unsettles, syncsNow: now.includes('sync'), syncsOnNextFrame: onNextFrame.includes('sync'), asksForFrame: now.includes('askForFrame') }
}

describe('globeSettling', () => {
  describe('the budget', () => {
    it(`asks for a frame after each of ${maxSettlingFrames} changing syncs, then gives up on the next`, () => {
      const { settling } = settlingTold()
      for (let sync = 1; sync <= maxSettlingFrames; sync++) {
        expect(settling.cardsSynced({ changed: true })).toBe('askForFrame')
      }
      expect(settling.cardsSynced({ changed: true })).toBe('giveUp')
    })

    it('asks for nothing after a sync that changed nothing, and starts the count afresh', () => {
      const { settling } = settlingTold()
      settling.cardsSynced({ changed: true })
      settling.cardsSynced({ changed: true })
      expect(settling.cardsSynced({ changed: false })).toBe('nothing')
      expect(syncsUntilNoFrame(settling)).toBe(maxSettlingFrames)
    })

    it('keeps asking for nothing once given up, the cards unsteady', () => {
      const { settling } = settlingTold()
      syncsUntilNoFrame(settling)
      expect(settling.cardsSteady()).toBe(false)
    })
  })

  describe('holding the layout', () => {
    it('holds nothing until the cards have given up', () => {
      const { settling } = settlingTold()
      expect(settling.holdsLayout({ everyCardLaidOut: true })).toBe(false)
    })

    it('holds the layout once given up, with every card already laid out', () => {
      const { settling } = settlingTold()
      syncsUntilNoFrame(settling)
      expect(settling.holdsLayout({ everyCardLaidOut: true })).toBe(true)
      expect(settling.holdsLayout({ everyCardLaidOut: true })).toBe(true)
    })

    it('settles afresh, with the full count, for a card not yet laid out', () => {
      const { settling } = settlingTold()
      syncsUntilNoFrame(settling)
      expect(settling.holdsLayout({ everyCardLaidOut: false })).toBe(false)
      expect(settling.holdsLayout({ everyCardLaidOut: true })).toBe(false)
      expect(syncsUntilNoFrame(settling)).toBe(maxSettlingFrames)
    })

    it('settles afresh, with the full count, after a change from outside', () => {
      const { settling } = settlingTold()
      settling.cardsSynced({ changed: true })
      settling.changed('games')
      expect(syncsUntilNoFrame(settling)).toBe(maxSettlingFrames)
      settling.changed('cameraMoved')
      expect(settling.holdsLayout({ everyCardLaidOut: true })).toBe(false)
      expect(syncsUntilNoFrame(settling)).toBe(maxSettlingFrames)
    })
  })

  describe('settled', () => {
    /** Settled: the cards steady, the map idle with the card layout loaded. */
    function settledNow() {
      const told = settlingTold()
      told.settling.cardsSynced({ changed: false })
      told.settling.wentIdle()
      return told
    }

    it('is settled once the cards are steady and the map idle with the card layout loaded', () => {
      expect(settledNow().settling.settled()).toBe(true)
    })

    it('is not settled before the cards have synced', () => {
      const { settling } = settlingTold()
      settling.wentIdle()
      expect(settling.cardsSteady()).toBe(false)
      expect(settling.settled()).toBe(false)
    })

    it('is not settled while the card layout is loading', () => {
      const { settling, layout } = settledNow()
      layout.loaded = false
      expect(settling.settled()).toBe(false)
    })

    it('is not settled after a frame drawn, until the map goes idle again', () => {
      const { settling } = settledNow()
      settling.frameDrawn()
      expect(settling.settled()).toBe(false)
      settling.wentIdle()
      expect(settling.settled()).toBe(true)
    })

    it('is not settled after a change that unsettles it, until the map goes idle again', () => {
      const { settling } = settledNow()
      settling.changed('cityLabels')
      expect(settling.settled()).toBe(false)
      settling.wentIdle()
      expect(settling.settled()).toBe(true)
    })

    it('is not settled after a card sync that changed something, though the map is idle', () => {
      const { settling } = settledNow()
      settling.cardsSynced({ changed: true })
      expect(settling.settled()).toBe(false)
    })

    it('is not settled having given up, though the map goes idle', () => {
      const { settling } = settlingTold()
      syncsUntilNoFrame(settling)
      settling.wentIdle()
      expect(settling.settled()).toBe(false)
    })
  })

  describe('the stage', () => {
    it('waits for games, then draws them, then is ready once settled', () => {
      const { settling, stages, readies } = settlingTold()
      expect(settling.stage()).toBe('waitingForGames')
      settling.gamesArrived()
      expect(settling.stage()).toBe('drawing')
      settling.cardsSynced({ changed: false })
      settling.wentIdle()
      expect(settling.stage()).toBe('ready')
      expect(stages).toEqual(['drawing', 'ready'])
      expect(readies()).toBe(1)
    })

    it('is not ready on going idle with no games, however still', () => {
      const { settling, stages } = settlingTold()
      settling.cardsSynced({ changed: false })
      settling.wentIdle()
      expect(settling.stage()).toBe('waitingForGames')
      expect(stages).toEqual([])
    })

    it('is ready only on going idle, not on games arriving while still', () => {
      const { settling } = settlingTold()
      settling.cardsSynced({ changed: false })
      settling.wentIdle()
      settling.gamesArrived()
      expect(settling.stage()).toBe('drawing')
      settling.wentIdle()
      expect(settling.stage()).toBe('ready')
    })

    it('is not ready on going idle with the card layout loading, or the cards unsteady', () => {
      const { settling, layout } = settlingTold()
      settling.gamesArrived()
      settling.wentIdle()
      expect(settling.stage()).toBe('drawing')
      settling.cardsSynced({ changed: false })
      layout.loaded = false
      settling.wentIdle()
      expect(settling.stage()).toBe('drawing')
    })

    it('is ready despite the cards giving up, the map idle', () => {
      const { settling, readies } = settlingTold()
      settling.gamesArrived()
      syncsUntilNoFrame(settling)
      settling.wentIdle()
      expect(settling.stage()).toBe('ready')
      expect(settling.settled()).toBe(false)
      expect(readies()).toBe(1)
    })

    it('stays ready for good, told once, through changes, frames and more games', () => {
      const { settling, stages, readies } = settlingTold()
      settling.gamesArrived()
      settling.cardsSynced({ changed: false })
      settling.wentIdle()
      settling.changed('games')
      settling.frameDrawn()
      settling.cardsSynced({ changed: true })
      settling.gamesArrived()
      settling.cardsSynced({ changed: false })
      settling.wentIdle()
      expect(settling.stage()).toBe('ready')
      expect(stages).toEqual(['drawing', 'ready'])
      expect(readies()).toBe(1)
    })

    it('tells games arriving once, however many arrive', () => {
      const { settling, stages } = settlingTold()
      settling.gamesArrived()
      settling.gamesArrived()
      expect(stages).toEqual(['drawing'])
    })
  })

  describe('changes from outside the score cards', () => {
    /** What each change from outside the score cards schedules, as the globe's settling is told it. */
    const changes: Record<ChangeFromOutside, Scheduled> = {
      // The viewer's changes, and new games: shown at once, and settled afresh frame by frame.
      games: { settlesAfresh: true, unsettles: true, syncsNow: true, syncsOnNextFrame: true, asksForFrame: true },
      selection: { settlesAfresh: true, unsettles: true, syncsNow: true, syncsOnNextFrame: true, asksForFrame: true },
      cardCount: { settlesAfresh: true, unsettles: true, syncsNow: true, syncsOnNextFrame: true, asksForFrame: true },
      cardEvents: { settlesAfresh: true, unsettles: true, syncsNow: true, syncsOnNextFrame: true, asksForFrame: true },
      restyle: { settlesAfresh: true, unsettles: true, syncsNow: true, syncsOnNextFrame: true, asksForFrame: true },
      pinnedEvents: { settlesAfresh: true, unsettles: false, syncsNow: true, syncsOnNextFrame: true, asksForFrame: false },
      reveal: { settlesAfresh: true, unsettles: false, syncsNow: true, syncsOnNextFrame: true, asksForFrame: false },
      // Applies the next time the cards are laid out.
      cardPositionPriority: { settlesAfresh: false, unsettles: false, syncsNow: false, syncsOnNextFrame: true, asksForFrame: false },
      // The camera moving comes with frames of its own; stopping asks for one more, for a still camera.
      cameraMoved: { settlesAfresh: true, unsettles: false, syncsNow: false, syncsOnNextFrame: true, asksForFrame: false },
      cameraStopped: { settlesAfresh: true, unsettles: false, syncsNow: false, syncsOnNextFrame: true, asksForFrame: true },
      resized: { settlesAfresh: false, unsettles: false, syncsNow: false, syncsOnNextFrame: true, asksForFrame: false },
      // Changes to the map alone wait for its next frame, which they ask for.
      cityList: { settlesAfresh: true, unsettles: true, syncsNow: false, syncsOnNextFrame: true, asksForFrame: true },
      cityLabels: { settlesAfresh: false, unsettles: true, syncsNow: false, syncsOnNextFrame: true, asksForFrame: true },
    }

    it.each(Object.entries(changes) as [ChangeFromOutside, Scheduled][])('schedules %s as it should', (change, expected) => {
      expect(scheduled(change)).toEqual(expected)
    })

    it('combines several changes into one sync and one frame request', () => {
      const { settling, told } = settledWithCards()
      settling.changed('cardCount', 'cardEvents', 'restyle', 'cardPositionPriority')
      expect(told()).toEqual(['sync', 'askForFrame'])
      expect(settling.settled()).toBe(false)
      settling.frameDrawn()
      expect(told()).toEqual(['sync'])
    })

    it('takes the union of scheduling needs across combined changes', () => {
      expect(scheduled('cardPositionPriority', 'cityLabels')).toEqual({
        settlesAfresh: false,
        unsettles: true,
        syncsNow: false,
        syncsOnNextFrame: true,
        asksForFrame: true,
      })
      expect(scheduled('pinnedEvents', 'cityLabels')).toEqual({
        settlesAfresh: true,
        unsettles: true,
        syncsNow: true,
        syncsOnNextFrame: true,
        asksForFrame: true,
      })
    })

    it('does nothing when told of no changes', () => {
      const { settling, told } = settledWithCards()
      settling.changed()
      expect(told()).toEqual([])
      expect(settling.settled()).toBe(true)
      settling.frameDrawn()
      expect(told()).toEqual([])
    })
  })

  describe('syncing the cards', () => {
    it('leaves the cards as they are on a frame drawn only for an animation', () => {
      const { settling, told } = settledWithCards()
      settling.frameDrawn()
      settling.frameDrawn()
      expect(told()).toEqual([])
    })

    it('syncs them on the first frame, and on each frame after while they keep changing, up to the budget', () => {
      const { settling, cards, told } = settlingWithCards()
      cards.changing = true
      let syncs = 0
      for (let frame = 0; frame < 2 * maxSettlingFrames; frame++) {
        settling.frameDrawn()
        syncs += told().filter((done) => done === 'sync').length
      }
      // The last sync gives up, asking for no frame: none syncs after it.
      expect(syncs).toBe(maxSettlingFrames + 1)
    })

    it('syncs them now and again on the next frame for a change shown at once, though the sync now changed nothing', () => {
      const { settling, told } = settledWithCards()
      settling.changed('selection')
      expect(told()).toEqual(['sync', 'askForFrame'])
      settling.frameDrawn()
      expect(told()).toEqual(['sync'])
      settling.frameDrawn()
      expect(told()).toEqual([])
    })

    it('syncs nothing until the cards can be synced, then syncs them on the first frame after', () => {
      const { settling, cards, told } = settlingWithCards()
      cards.onMap = false
      settling.changed('games')
      settling.frameDrawn()
      settling.wentIdle()
      expect(told()).toEqual(['askForFrame'])
      cards.onMap = true
      settling.frameDrawn()
      expect(told()).toEqual(['sync'])
    })

    it('syncs them on going idle before Ready is checked', () => {
      const { settling, told } = settlingWithCards()
      settling.gamesArrived()
      settling.wentIdle()
      expect(told()).toEqual(['sync', 'ready'])
    })

    it("asks whether the card layout has loaded after the idle's sync, which may give it a new layout", () => {
      const { settling, cards, layout, told } = settlingWithCards()
      settling.gamesArrived()
      cards.synced = () => (layout.loaded = false)
      settling.wentIdle()
      expect(told()).toEqual(['sync'])
      expect(settling.stage()).toBe('drawing')
    })
  })
})
