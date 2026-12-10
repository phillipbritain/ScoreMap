import { describe, expect, it } from 'vitest'
import { noneCelebrated } from '../celebration/celebrated'
import type { Game, GameStatus } from '../games/game'
import { noneJustHappened, recordJustHappened } from '../games/justHappened'
import { firstVisitSettings } from '../settings/viewerSettings'
import { globeScreen, noListFilters, type GlobeScreen, type ScreenSources } from './globeScreen'

// 10:00 AM Eastern on Sunday 15 November 2026.
const now = Date.parse('2026-11-15T15:00:00Z')
const eastern = 'America/New_York'
const minutes = 60_000

interface Made {
  league?: string
  sport?: string
  /** Minutes from now to its start. */
  startsIn?: number
  home?: string
  topEvent?: boolean
  conferences?: [string | null, string | null]
}

function game(id: string, status: GameStatus = 'Live', { league = 'NFL', sport = 'Football', startsIn = -60, home = 'Home', topEvent = false, conferences = [null, null] }: Made = {}): Game {
  return {
    id,
    league,
    sport,
    startTime: new Date(now + startsIn * minutes).toISOString(),
    status,
    delayed: false,
    endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: 'HOM', fullName: home, logoUrl: null, score: null, rank: null, record: null, conference: conferences[0] },
      away: { abbreviation: 'AWY', fullName: 'Away', logoUrl: null, score: null, rank: null, record: null, conference: conferences[1] },
    },
    clock: null,
    period: null,
    hot: false,
    venue: { name: null, city: null, region: null, country: null, latitude: 0, longitude: 0, timeZone: null, photo: null, court: null },
    streamLinks: [],
    note: null,
    situation: null,
    keyEvents: [],
    topEvent,
    scoreline: null,
    espnUrl: null,
    tv: null,
  }
}

const live = { showing: false, games: null, failed: false, day: null, today: '2026-11-15' }
const noTour = { step: null, games: null, justHappened: null }

function sources(change: Partial<ScreenSources> = {}): ScreenSources {
  return {
    board: [],
    changes: noneJustHappened,
    past: live,
    tour: noTour,
    celebrated: noneCelebrated,
    forced: null,
    settings: firstVisitSettings,
    pinned: [],
    filters: noListFilters,
    waitingForGames: false,
    revealed: true,
    ...change,
  }
}

const screenOf = (change: Partial<ScreenSources> = {}, at = now, timeZone = eastern) => globeScreen(sources(change), at, timeZone)
const ids = (games: readonly Game[] | null) => games?.map((shown) => shown.id) ?? null
/** The ids of the events on the globe for a running game board of these. */
const onGlobe = (board: Game[], settings = firstVisitSettings) => ids(screenOf({ board, settings }).events)
/** Each section of the events list as its name and its events' ids. */
const sections = (screen: GlobeScreen) => screen.sections.map(({ name, games }) => [name, ids(games)])
const lives = (count: number) => Array.from({ length: count }, (_, i) => game(`live-${i}`))

describe('globeScreen', () => {
  describe('the events on the globe', () => {
    it("takes a Final event off the globe once its celebration ends, and fills in for it in the same result", () => {
      const board = [...lives(11), game('final', 'Final'), game('kickoff', 'Upcoming', { startsIn: 180 })]
      expect(ids(screenOf({ board }).events)).toEqual([...ids(lives(11))!, 'final'])

      const celebrated = screenOf({ board, celebrated: new Set(['final']) })

      expect(ids(celebrated.events)).toEqual([...ids(lives(11))!, 'kickoff'])
    })

    it('has none yet, and no message, before the first snapshot', () => {
      const screen = screenOf({ board: null })
      expect(screen.events).toBeNull()
      expect(screen.message).toBeNull()
    })

    it('shows every event on a first visit, Upcoming, Live and Final', () => {
      const board = [game('nfl'), game('upcoming', 'Upcoming', { startsIn: 10 }), game('nba', 'Live', { league: 'NBA' }), game('final', 'Final')]
      expect(onGlobe(board)).toEqual(ids(board))
    })

    it('hides the events of a league switched off', () => {
      expect(onGlobe([game('nfl'), game('nba', 'Live', { league: 'NBA' })], { ...firstVisitSettings, hiddenLeagues: ['NBA'] })).toEqual(['nfl'])
    })

    it('shows only top events, in every league, when Top Events is on', () => {
      const board = [game('nfl'), game('top-nfl', 'Live', { topEvent: true }), game('top-nba', 'Live', { league: 'NBA', topEvent: true })]
      const settings = { ...firstVisitSettings, topEventsOnly: true, hiddenLeagues: ['NBA'] }
      expect(onGlobe(board, settings)).toEqual(['top-nfl', 'top-nba'])
    })

    describe('with conferences chosen in a league', () => {
      const college = (id: string, conferences: [string | null, string | null], made: Made = {}) =>
        game(id, 'Live', { league: 'NCAA Football', conferences, ...made })
      const sec = college('sec', ['SEC', 'SEC'])
      const acc = college('acc', ['ACC', 'ACC'])
      const secVsOutsider = college('sec-fcs', [null, 'SEC'])
      const bigTen = college('b1g', ['Big Ten', 'Big Ten'])
      const basketball = game('mbb', 'Live', { league: "NCAA Men's Basketball", sport: 'Basketball', conferences: ['Big East', 'Big East'] })

      it("shows only the league's events with a team in a chosen conference, either side", () => {
        const settings = { ...firstVisitSettings, chosenConferences: { 'NCAA Football': ['SEC', 'ACC'] } }
        expect(onGlobe([sec, acc, secVsOutsider, bigTen], settings)).toEqual(['sec', 'acc', 'sec-fcs'])
      })

      it("leaves other leagues' events alone", () => {
        const settings = { ...firstVisitSettings, chosenConferences: { 'NCAA Football': ['SEC'] } }
        expect(onGlobe([bigTen, basketball, game('nfl')], settings)).toEqual(['mbb', 'nfl'])
      })

      it('shows every event in a league with no conferences chosen', () => {
        expect(onGlobe([sec, bigTen], { ...firstVisitSettings, chosenConferences: { 'NCAA Football': [] } })).toEqual(['sec', 'b1g'])
      })

      it('hides the league altogether when it is switched off', () => {
        const settings = { ...firstVisitSettings, hiddenLeagues: ['NCAA Football'], chosenConferences: { 'NCAA Football': ['SEC'] } }
        expect(onGlobe([sec, game('nfl')], settings)).toEqual(['nfl'])
      })

      it('ignores them on Top Events', () => {
        const topBigTen = college('top-b1g', ['Big Ten', 'Big Ten'], { topEvent: true })
        const settings = { ...firstVisitSettings, topEventsOnly: true, chosenConferences: { 'NCAA Football': ['SEC'] } }
        expect(onGlobe([sec, topBigTen], settings)).toEqual(['top-b1g'])
      })
    })

    describe('fill-in events', () => {
      it('fill a globe with few events on with an Upcoming event starting in 3 hours', () => {
        expect(onGlobe([game('live'), game('kickoff', 'Upcoming', { startsIn: 180 })])).toEqual(['live', 'kickoff'])
      })

      it('top up to 12 events with the soonest-starting Upcoming events', () => {
        const later = game('4:25', 'Upcoming', { startsIn: 325 })
        const soon = [game('1:00-a', 'Upcoming', { startsIn: 180 }), game('1:00-b', 'Upcoming', { startsIn: 180 }), game('2:00', 'Upcoming', { startsIn: 240 })]
        expect(onGlobe([...lives(9), later, ...soon])).toEqual([...ids(lives(9))!, '1:00-a', '1:00-b', '2:00'])
      })

      it('are none once 12 events are on', () => {
        expect(onGlobe([...lives(12), game('kickoff', 'Upcoming', { startsIn: 180 })])).toEqual(ids(lives(12)))
      })

      it('leave an Upcoming event starting within 30 minutes, and a Final event, on the globe as events on now', () => {
        const board = [...lives(12), game('soon', 'Upcoming', { startsIn: 30 }), game('late', 'Upcoming', { startsIn: -5 }), game('finished', 'Final', { startsIn: -200 })]
        expect(onGlobe(board)).toEqual(ids(board))
      })

      it("count the events on now that the viewer's leagues show, not those they hide", () => {
        const hidden = Array.from({ length: 12 }, (_, i) => game(`nba-${i}`, 'Live', { league: 'NBA' }))
        expect(onGlobe([...hidden, game('kickoff', 'Upcoming', { startsIn: 180 })], { ...firstVisitSettings, hiddenLeagues: ['NBA'] })).toEqual(['kickoff'])
      })

      it('start within 6 hours', () => {
        expect(onGlobe([game('evening', 'Upcoming', { startsIn: 6 * 60 + 1 }), game('afternoon', 'Upcoming', { startsIn: 6 * 60 })])).toEqual(['afternoon'])
      })

      it("start on the viewer's own day, though within 6 hours", () => {
        // 9:00 PM Eastern: an event at 11:30 PM is today, one at 12:30 AM tomorrow.
        const evening = Date.parse('2026-11-16T02:00:00Z')
        const at = (id: string, inMinutes: number) => ({ ...game(id, 'Upcoming'), startTime: new Date(evening + inMinutes * minutes).toISOString() })
        const board = [at('tonight', 150), at('tomorrow', 210)]
        expect(ids(screenOf({ board }, evening).events)).toEqual(['tonight'])
        // In London it's already 2:00 AM on the 16th, so both are that day.
        expect(ids(screenOf({ board }, evening, 'Europe/London').events)).toEqual(['tonight', 'tomorrow'])
      })
    })

    it('are only Live events with "Show upcoming and recently finished events" off', () => {
      const board = [game('live'), game('soon', 'Upcoming', { startsIn: 10 }), game('kickoff', 'Upcoming', { startsIn: 180 }), game('finished', 'Final', { startsIn: -200 })]
      expect(onGlobe(board, { ...firstVisitSettings, onlyLiveEvents: true })).toEqual(['live'])
    })

    it('leave a celebrated event out, and the message counts the board without it', () => {
      const screen = screenOf({ board: [game('a', 'Final')], celebrated: new Set(['a']) })
      expect(screen.events).toEqual([])
      expect(screen.message).toBe('No events right now.')
    })

    it('have the forced event, once, with no message', () => {
      const forced = game('forced', 'Final')
      const hidden = { ...firstVisitSettings, hiddenLeagues: ['NFL'] }
      expect(screenOf({ forced, settings: hidden })).toMatchObject({ events: [forced], message: null })
      expect(screenOf({ board: null, forced })).toMatchObject({ events: [forced], message: null })
      expect(ids(screenOf({ board: [game('a'), forced], forced }).events)).toEqual(['a', 'forced'])
    })
  })

  describe('Past events', () => {
    const pastDay = (change: Partial<ScreenSources['past']> = {}) => ({ ...live, showing: true, day: '2026-11-13', games: [] as Game[], ...change })

    it("show in place of the running game board, under the viewer's leagues, whatever Top Events and \"Show upcoming and recently finished events\" say", () => {
      const nfl = game('nfl', 'Final')
      const settings = { ...firstVisitSettings, hiddenLeagues: ['NBA'], topEventsOnly: true, onlyLiveEvents: true }
      const screen = screenOf({ board: [game('live')], past: pastDay({ games: [nfl, game('nba', 'Final', { league: 'NBA' })] }), settings })
      expect(screen.events).toEqual([nfl])
      expect(screen.message).toBeNull()
    })

    it('wait until the globe is ready, then show an empty globe', () => {
      const past = pastDay({ games: null })
      expect(screenOf({ past, waitingForGames: true }).events).toBeNull()
      expect(screenOf({ past }).events).toEqual([])
    })

    it("say when they couldn't be loaded, with an empty globe even before it's ready", () => {
      const screen = screenOf({ past: pastDay({ games: null, failed: true }), waitingForGames: true })
      expect(screen.events).toEqual([])
      expect(screen.message).toMatch(/couldn't be loaded/)
    })

    it('say the day had no Final events, or that the settings hide them', () => {
      expect(screenOf({ past: pastDay() }).message).toMatch(/^No Final events on /)
      expect(screenOf({ past: pastDay({ games: [game('nba', 'Final', { league: 'NBA' })] }), settings: { ...firstVisitSettings, hiddenLeagues: ['NBA'] } }).message)
        .toBe('No events match your settings.')
    })

    it("pulse for nothing, celebrate nothing, and keep pinned events that aren't among them", () => {
      const changes = recordJustHappened(noneJustHappened, undefined, { kind: 'Added', game: game('live') }, 0)
      const screen = screenOf({ board: [game('live')], changes, past: pastDay({ games: [game('final', 'Final')] }), pinned: ['live'] })
      expect(screen).toMatchObject({ past: true, celebrates: false, dropsPins: false, changes: noneJustHappened })
      expect(screenOf({ board: [game('live')], changes })).toMatchObject({ past: false, celebrates: true, dropsPins: true, changes })
    })
  })

  describe('the welcome tour', () => {
    const tourGames = [game('tour-a'), game('tour-b')]
    const tourChanges = recordJustHappened(noneJustHappened, undefined, { kind: 'Added', game: tourGames[0] }, 0)
    const touring = { step: 'controls' as const, games: tourGames, justHappened: tourChanges }

    it('shows its own events and changes in globe view, with no message, keeping pinned events', () => {
      const screen = screenOf({ board: [], tour: touring, settings: { ...firstVisitSettings, view: 'split' }, pinned: ['gone'] })
      expect(screen).toMatchObject({ events: tourGames, changes: tourChanges, view: 'globe', message: null, dropsPins: false })
    })

    it('hands back to the Feed once finished', () => {
      const board = [game('live')]
      expect(screenOf({ board, tour: noTour }).events).toEqual(board)
    })
  })

  describe('the message', () => {
    it('says nothing before the reveal', () => {
      expect(screenOf({ board: [], revealed: false }).message).toBeNull()
      expect(screenOf({ board: [] }).message).toBe('No events right now.')
    })

    it('says so when events exist but none match the settings', () => {
      expect(screenOf({ board: [game('nfl')], settings: { ...firstVisitSettings, hiddenLeagues: ['NFL'] } }).message).toBe('No events match your settings.')
    })

    it('says there are no top events when Top Events is on and ESPN lists none of the events', () => {
      expect(screenOf({ board: [game('nfl')], settings: { ...firstVisitSettings, topEventsOnly: true } }).message).toBe('No top events right now.')
    })
  })

  describe('the events list', () => {
    const nba = { league: 'NBA', sport: 'Basketball' }
    const nhl = { league: 'NHL', sport: 'Hockey' }
    const list = (board: Game[], change: Partial<ScreenSources> = {}) => sections(screenOf({ board, ...change }))

    it('has Live, then Upcoming, then Final, leaving out a status with no events', () => {
      expect(list([game('final', 'Final'), game('upcoming', 'Upcoming', { startsIn: 10 }), game('live')])).toEqual([
        ['Live', ['live']],
        ['Upcoming', ['upcoming']],
        ['Final', ['final']],
      ])
      expect(list([game('final', 'Final')])).toEqual([['Final', ['final']]])
    })

    it("orders each section's events by league, the leagues in name order and each league soonest first", () => {
      const board = [game('nfl-late', 'Live', { startsIn: -10 }), game('nhl', 'Live', nhl), game('nba', 'Live', nba), game('nfl-early', 'Live', { startsIn: -120 })]
      expect(list(board)).toEqual([['Live', ['nba', 'nfl-early', 'nfl-late', 'nhl']]])
    })

    it('puts pinned events first, in pin order whatever their status, and not again in their status', () => {
      expect(list([game('a'), game('b', 'Final'), game('c', 'Upcoming', { ...nba, startsIn: 10 })], { pinned: ['b', 'c'] })).toEqual([
        ['Pinned', ['b', 'c']],
        ['Live', ['a']],
      ])
    })

    it('narrows to one sport by searching for its name, pinned events too', () => {
      const board = [game('nfl'), game('nba', 'Live', nba), game('nba-pinned', 'Final', nba), game('nfl-pinned', 'Final')]
      expect(list(board, { pinned: ['nfl-pinned', 'nba-pinned'], filters: { search: 'basketball' } })).toEqual([
        ['Pinned', ['nba-pinned']],
        ['Live', ['nba']],
      ])
    })

    it('narrows to the events matching a search, pinned events too', () => {
      const board = [game('eagles', 'Live', { home: 'Philadelphia Eagles' }), game('bills', 'Upcoming', { home: 'Buffalo Bills', startsIn: 10 }), game('pinned-eagles', 'Final', { home: 'Philadelphia Eagles' })]
      expect(list(board, { pinned: ['pinned-eagles'], filters: { search: 'eagles' } })).toEqual([
        ['Pinned', ['pinned-eagles']],
        ['Live', ['eagles']],
      ])
    })

    it('has no sections when nothing is on the globe or matches the filters', () => {
      expect(list([])).toEqual([])
      expect(list([game('a', 'Final')], { filters: { search: 'nothing like it' } })).toEqual([])
    })
  })

  describe('score cards', () => {
    const board = [game('a'), game('b'), game('c')]
    const split = { ...firstVisitSettings, view: 'split' as const }
    const globe = { ...firstVisitSettings, view: 'globe' as const }

    it('go only to pinned events in split view, in pin order', () => {
      expect(screenOf({ board, settings: split, pinned: ['c', 'a'] }).cardEvents).toEqual(['c', 'a'])
      expect(screenOf({ board, settings: split }).cardEvents).toEqual([])
    })

    it('may go to every event in globe view', () => {
      expect(screenOf({ board, settings: globe, pinned: ['c'] }).cardEvents).toBeNull()
    })

    it("don't go to pinned events that have left the globe", () => {
      expect(screenOf({ board, settings: split, pinned: ['gone', 'b'] }).cardEvents).toEqual(['b'])
    })

    it('are the same whatever the list is narrowed to', () => {
      expect(screenOf({ board, settings: split, pinned: ['a'], filters: { search: 'nothing like it' } }).cardEvents).toEqual(['a'])
    })
  })

  describe('pinned events', () => {
    it('drop those whose events have left the globe, keeping pin order', () => {
      expect(screenOf({ board: [game('a'), game('b', 'Final')], pinned: ['b', 'gone', 'a'] }).pinnedOnGlobe).toEqual(['b', 'a'])
    })

    it('keep those filtered out of the list, as their events are still on the globe', () => {
      expect(screenOf({ board: [game('a', 'Final')], pinned: ['a'], filters: { search: 'nothing like it' } }).pinnedOnGlobe).toEqual(['a'])
    })

    it('are let go only once the running game board has arrived', () => {
      expect(screenOf({ board: null, pinned: ['a'] }).dropsPins).toBe(false)
    })
  })
})
