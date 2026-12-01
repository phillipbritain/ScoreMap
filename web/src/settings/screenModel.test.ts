import { describe, expect, it } from 'vitest'
import type { Game, GameStatus } from '../games/game'
import { noListFilters, screenModel, type ListFilters, type Screen } from './screenModel'
import type { View } from './viewerSettings'

const start = Date.parse('2026-11-15T15:00:00Z')

function game(id: string, status: GameStatus, { league = 'NFL', sport = 'Football', startsIn = 0 } = {}): Game {
  return {
    id,
    league,
    sport,
    startTime: new Date(start + startsIn * 60_000).toISOString(),
    status,
    delayed: false,
    endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: 'HOM', fullName: 'Home', logoUrl: null, score: null, rank: null, record: null, conference: null },
      away: { abbreviation: 'AWY', fullName: 'Away', logoUrl: null, score: null, rank: null, record: null, conference: null },
    },
    clock: null,
    period: null,
    hot: false,
    venue: { name: null, city: null, region: null, country: null, latitude: 0, longitude: 0, timeZone: null, photo: null, court: null },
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

const screen = (games: Game[], { pinned = [] as string[], view = 'split' as View, filters = noListFilters as ListFilters } = {}) =>
  screenModel({ games, pinned, view, filters })

/** Each section as its name and its groups, each a league (or null) and its events' ids. */
const sections = (shown: Screen) =>
  shown.sections.map(({ name, groups }) => [name, groups.map(({ league, games }) => [league, games.map((g) => g.id)])])

const nba = { league: 'NBA', sport: 'Basketball' }
const nhl = { league: 'NHL', sport: 'Hockey' }

describe('screenModel', () => {
  describe('the events list', () => {
    it('has Live, then Upcoming, then Final, leaving out a status with no events', () => {
      const games = [game('final', 'Final'), game('upcoming', 'Upcoming'), game('live', 'Live')]

      expect(sections(screen(games))).toEqual([
        ['Live', [['NFL', ['live']]]],
        ['Upcoming', [['NFL', ['upcoming']]]],
        ['Final', [['NFL', ['final']]]],
      ])
      expect(sections(screen([game('final', 'Final')]))).toEqual([['Final', [['NFL', ['final']]]]])
    })

    it('groups each section by league, the leagues in name order and each league soonest first', () => {
      const games = [game('nfl-late', 'Live', { startsIn: 60 }), game('nhl', 'Live', nhl), game('nba', 'Live', nba), game('nfl-early', 'Live', { startsIn: -60 })]

      expect(sections(screen(games))).toEqual([['Live', [['NBA', ['nba']], ['NFL', ['nfl-early', 'nfl-late']], ['NHL', ['nhl']]]]])
    })

    it('puts pinned events first, in pin order whatever their status, and not again in their status', () => {
      const games = [game('a', 'Live'), game('b', 'Final'), game('c', 'Upcoming', nba)]

      expect(sections(screen(games, { pinned: ['b', 'c'] }))).toEqual([
        ['Pinned', [[null, ['b', 'c']]]],
        ['Live', [['NFL', ['a']]]],
      ])
    })

    it('narrows to one sport with its chip, pinned events too', () => {
      const games = [game('nfl', 'Live'), game('nba', 'Live', nba), game('nba-pinned', 'Final', nba), game('nfl-pinned', 'Final')]

      expect(sections(screen(games, { pinned: ['nfl-pinned', 'nba-pinned'], filters: { sport: 'Basketball', status: 'All' } }))).toEqual([
        ['Pinned', [[null, ['nba-pinned']]]],
        ['Live', [['NBA', ['nba']]]],
      ])
    })

    it('narrows to Live or Upcoming events with the toggle, pinned events too', () => {
      const games = [game('live', 'Live'), game('upcoming', 'Upcoming'), game('final', 'Final'), game('pinned-live', 'Live'), game('pinned-final', 'Final')]
      const pinned = ['pinned-final', 'pinned-live']

      expect(sections(screen(games, { pinned, filters: { sport: null, status: 'Live' } }))).toEqual([
        ['Pinned', [[null, ['pinned-live']]]],
        ['Live', [['NFL', ['live']]]],
      ])
      expect(sections(screen(games, { pinned, filters: { sport: null, status: 'Upcoming' } }))).toEqual([['Upcoming', [['NFL', ['upcoming']]]]])
    })

    it('has no sections when nothing is on the globe or matches the filters', () => {
      expect(screen([]).sections).toEqual([])
      expect(screen([game('a', 'Final')], { filters: { sport: null, status: 'Live' } }).sections).toEqual([])
    })
  })

  describe('score cards', () => {
    const games = [game('a', 'Live'), game('b', 'Live'), game('c', 'Live')]

    it('go only to pinned events in split view, in pin order', () => {
      expect(screen(games, { pinned: ['c', 'a'], view: 'split' }).cardEvents).toEqual({ games: ['c', 'a'], onlyThese: true })
      expect(screen(games, { view: 'split' }).cardEvents).toEqual({ games: [], onlyThese: true })
    })

    it('may go to every event in globe view, pinned events first', () => {
      expect(screen(games, { pinned: ['c'], view: 'globe' }).cardEvents).toEqual({ games: ['c', 'a', 'b'], onlyThese: false })
    })

    it("don't go to pinned events that have left the globe", () => {
      expect(screen(games, { pinned: ['gone', 'b'], view: 'split' }).cardEvents.games).toEqual(['b'])
    })

    it('are the same whatever the list is narrowed to', () => {
      const filters: ListFilters = { sport: 'Basketball', status: 'Upcoming' }

      expect(screen(games, { pinned: ['a'], filters }).cardEvents).toEqual(screen(games, { pinned: ['a'] }).cardEvents)
    })
  })

  describe('the legend', () => {
    const games = [game('nhl', 'Live', nhl), game('nfl', 'Final'), game('nba', 'Upcoming', nba), game('nfl-2', 'Live')]

    it('lists each sport on the globe once, in name order, in globe view', () => {
      expect(screen(games, { view: 'globe' }).legend).toEqual(['Basketball', 'Football', 'Hockey'])
    })

    it('shows in globe view only', () => {
      expect(screen(games, { view: 'split' }).legend).toEqual([])
    })

    it("lists every sport on the globe, whatever the list's filters", () => {
      expect(screen(games, { view: 'globe', filters: { sport: 'Hockey', status: 'Live' } }).legend).toEqual(['Basketball', 'Football', 'Hockey'])
    })

    it('has the same sports as the sport chips', () => {
      expect(screen(games, { view: 'split' }).sports).toEqual(['Basketball', 'Football', 'Hockey'])
    })
  })

  describe('pinned events', () => {
    it('drop those whose events have left the globe, keeping pin order', () => {
      expect(screen([game('a', 'Live'), game('b', 'Final')], { pinned: ['b', 'gone', 'a'] }).pinnedOnGlobe).toEqual(['b', 'a'])
    })

    it('keep those filtered out of the list, as their events are still on the globe', () => {
      expect(screen([game('a', 'Final')], { pinned: ['a'], filters: { sport: null, status: 'Live' } }).pinnedOnGlobe).toEqual(['a'])
    })
  })
})
