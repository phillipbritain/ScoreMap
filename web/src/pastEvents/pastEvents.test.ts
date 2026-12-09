import { describe, expect, it } from 'vitest'
import type { Game, GameStatus } from '../games/game'
import { firstVisitSettings } from '../settings/viewerSettings'
import {
  addDays,
  addressWithPastDay,
  dayIn,
  dayName,
  isDay,
  linkedPastDay,
  noPastEventsMessage,
  pastDayLabel,
  shownPastEvents,
  withBoardFinals,
} from './pastEvents'

function game(id: string, startTime: string, status: GameStatus = 'Final', league = 'NFL', topEvent = false): Game {
  return {
    id,
    league,
    sport: 'Football',
    startTime,
    status,
    delayed: false,
    endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: 'HOM', fullName: 'Home', logoUrl: null, score: '24', rank: null, record: null, conference: null },
      away: { abbreviation: 'AWY', fullName: 'Away', logoUrl: null, score: '17', rank: null, record: null, conference: null },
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

describe('dayIn', () => {
  it("puts a 10 PM Eastern start on that day in New York and the next in London", () => {
    const start = Date.parse('2026-11-29T03:00:00Z')

    expect(dayIn(start, 'America/New_York')).toBe('2026-11-28')
    expect(dayIn(start, 'Europe/London')).toBe('2026-11-29')
  })
})

describe('addDays', () => {
  it('steps across a month, a year and a clock change', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2026-11-01', -1)).toBe('2026-10-31')
  })
})

describe('isDay', () => {
  it('takes a real calendar day only', () => {
    expect(isDay('2026-11-28')).toBe(true)
    expect(isDay('2026-02-30')).toBe(false)
    expect(isDay('2026-11-28T00:00')).toBe(false)
    expect(isDay('yesterday')).toBe(false)
  })
})

describe('linkedPastDay', () => {
  it("opens the link's day, or live for a plain link or one whose day can't be read", () => {
    expect(linkedPastDay('?past=2026-11-28', '2026-11-30')).toBe('2026-11-28')
    expect(linkedPastDay('?demo&past=2026-11-28', '2026-11-30')).toBe('2026-11-28')
    expect(linkedPastDay('', '2026-11-30')).toBeNull()
    expect(linkedPastDay('?past=soon', '2026-11-30')).toBeNull()
  })

  it('opens today for a day still to come', () => {
    expect(linkedPastDay('?past=2026-12-25', '2026-11-30')).toBe('2026-11-30')
  })
})

describe('addressWithPastDay', () => {
  it('puts the day in the link, keeping the rest, and takes it out for live', () => {
    const withDay = addressWithPastDay('https://scoremap.test/?demo#x', '2026-11-28')

    expect(withDay).toBe('https://scoremap.test/?demo=&past=2026-11-28#x')
    expect(addressWithPastDay(withDay, null)).toBe('https://scoremap.test/?demo=#x')
  })
})

describe('withBoardFinals', () => {
  it("joins today's events with each of the board's as it turns Final, the board's being newer", () => {
    const fetched = [game('earlier', '2026-11-30T13:00:00Z'), game('just-now', '2026-11-30T15:00:00Z')]
    const board = [
      game('just-now', '2026-11-30T15:00:00Z', 'Final', 'NFL', true),
      game('newly', '2026-11-30T16:00:00Z'),
      game('playing', '2026-11-30T17:00:00Z', 'Live'),
      game('started-yesterday', '2026-11-30T03:00:00Z'),
    ]

    const joined = withBoardFinals(fetched, board, '2026-11-30', 'America/New_York')

    expect(joined.map((g) => g.id)).toEqual(['earlier', 'just-now', 'newly'])
    expect(joined.find((g) => g.id === 'just-now')?.topEvent).toBe(true)
  })
})

describe('shownPastEvents', () => {
  it('keeps to the leagues picked, whatever Top Events and "Show upcoming and recently finished events" say', () => {
    const settings = { ...firstVisitSettings, hiddenLeagues: ['NBA'], topEventsOnly: true, onlyLiveEvents: true }
    const games = [game('nfl', '2026-11-30T13:00:00Z'), game('nba', '2026-11-30T13:00:00Z', 'Final', 'NBA')]

    expect(shownPastEvents(games, settings).map((g) => g.id)).toEqual(['nfl'])
  })
})

describe('noPastEventsMessage', () => {
  const final = [game('nfl', '2026-11-28T13:00:00Z')]

  it('says nothing while the day is on its way or has events showing', () => {
    expect(noPastEventsMessage(null, [], '2026-11-28', '2026-11-30', false)).toBeNull()
    expect(noPastEventsMessage(final, final, '2026-11-28', '2026-11-30', false)).toBeNull()
  })

  it('says the day had no Final events, or that the settings hide them', () => {
    expect(noPastEventsMessage([], [], '2026-11-28', '2026-11-30', false, 'en-US')).toBe('No Final events on Sat, Nov 28.')
    // A day from the calendar, before the When choices' own, by its date.
    expect(noPastEventsMessage([], [], '2026-10-12', '2026-11-30', false, 'en-US')).toBe('No Final events on 10/12/2026.')
    expect(noPastEventsMessage(final, [], '2026-11-28', '2026-11-30', false)).toBe('No events match your settings.')
  })

  it("says when they couldn't be loaded", () => {
    expect(noPastEventsMessage(null, [], '2026-11-28', '2026-11-30', true)).toMatch(/couldn't be loaded/)
  })
})

describe('the label of what shows', () => {
  const today = '2026-11-30'

  it('is none while live', () => {
    expect(pastDayLabel({ showing: false, day: null, today })).toBeNull()
  })

  it("name today's Past events as Final", () => {
    expect(pastDayLabel({ showing: true, day: today, today })).toBe('Today, Final')
  })

  it('name an earlier day', () => {
    const day = '2026-11-28'
    expect(pastDayLabel({ showing: true, day, today })).toBe(dayName(day))
  })

  it("name a day before the When choices' own, picked from the calendar, by its date", () => {
    // The choices' earliest is six days before today.
    expect(pastDayLabel({ showing: true, day: '2026-11-24', today })).toBe(dayName('2026-11-24'))
    expect(pastDayLabel({ showing: true, day: '2026-11-23', today })).toBe('11/23/2026')
    expect(pastDayLabel({ showing: true, day: '2025-01-05', today })).toBe('01/05/2025')
  })
})
