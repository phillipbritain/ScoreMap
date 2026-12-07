import { describe, expect, it } from 'vitest'
import type { Game, GameContest } from '../games/game'
import { matchesSearch } from './eventSearch'

const team = (fullName: string, abbreviation: string) => ({ abbreviation, fullName, logoUrl: null, score: '24', rank: null, record: '5-2', conference: null })

function game(contest: GameContest, { league = 'NFL', sport = 'Football', note = null as string | null, venue = {} } = {}): Game {
  return {
    id: 'a',
    league,
    sport,
    startTime: '2026-11-15T15:00:00Z',
    status: 'Live',
    delayed: false,
    endTime: null,
    contest,
    clock: null,
    period: null,
    hot: false,
    venue: { name: 'Lincoln Financial Field', city: 'Philadelphia', region: 'Pennsylvania', country: 'USA', latitude: 0, longitude: 0, timeZone: null, photo: null, court: null, ...venue },
    streamLinks: [],
    note,
    situation: null,
    keyEvents: [],
    topEvent: false,
    scoreline: null,
    espnUrl: null,
    tv: null,
  }
}

const sides = game({ kind: 'sides', home: team('Philadelphia Eagles', 'PHI'), away: team('Dallas Cowboys', 'DAL') })

describe('matchesSearch', () => {
  it("finds an event by its teams' names or abbreviations, its league, sport, venue or note", () => {
    for (const query of ['Eagles', 'cowboys', 'DAL', 'nfl', 'football', 'Lincoln Financial', 'pennsylvania', 'usa']) expect(matchesSearch(sides, query), query).toBe(true)
    expect(matchesSearch(game(sides.contest, { note: 'Thanksgiving' }), 'thanksgiving')).toBe(true)
  })

  it('needs every word, in any order, ignoring case and accents', () => {
    expect(matchesSearch(sides, 'cowboys philadelphia')).toBe(true)
    expect(matchesSearch(sides, 'cowboys giants')).toBe(false)
    const atlético = game({ kind: 'sides', home: team('Atlético Madrid', 'ATM'), away: team('Real Sociedad', 'RSO') }, { league: 'LALIGA', sport: 'Soccer' })
    expect(matchesSearch(atlético, 'atletico')).toBe(true)
  })

  it("doesn't find an event by its scores or records", () => {
    expect(matchesSearch(sides, '24')).toBe(false)
    expect(matchesSearch(sides, '5-2')).toBe(false)
  })

  it("finds a field's entrants and a fight card's fighters by name", () => {
    const field = game({ kind: 'field', entries: [{ position: 1, name: 'Scottie Scheffler', shortName: 'S. Scheffler', flagUrl: null, score: '-12', logoUrl: null }] }, { league: 'PGA', sport: 'Golf' })
    expect(matchesSearch(field, 'scheffler')).toBe(true)
    const side = (name: string) => ({ name, shortName: name, flagUrl: null, record: null, winner: false })
    const card = game({ kind: 'bouts', bouts: [{ id: '1', first: side('Islam Makhachev'), second: side('Arman Tsarukyan'), weightClass: 'Lightweight', scheduledRounds: 5, status: 'Upcoming', round: null, clock: null, method: null }] }, { league: 'UFC', sport: 'MMA' })
    expect(matchesSearch(card, 'tsarukyan')).toBe(true)
  })

  it('matches everything for an empty search', () => {
    expect(matchesSearch(sides, '  ')).toBe(true)
  })
})
