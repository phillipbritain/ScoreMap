import { describe, expect, it } from 'vitest'
import type { Game, GameStatus } from '../games/game'
import { detailTabs } from './detailTabs'

const sides = { kind: 'sides', home: {}, away: {} } as Game['contest']

const game = (sport: string, status: GameStatus = 'Live', parts: Partial<Game> = {}): Game =>
  ({ sport, status, contest: sides, scoreline: null, ...parts }) as Game

describe('detailTabs', () => {
  it.each([
    ['Football', ['Gamecast', 'Box Score', 'Play-by-Play', 'Team Stats', 'Watch']],
    ['Basketball', ['Gamecast', 'Box Score', 'Play-by-Play', 'Team Stats', 'Watch']],
    ['Hockey', ['Gamecast', 'Box Score', 'Play-by-Play', 'Team Stats', 'Watch']],
    ['Baseball', ['Gamecast', 'Box Score', 'Play-by-Play', 'Watch']],
    ['Soccer', ['Gamecast', 'Team Stats', 'Player Stats', 'Commentary', 'Watch']],
    ['Rugby', ['Summary', 'Match Stats', 'Player Stats', 'Lineups', 'Table', 'Watch']],
  ])("gives a %s game ESPN's tabs, trimmed", (sport, tabs) => {
    expect(detailTabs(game(sport))).toEqual(tabs)
    expect(detailTabs(game(sport, 'Final'))).toEqual(tabs)
  })

  it('gives a game not yet started its Gamecast and Watch; rugby its lineups and table too', () => {
    expect(detailTabs(game('Basketball', 'Upcoming'))).toEqual(['Gamecast', 'Watch'])
    expect(detailTabs(game('Rugby', 'Upcoming'))).toEqual(['Summary', 'Lineups', 'Table', 'Watch'])
  })

  it("keeps ScoreMap's own tabs in other sports", () => {
    expect(detailTabs(game('Cricket'))).toEqual(['Scoring', 'Stats', 'Watch'])
    expect(detailTabs(game('Tennis', 'Live', { scoreline: { sets: [] } as unknown as Game['scoreline'] }))).toEqual(['Score', 'Stats', 'Watch'])
    expect(detailTabs(game('Golf', 'Live', { contest: { kind: 'field', entries: [] } as unknown as Game['contest'] }))).toEqual(['Stats', 'Watch'])
  })
})
