import { describe, expect, it } from 'vitest'
import type { Game } from '../games/game'
import { tourGames } from '../welcomeTour/tourGames'
import { detailsRequest, eventReference, type PastDay } from './eventReference'

const tourGame = tourGames(Date.parse('2026-11-28T18:00:00Z'))[0]
const { tourPlay: _tourPlay, ...example } = tourGame
const game: Game = { ...example, id: '401', league: 'NFL', eventLinkId: 'nfl-401' }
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

  it('posts the facts a tour game details are made from, whatever the board', () => {
    const reference = eventReference(tourGame, { demo: true, pastDay, outsideBoard: true })
    expect(reference).toEqual({ kind: 'tour', game: tourGame })
    const request = detailsRequest(tourGame, reference)
    expect(request).toMatchObject({ url: '/api/tour-game-details', watchRefreshesFinal: false })
    expect(JSON.parse(request.body!)).toMatchObject({ id: tourGame.id, league: tourGame.league, status: tourGame.status })
  })

  it('keeps a tour game the same key as its facts change, so its details stay shown', () => {
    const later = { ...tourGame, note: 'Divisional round' }
    const before = detailsRequest(tourGame, { kind: 'tour', game: tourGame })
    const after = detailsRequest(later, { kind: 'tour', game: later })
    expect(after.body).not.toBe(before.body)
    expect(after.key).toBe(before.key)
  })
})
