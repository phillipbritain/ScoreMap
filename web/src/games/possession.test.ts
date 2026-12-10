import { describe, expect, it } from 'vitest'
import type { GameSituation } from './game'
import { possessionOf } from './possession'

const situation: GameSituation = { lastPlay: null, downAndDistance: null, possession: 'KC', balls: null, strikes: null, outs: null, onFirst: false, onSecond: false, onThird: false, batter: null, pitcher: null }

describe('possessionOf', () => {
  it('names the side in possession of a Live game', () => {
    expect(possessionOf({ status: 'Live', situation })).toBe('KC')
  })

  it.each(['Upcoming', 'Final'] as const)('names none once a game is %s', (status) => {
    expect(possessionOf({ status, situation })).toBeNull()
  })

  it('names none when the situation has none', () => {
    expect(possessionOf({ status: 'Live', situation: null })).toBeNull()
    expect(possessionOf({ status: 'Live', situation: { ...situation, possession: null } })).toBeNull()
  })
})
