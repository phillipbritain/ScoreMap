import { describe, expect, it } from 'vitest'
import type { Game, GameSituation, GameTeam, SituationPlayer } from '../games/game'
import { atBat } from './atBat'
import { emptyGameDetails, type GameDetails } from './gameDetails'

const team = (abbreviation: string) => ({ abbreviation }) as GameTeam

const player = (parts: Partial<SituationPlayer>): SituationPlayer => ({
  name: 'Jackson Chourio', team: 'MIL', position: 'LF', headshot: null, summary: null, shortName: 'J. Chourio', season: null, ...parts,
})

const batter = player({ summary: '1-3, HR', season: { average: '.270', homeRuns: '21', runsBattedIn: '78' } })
const pitcher = player({ name: 'Blake Snell', shortName: 'B. Snell', team: 'LAD', position: 'SP', summary: '5.1 IP, 2 ER, 6 H, 1 BB' })

const game = (parts: Partial<GameSituation>, status: Game['status'] = 'Live'): Game => ({
  status, sport: 'Baseball',
  contest: { kind: 'sides', home: team('LAD'), away: team('MIL') },
  situation: {
    lastPlay: null, downAndDistance: null, possession: 'MIL', balls: 1, strikes: 2, outs: 1,
    onFirst: false, onSecond: false, onThird: false, batter, pitcher, ...parts,
  },
}) as Game

/** Box scores as the server gives them: ESPN's columns, a player by their short name. */
const details: GameDetails = {
  ...emptyGameDetails,
  stats: [
    { team: 'MIL', sections: [{ name: 'Hitting', columns: ['AB', 'R', 'H', 'RBI', 'HR', 'BB', 'K', 'AVG', 'OBP', 'SLG'],
      players: [{ name: 'J. Chourio', values: ['4', '1', '2', '1', '1', '0', '1', '.274', '.330', '.480'] }] }] },
    { team: 'LAD', sections: [{ name: 'Pitching', columns: ['IP', 'H', 'R', 'ER', 'BB', 'K', 'HR', 'PC-ST', 'ERA'],
      players: [{ name: 'B. Snell', values: ['5.1', '6', '2', '2', '1', '7', '1', '87-56', '3.45'] }] }] },
  ],
}

const figures = (line: { stats: { label: string; value: string }[] }) => line.stats.map(({ label, value }) => `${label} ${value}`)

describe('atBat', () => {
  it("lists the batter first, with the game from the box score and the season's home runs and RBI, then the pitcher's count, innings, strikeouts and ERA", () => {
    const [first, second] = atBat(game({}), details)
    expect([first.role, first.team, figures(first)]).toEqual(['At bat', 'MIL', ['Today 2-4', 'AVG .274', 'HR 21', 'RBI 78']])
    expect([second.role, second.team, figures(second)]).toEqual(['Pitching', 'LAD', ['PC 87', 'IP 5.1', 'K 7', 'ERA 3.45']])
  })

  it("falls back to the feed's summary and season average for a player not in the box score yet", () => {
    const [first, second] = atBat(game({}), emptyGameDetails)
    expect(figures(first)).toEqual(['Today 1-3', 'AVG .270', 'HR 21', 'RBI 78'])
    expect(figures(second)).toEqual(['Today 5.1 IP, 2 ER, 6 H, 1 BB'])
  })

  it('puts a player the feed gives no team on the side the half inning says', () => {
    const lines = atBat(game({ possession: 'LAD', batter: { ...batter, team: null }, pitcher: { ...pitcher, team: null } }), null)
    expect(lines.map((line) => line.team)).toEqual(['LAD', 'MIL'])
  })

  it('shows the pitcher alone when the feed names no batter, and nothing once the game is over', () => {
    expect(atBat(game({ batter: null }), details).map((line) => line.role)).toEqual(['Pitching'])
    expect(atBat(game({}, 'Final'), details)).toEqual([])
  })
})
