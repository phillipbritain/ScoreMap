import { describe, expect, it } from 'vitest'
import type { Game, GameField, GameSides } from '../games/game'
import { scoreCard } from './scoreCard'

// A viewer in New York, for start times.
const eastern = { timeZone: 'America/New_York', locale: 'en-US' }

const arrowhead: Game = {
  id: '401',
  league: 'NFL',
  sport: 'Football',
  startTime: '2026-10-04T17:00:00+00:00',
  status: 'Live',
  delayed: false,
  endTime: null,
  contest: {
    kind: 'sides',
    home: { abbreviation: 'KC', fullName: 'Kansas City Chiefs', logoUrl: 'https://a.espncdn.com/kc.png', score: '21', rank: null, record: null, conference: null },
    away: { abbreviation: 'BUF', fullName: 'Buffalo Bills', logoUrl: 'https://a.espncdn.com/buf.png', score: '17', rank: null, record: null, conference: null },
  },
  clock: '4:12',
  period: 3,
  hot: false,
  venue: { name: 'Arrowhead', city: 'Kansas City', region: 'Missouri', country: 'USA', latitude: 39.0489, longitude: -94.4839, timeZone: 'America/Chicago', photo: null, court: null },
  streamLinks: [],
  note: null,
  situation: null,
  keyEvents: [],
  topEvent: false,
  scoreline: null,
  espnUrl: null,
  tv: null,
}
const sides = arrowhead.contest as GameSides

describe('scoreCard', () => {
  it('shows both teams with logo, abbreviation and score, away on top, plus the clock line', () => {
    expect(scoreCard(arrowhead)).toEqual({
      gameId: '401',
      status: 'Live',
      rows: [
        { label: 'BUF', logoUrl: 'https://a.espncdn.com/buf.png', mark: 'B', score: '17', possession: false },
        { label: 'KC', logoUrl: 'https://a.espncdn.com/kc.png', mark: 'K', score: '21', possession: false },
      ],
      clockLine: '4:12',
      hotIndicator: false,
    })
  })

  it("shows a team ESPN gives no logo with its mark in the logo's place", () => {
    const card = scoreCard({ ...arrowhead, contest: { ...sides, away: { ...sides.away, abbreviation: 'LCHR', logoUrl: null } } })

    expect(card.rows[0]).toMatchObject({ label: 'LCHR', logoUrl: null, mark: 'L' })
  })

  it("shows a ranked team's poll place before its abbreviation, and none for an unranked team", () => {
    const card = scoreCard({ ...arrowhead, contest: { ...sides, away: { ...sides.away, rank: 5 } } })

    expect(card.rows[0]).toMatchObject({ label: 'BUF', rank: '5' })
    expect(card.rows[1]).not.toHaveProperty('rank')
  })

  it('marks the side in possession of a Live game, and none once it is over', () => {
    const situation = { lastPlay: null, downAndDistance: '3rd & 7 at KC 34', possession: 'KC', balls: null, strikes: null, outs: null, onFirst: false, onSecond: false, onThird: false, batter: null, pitcher: null }

    expect(scoreCard({ ...arrowhead, situation }).rows.map((row) => row.possession)).toEqual([false, true])
    expect(scoreCard({ ...arrowhead, status: 'Final', situation }).rows.map((row) => row.possession)).toEqual([false, false])
    expect(scoreCard({ ...arrowhead, situation: { ...situation, possession: null } }).rows.map((row) => row.possession)).toEqual([false, false])
  })

  it('keeps no room for a possession mark in a sport without possession', () => {
    expect(scoreCard({ ...arrowhead, sport: 'Hockey' }).rows.map((row) => row.possession)).toEqual([undefined, undefined])
  })

  it('shows a tennis match with the home side on top', () => {
    const card = scoreCard({ ...arrowhead, sport: 'Tennis' })

    expect([card.rows[0].label, card.rows[1].label]).toEqual(['KC', 'BUF'])
  })

  it("leaves scores blank and shows the start time, in the viewer's time, before an Upcoming game starts", () => {
    const upcoming: Game = {
      ...arrowhead,
      status: 'Upcoming',
      clock: null,
      period: null,
      contest: {
        kind: 'sides',
        home: { ...sides.home, score: null },
        away: { ...sides.away, score: null },
      },
    }

    expect(scoreCard(upcoming, eastern)).toMatchObject({
      status: 'Upcoming',
      rows: [{ score: '' }, { score: '' }],
      clockLine: '1:00 PM',
    })
  })

  it('shows "Delayed" in place of the clock for a delayed game', () => {
    expect(scoreCard({ ...arrowhead, delayed: true }).clockLine).toBe('Delayed')
  })

  it("shows a Final game's final line in its sport's style", () => {
    expect(scoreCard({ ...arrowhead, status: 'Final', clock: 'Final/OT' }).clockLine).toBe('Final/OT')
  })

  describe('for a race', () => {
    const usa = 'https://a.espncdn.com/i/teamlogos/countries/500/usa.png'
    const talladega: Game = {
      ...arrowhead,
      sport: 'Racing',
      league: 'NASCAR Cup Series',
      note: 'NASCAR Cup Series at Talladega',
      clock: 'Lap 189',
      contest: {
        kind: 'field',
        entries: [
          { position: 1, name: 'Kyle Larson', shortName: 'K. Larson', flagUrl: usa, score: null, logoUrl: null },
          { position: 2, name: 'William Byron', shortName: 'W. Byron', flagUrl: usa, score: null, logoUrl: null },
          { position: 3, name: 'Ryan Blaney', shortName: 'R. Blaney', flagUrl: usa, score: null, logoUrl: null },
        ],
      },
    }

    it('shows the top three entrants in order, without their places, with no score, and the lap', () => {
      expect(scoreCard(talladega)).toMatchObject({
        rows: [
          { label: 'K. Larson', logoUrl: usa, score: '' },
          { label: 'W. Byron', logoUrl: usa, score: '' },
          { label: 'R. Blaney', logoUrl: usa, score: '' },
        ],
        clockLine: 'Lap 189',
      })
    })

    it("uses a bundled NASCAR badge and falls back to the flag for an unbundled number", () => {
      const [larson, byron, blaney] = (talladega.contest as GameField).entries
      const badged: Game = {
        ...talladega,
        contest: { kind: 'field', entries: [{ ...larson, carNumber: '5' }, { ...byron, carNumber: '000' }, blaney] },
      }
      expect(scoreCard(badged)).toMatchObject({
        rows: [{ logoUrl: expect.stringMatching(/^\/.*\/5\.png(?:\?|$)/) }, { logoUrl: usa }, { logoUrl: usa }],
      })
    })

    it("shows a golf tournament's top three by name with their scores to par, without their places", () => {
      const mexicoOpen: Game = {
        ...talladega,
        sport: 'Golf',
        clock: 'R2 · Thru 14',
        contest: {
          kind: 'field',
          entries: [
            { position: 1, name: 'Ben Griffin', shortName: 'B. Griffin', flagUrl: usa, score: '-12', logoUrl: null },
            { position: 2, name: 'Kihei Akina', shortName: 'K. Akina', flagUrl: usa, score: '-11', logoUrl: null },
            { position: 2, name: 'Andrew Novak', shortName: 'A. Novak', flagUrl: usa, score: '-11', logoUrl: null },
          ],
        },
      }

      expect(scoreCard(mexicoOpen)).toMatchObject({
        rows: [
          { label: 'B. Griffin', logoUrl: usa, score: '-12' },
          { label: 'K. Akina', logoUrl: usa, score: '-11' },
          { label: 'A. Novak', logoUrl: usa, score: '-11' },
        ],
        clockLine: 'R2 · Thru 14',
      })
    })

    it('shows a field of two as two rows, and one of one with a blank row under it', () => {
      const [larson, byron] = (talladega.contest as GameField).entries
      const labels = (entries: GameField['entries']) => scoreCard({ ...talladega, contest: { kind: 'field', entries } }).rows.map(({ label }) => label)

      expect(labels([larson, byron])).toEqual(['K. Larson', 'W. Byron'])
      expect(labels([larson])).toEqual(['K. Larson', ''])
    })

    it("shows the race's name before its field is listed", () => {
      const upcoming: Game = { ...talladega, status: 'Upcoming', clock: null, contest: { kind: 'field', entries: [] } }

      expect(scoreCard(upcoming)).toMatchObject({
        rows: [{ label: 'NASCAR Cup Series at Talladega', logoUrl: null, score: '' }, { label: '', logoUrl: null, score: '' }],
      })
    })
  })
})

describe('scoreCard for a fight card', () => {
  const usa = 'https://a.espncdn.com/i/teamlogos/countries/500/usa.png'
  const bra = 'https://a.espncdn.com/i/teamlogos/countries/500/bra.png'
  const side = (name: string, shortName: string, flagUrl: string, winner = false) => ({ name, shortName, flagUrl, record: '20-4-0', winner })
  const main = {
    id: 'main',
    first: side('Jon Jones', 'J. Jones', usa),
    second: side('Stipe Miocic', 'S. Miocic', usa),
    weightClass: 'Heavyweight',
    scheduledRounds: 5,
    status: 'Upcoming' as const,
    round: null,
    clock: null,
    method: null,
  }
  const coMain = {
    ...main,
    id: 'co-main',
    first: side('Charles Oliveira', 'C. Oliveira', bra),
    second: side('Michael Chandler', 'M. Chandler', usa),
    scheduledRounds: 3,
    status: 'Live' as const,
    round: 2,
  }
  const ufc309: Game = {
    ...arrowhead,
    sport: 'MMA',
    league: 'UFC',
    note: 'UFC 309: Jones vs. Miocic',
    clock: 'R2',
    contest: { kind: 'bouts', bouts: [main, coMain] },
  }

  it('shows the bout on now as two sides, with their flags and no score, and its round', () => {
    expect(scoreCard(ufc309)).toMatchObject({
      rows: [{ label: 'C. Oliveira', logoUrl: bra, score: '' }, { label: 'M. Chandler', logoUrl: usa, score: '' }],
      clockLine: 'R2',
    })
  })

  it('shows the main event and the card start time in the viewer’s time zone before it starts', () => {
    const upcoming: Game = {
      ...ufc309,
      status: 'Upcoming',
      clock: null,
      contest: { kind: 'bouts', bouts: [main, { ...coMain, status: 'Upcoming', round: null }] },
    }

    expect(scoreCard({ ...upcoming, startTime: '2026-11-17T03:00:00Z' }, eastern)).toMatchObject({
      rows: [{ label: 'J. Jones' }, { label: 'S. Miocic' }],
      clockLine: '10:00 PM',
    })
  })

  it("shows the main event's winner once the card is over", () => {
    const finished = { ...main, status: 'Final' as const, round: 3, clock: '1:28', method: 'KO/TKO', second: { ...main.second, winner: true } }
    const final: Game = {
      ...ufc309,
      status: 'Final',
      clock: 'KO/TKO · R3',
      contest: { kind: 'bouts', bouts: [finished, { ...coMain, status: 'Final', method: 'Decision' }] },
    }

    expect(scoreCard(final)).toMatchObject({
      rows: [{ label: 'J. Jones', score: '' }, { label: 'S. Miocic', score: 'W' }],
      clockLine: 'KO/TKO · R3',
    })
  })

  describe('Detailed, with the Situation', () => {
    const playing = { lastPlay: null, downAndDistance: '3rd & 7 at KC 34', possession: 'KC', balls: null, strikes: null, outs: null, onFirst: false, onSecond: false, onThird: false, batter: null, pitcher: null }
    const batting = { ...playing, downAndDistance: null, possession: 'NYY', balls: 2, strikes: 1, outs: 2, onFirst: true, onSecond: false, onThird: true }
    const stadium: Game = { ...arrowhead, sport: 'Baseball', league: 'MLB', situation: batting }

    it("shows a Live football game's down and distance and spot", () => {
      expect(scoreCard({ ...arrowhead, situation: playing }, eastern, true).situation).toEqual({ kind: 'football', down: '3rd & 7', spot: 'KC 34', kickoff: false, centered: false })
    })

    it('shortens "& Goal" to fit the room kept for the longest down', () => {
      const goal = { ...playing, downAndDistance: '1st & Goal at KC 4' }

      expect(scoreCard({ ...arrowhead, situation: goal }, eastern, true).situation).toEqual({ kind: 'football', down: '1st & G', spot: 'KC 4', kickoff: false, centered: false })
    })

    it("shows a Live baseball game's count, outs and runners", () => {
      expect(scoreCard(stadium, eastern, true).situation).toEqual({ kind: 'baseball', count: { balls: 2, strikes: 1, outs: 2, bases: [true, false, true] }, centered: false })
    })

    it('keeps the line, blank, while a Live game is between plays, so the card keeps its size', () => {
      expect(scoreCard({ ...arrowhead, clock: 'Q2 4:12', situation: null }, eastern, true).situation).toEqual({ kind: 'football', down: null, spot: null, kickoff: false, centered: false })
      expect(scoreCard({ ...stadium, situation: { ...batting, balls: null, strikes: null } }, eastern, true).situation).toEqual({ kind: 'baseball', count: null, centered: false })
    })

    it('says a football game is waiting on a kickoff, with no down', () => {
      expect(scoreCard({ ...arrowhead, clock: 'Q3 15:00', situation: null }, eastern, true).situation).toEqual({ kind: 'football', down: null, spot: null, kickoff: true, centered: false })
    })

    it("centers a football game's state alone at halftime, the card keeping the Situation's room", () => {
      expect(scoreCard({ ...arrowhead, clock: 'Halftime', situation: null }, eastern, true).situation).toEqual({ kind: 'football', down: null, spot: null, kickoff: false, centered: true })
    })

    it("centers a baseball game's inning alone between innings, the count left off whatever the feed still says", () => {
      for (const clock of ['Mid 5th', 'End 8th']) {
        expect(scoreCard({ ...stadium, clock }, eastern, true).situation).toEqual({ kind: 'baseball', count: null, centered: true })
      }
    })

    it('shows none on a Compact card', () => {
      expect(scoreCard({ ...arrowhead, situation: playing }, eastern)).not.toHaveProperty('situation')
    })

    it('shows none for a game that is not Live, or in another sport', () => {
      expect(scoreCard({ ...arrowhead, status: 'Final', situation: playing }, eastern, true)).not.toHaveProperty('situation')
      expect(scoreCard({ ...arrowhead, status: 'Upcoming', situation: null }, eastern, true)).not.toHaveProperty('situation')
      expect(scoreCard({ ...arrowhead, sport: 'Hockey', situation: playing }, eastern, true)).not.toHaveProperty('situation')
    })
  })
})
