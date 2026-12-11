import { describe, expect, it } from 'vitest'
import type { Game } from '../games/game'
import { detailsRequest, eventReference, type PastDay } from './eventReference'

const game: Game = {
  id: '401',
  league: 'NFL',
  sport: 'Football',
  startTime: '2026-11-28T18:00:00Z',
  status: 'Live',
  delayed: false,
  endTime: null,
  contest: {
    kind: 'sides',
    home: { abbreviation: 'PIT', fullName: 'Pittsburgh Steelers', logoUrl: null, score: '13', rank: null, record: null, conference: null },
    away: { abbreviation: 'BAL', fullName: 'Baltimore Ravens', logoUrl: null, score: '17', rank: null, record: null, conference: null },
  },
  clock: 'Q3 6:12',
  period: 3,
  hot: false,
  venue: { name: 'Acrisure Stadium', city: 'Pittsburgh', region: 'Pennsylvania', country: 'USA', latitude: 40.4468, longitude: -80.0158, timeZone: 'America/New_York', photo: null, court: null },
  streamLinks: [],
  note: null,
  situation: null,
  keyEvents: [],
  topEvent: true,
  scoreline: null,
  espnUrl: null,
  tv: null,
  eventLinkId: 'nfl-401',
}
const pastDay: PastDay = { day: '2026-11-28', timeZone: 'Europe/London' }

const requestFor = (reference: Parameters<typeof eventReference>[1], on: Game = game) => detailsRequest(on, eventReference(on, reference))
const query = (url: string) => Object.fromEntries(new URL(url, 'https://scoremap.test').searchParams)

describe('detailsRequest', () => {
  it('asks the live board for an event on it by its id', () => {
    const request = requestFor({ demo: false, pastDay: null, outsideBoard: false })
    expect(request).toMatchObject({ url: '/api/game-details?id=401&league=NFL', body: null, watchRefreshesFinal: true })
  })

  it('asks the demo board for a demo event, whose Final details do not refresh', () => {
    const request = requestFor({ demo: true, pastDay: null, outsideBoard: false })
    expect(request).toMatchObject({ url: '/api/game-details?id=401&league=NFL&demo=true', body: null, watchRefreshesFinal: false })
  })

  it('asks among a day of Past events for one of them', () => {
    const request = requestFor({ demo: false, pastDay, outsideBoard: false })
    expect(query(request.url)).toEqual({ id: '401', league: 'NFL', day: '2026-11-28', timeZone: 'Europe/London' })
  })

  it('sends the event link of an event shown outside the board, on its day and board', () => {
    const request = requestFor({ demo: true, pastDay, outsideBoard: true })
    expect(request.url).toBe('/api/game-details?id=401&league=NFL&eventLink=nfl-401&demo=true&day=2026-11-28&timeZone=Europe%2FLondon')
  })

  it('sends no event link for an event outside the board without one', () => {
    const { eventLinkId: _eventLinkId, ...unlinked } = game
    expect(query(requestFor({ demo: false, pastDay: null, outsideBoard: true }, unlinked).url)).toEqual({ id: '401', league: 'NFL' })
  })
})
