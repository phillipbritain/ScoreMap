import { describe, expect, it } from 'vitest'
import type { Game, GameSituation, GameTeam } from '../games/game'
import type { GameDetails, GameDrive } from './gameDetails'
import { currentDrive, downAfter, situationParts, toGo, yardsFromOwnGoal } from './situationParts'

const team = (abbreviation: string) => ({ abbreviation }) as GameTeam

const situation = (parts: Partial<GameSituation>): GameSituation => ({
  lastPlay: null, downAndDistance: null, possession: null, balls: null, strikes: null, outs: null,
  onFirst: false, onSecond: false, onThird: false, batter: null, pitcher: null, ...parts,
})

const game = (parts: Partial<Game>): Game => ({
  status: 'Live', sport: 'Football', situation: null,
  contest: { kind: 'sides', home: team('KC'), away: team('BUF') },
  ...parts,
}) as Game

const drive = (parts: Partial<GameDrive>): GameDrive => ({
  team: 'KC', outcome: null, scored: false, plays: 3, yards: 20, duration: '1:30', start: 'KC 25', end: 'KC 45', playByPlay: [], ...parts,
})

describe('situationParts', () => {
  it("splits football's down and distance from its spot, with the team that has the ball", () => {
    const parts = situationParts(game({ situation: situation({ downAndDistance: '3rd & 7 at DEN 34', possession: 'KC' }) }))
    expect(parts).toEqual({ kind: 'football', team: team('KC'), down: '3rd & 7', spot: 'DEN 34' })
  })

  it("reads baseball's count, outs and bases", () => {
    const parts = situationParts(game({ sport: 'Baseball', situation: situation({ balls: 2, strikes: 1, outs: null, onSecond: true }) }))
    expect(parts).toEqual({ kind: 'baseball', balls: 2, strikes: 1, outs: 0, bases: [false, true, false] })
  })

  it('has none once the game is over', () => {
    expect(situationParts(game({ status: 'Final', situation: situation({ downAndDistance: '1st & 10 at KC 25' }) }))).toBeNull()
  })
})

describe('currentDrive', () => {
  const details = (drives: GameDrive[]) => ({ drives }) as GameDetails

  it("is a Live football game's last drive while it's under way", () => {
    expect(currentDrive(game({}), details([drive({ outcome: 'Punt' }), drive({})]))).toEqual(drive({}))
  })

  it('is none between drives', () => {
    expect(currentDrive(game({}), details([drive({ outcome: 'Touchdown' })]))).toBeNull()
  })
})

describe('yardsFromOwnGoal', () => {
  it("counts the driving team's own half up from its goal line and the other's down from 100", () => {
    expect(yardsFromOwnGoal('KC 30', 'KC')).toBe(30)
    expect(yardsFromOwnGoal('BUF 30', 'KC')).toBe(70)
    expect(yardsFromOwnGoal('50', 'KC')).toBe(50)
    expect(yardsFromOwnGoal('somewhere', 'KC')).toBeNull()
  })
})

describe('toGo', () => {
  it('reads the yards to go, none to the goal line', () => {
    expect(toGo('3rd & 7')).toBe(7)
    expect(toGo('1st & Goal')).toBeNull()
  })
})

describe('downAfter', () => {
  it('moves to the next down, the distance less what was gained', () => {
    expect(downAfter('1st & 10 at KC 25', 4, 29)).toBe('2nd & 6')
  })

  it('is a first down once the line is gained, first and goal inside the 10', () => {
    expect(downAfter('3rd & 2 at KC 40', 5, 45)).toBe('1st & 10')
    expect(downAfter('2nd & 5 at BUF 15', 7, 92)).toBe('1st & Goal')
  })

  it('is none after a 4th down short of the line', () => {
    expect(downAfter('4th & 3 at BUF 40', 1, 61)).toBeNull()
  })
})
