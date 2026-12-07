import { describe, expect, it } from 'vitest'
import type { Game, GameStatus } from '../games/game'
import { noListFilters, screenModel, type ListFilters, type Screen } from './screenModel'
import type { View } from './viewerSettings'

const start = Date.parse('2026-11-15T15:00:00Z')

function game(id: string, status: GameStatus, { league = 'NFL', sport = 'Football', startsIn = 0, home = 'Home' } = {}): Game {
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
      home: { abbreviation: 'HOM', fullName: home, logoUrl: null, score: null, rank: null, record: null, conference: null },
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

/** Each section as its name and its events' ids. */
const sections = (shown: Screen) => shown.sections.map(({ name, games }) => [name, games.map((g) => g.id)])

const nba = { league: 'NBA', sport: 'Basketball' }
const nhl = { league: 'NHL', sport: 'Hockey' }

describe('screenModel', () => {
  describe('the events list', () => {
    it('has Live, then Upcoming, then Final, leaving out a status with no events', () => {
      const games = [game('final', 'Final'), game('upcoming', 'Upcoming'), game('live', 'Live')]

      expect(sections(screen(games))).toEqual([
        ['Live', ['live']],
        ['Upcoming', ['upcoming']],
        ['Final', ['final']],
      ])
      expect(sections(screen([game('final', 'Final')]))).toEqual([['Final', ['final']]])
    })

    it("orders each section's events by league, the leagues in name order and each league soonest first", () => {
      const games = [game('nfl-late', 'Live', { startsIn: 60 }), game('nhl', 'Live', nhl), game('nba', 'Live', nba), game('nfl-early', 'Live', { startsIn: -60 })]

      expect(sections(screen(games))).toEqual([['Live', ['nba', 'nfl-early', 'nfl-late', 'nhl']]])
    })

    it('puts pinned events first, in pin order whatever their status, and not again in their status', () => {
      const games = [game('a', 'Live'), game('b', 'Final'), game('c', 'Upcoming', nba)]

      expect(sections(screen(games, { pinned: ['b', 'c'] }))).toEqual([
        ['Pinned', ['b', 'c']],
        ['Live', ['a']],
      ])
    })

    it('narrows to one sport with its chip, pinned events too', () => {
      const games = [game('nfl', 'Live'), game('nba', 'Live', nba), game('nba-pinned', 'Final', nba), game('nfl-pinned', 'Final')]

      expect(sections(screen(games, { pinned: ['nfl-pinned', 'nba-pinned'], filters: { sport: 'Basketball', search: '' } }))).toEqual([
        ['Pinned', ['nba-pinned']],
        ['Live', ['nba']],
      ])
    })

    it('narrows nothing for a sport with no events on the globe, as a remembered one can be', () => {
      const games = [game('nfl', 'Live'), game('nba', 'Live', nba)]
      const narrowed = screen(games, { filters: { sport: 'Hockey', search: '' } })

      expect(sections(narrowed)).toEqual([['Live', ['nba', 'nfl']]])
      expect(narrowed.sport).toBeNull()
      expect(screen(games, { filters: { sport: 'Basketball', search: '' } }).sport).toBe('Basketball')
    })

    it('narrows to the events matching a search, pinned events too', () => {
      const games = [game('eagles', 'Live', { home: 'Philadelphia Eagles' }), game('bills', 'Upcoming', { home: 'Buffalo Bills' }), game('pinned-eagles', 'Final', { home: 'Philadelphia Eagles' })]

      expect(sections(screen(games, { pinned: ['pinned-eagles'], filters: { sport: null, search: 'eagles' } }))).toEqual([
        ['Pinned', ['pinned-eagles']],
        ['Live', ['eagles']],
      ])
    })

    it('has no sections when nothing is on the globe or matches the filters', () => {
      expect(screen([]).sections).toEqual([])
      expect(screen([game('a', 'Final')], { filters: { sport: null, search: 'nothing like it' } }).sections).toEqual([])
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
      const filters: ListFilters = { sport: 'Basketball', search: 'nothing like it' }

      expect(screen(games, { pinned: ['a'], filters }).cardEvents).toEqual(screen(games, { pinned: ['a'] }).cardEvents)
    })
  })

  describe('the sport filter', () => {
    const games = [game('nhl', 'Live', nhl), game('nfl', 'Final'), game('nba', 'Upcoming', nba), game('nfl-2', 'Live')]

    it("list each sport on the globe once, in name order, whatever the list's filters", () => {
      expect(screen(games, { view: 'split', filters: { sport: 'Hockey', search: 'nothing like it' } }).sports).toEqual(['Basketball', 'Football', 'Hockey'])
    })
  })

  describe('pinned events', () => {
    it('drop those whose events have left the globe, keeping pin order', () => {
      expect(screen([game('a', 'Live'), game('b', 'Final')], { pinned: ['b', 'gone', 'a'] }).pinnedOnGlobe).toEqual(['b', 'a'])
    })

    it('keep those filtered out of the list, as their events are still on the globe', () => {
      expect(screen([game('a', 'Final')], { pinned: ['a'], filters: { sport: null, search: 'nothing like it' } }).pinnedOnGlobe).toEqual(['a'])
    })
  })
})
