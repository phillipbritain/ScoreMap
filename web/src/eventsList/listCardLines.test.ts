import { describe, expect, it } from 'vitest'
import type { Game, GameSituation, GameTeam } from '../games/game'
import { listCardRows, situationLine, statusLine } from './listCardLines'

const team = (abbreviation: string, fullName: string, score: string | null): GameTeam => ({
  abbreviation, fullName, logoUrl: null, score, rank: null, record: null, conference: null,
})

function game(changes: Partial<Game> = {}): Game {
  return {
    id: 'g',
    league: 'NFL',
    sport: 'Football',
    startTime: '2026-11-15T18:00:00Z',
    status: 'Live',
    delayed: false,
    endTime: null,
    contest: { kind: 'sides', home: team('KC', 'Kansas City Chiefs', '21'), away: team('BUF', 'Buffalo Bills', '17') },
    clock: 'Q3 4:12',
    period: 3,
    hot: false,
    venue: { name: null, city: 'Kansas City', region: 'MO', country: 'USA', latitude: 0, longitude: 0, timeZone: null, photo: null, court: null },
    streamLinks: [],
    note: null,
    situation: null,
    keyEvents: [],
    topEvent: false,
    scoreline: null,
    espnUrl: null,
    tv: null,
    ...changes,
  }
}

const situation = (changes: Partial<GameSituation>): GameSituation => ({
  lastPlay: null, downAndDistance: null, possession: null, balls: null, strikes: null, outs: null,
  onFirst: false, onSecond: false, onThird: false, batter: null, pitcher: null, ...changes,
})

describe('listCardRows', () => {
  it('shows two sides by their full names, the away side on top, with their scores', () => {
    expect(listCardRows(game()).map(({ name, score }) => [name, score])).toEqual([
      ['Buffalo Bills', '17'],
      ['Kansas City Chiefs', '21'],
    ])
  })

  it('fades the losing side once the event is Final, and neither while it is Live or level', () => {
    expect(listCardRows(game({ status: 'Final' })).map((row) => row.lost)).toEqual([true, false])
    expect(listCardRows(game()).map((row) => row.lost)).toEqual([false, false])
    const level = game({ status: 'Final', contest: { kind: 'sides', home: team('A', 'A', '1'), away: team('B', 'B', '1') } })
    expect(listCardRows(level).map((row) => row.lost)).toEqual([false, false])
  })

  it("shows a field's top three, as its score card does", () => {
    const entrant = (position: number, shortName: string) => ({ position, name: shortName, shortName, flagUrl: null, score: null, logoUrl: null })
    const race = game({ sport: 'Racing', league: 'NASCAR', contest: { kind: 'field', entries: [entrant(1, 'K. Larson'), entrant(2, 'D. Hamlin'), entrant(3, 'C. Bell'), entrant(4, 'R. Blaney')] } })

    expect(listCardRows(race).map((row) => row.name)).toEqual(['K. Larson', 'D. Hamlin', 'C. Bell'])
  })
})

describe('situationLine', () => {
  it('is the possession and down and distance in football', () => {
    expect(situationLine(game({ situation: situation({ possession: 'KC', downAndDistance: '2nd & 2 at BUF 34' }) }))).toBe('KC · 2nd & 2 at BUF 34')
  })

  it('is the count, outs and runners on in baseball', () => {
    expect(situationLine(game({ situation: situation({ balls: 2, strikes: 1, outs: 1, onFirst: true, onThird: true }) }))).toBe('2-1, 1 out · on 1st, 3rd')
    expect(situationLine(game({ situation: situation({ balls: 0, strikes: 0, outs: null }) }))).toBe('0-0, 0 outs')
  })

  it('is nothing with only a last play, as basketball and hockey have', () => {
    expect(situationLine(game({ situation: situation({ lastPlay: 'Kevin Hayes shooting foul' }) }))).toBeNull()
  })

  it('is nothing for an event not Live, or with no situation', () => {
    expect(situationLine(game({ status: 'Final', situation: situation({ possession: 'KC', downAndDistance: '2nd & 2 at BUF 34' }) }))).toBeNull()
    expect(situationLine(game())).toBeNull()
  })
})

describe('statusLine', () => {
  const viewer = { timeZone: 'America/New_York', locale: 'en-US' }
  const now = Date.parse('2026-11-15T15:00:00Z')

  it("is a Live event's clock and a Final event's final line", () => {
    expect(statusLine(game(), now, viewer)).toBe('Q3 4:12')
    expect(statusLine(game({ status: 'Final', clock: 'Final/OT' }), now, viewer)).toBe('Final/OT')
  })

  it("is an Upcoming event's start time, with its weekday when it isn't today", () => {
    expect(statusLine(game({ status: 'Upcoming', clock: null }), now, viewer)).toBe('1:00 PM')
    expect(statusLine(game({ status: 'Upcoming', clock: null, startTime: '2026-11-16T18:00:00Z' }), now, viewer)).toBe('Mon 1:00 PM')
  })
})
