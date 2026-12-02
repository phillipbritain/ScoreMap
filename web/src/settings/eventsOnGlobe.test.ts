import { describe, expect, it } from 'vitest'
import { noneCelebrated } from '../celebration/celebrated'
import type { Game, GameStatus } from '../games/game'
import { eventsOnGlobe, shownMessage, type GlobeSources } from './eventsOnGlobe'
import { firstVisitSettings } from './viewerSettings'

function game(id: string, status: GameStatus = 'Live', league = 'NFL'): Game {
  return {
    id,
    league,
    sport: 'Football',
    startTime: '2026-11-28T17:00:00+00:00',
    status,
    delayed: false,
    endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: 'HOM', fullName: 'Home', logoUrl: null, score: null, rank: null, record: null, conference: null },
      away: { abbreviation: 'AWY', fullName: 'Away', logoUrl: null, score: null, rank: null, record: null, conference: null },
    },
    clock: null,
    period: null,
    hot: false,
    venue: { name: null, city: null, region: null, country: null, latitude: 0, longitude: 0, timeZone: null, photo: null, court: null },
    streamLinks: [],
    note: null,
    topEvent: false,
    scoreline: null,
    espnUrl: null,
    tv: null,
    situation: null,
    keyEvents: [],
  }
}

const live = { showing: false, games: null, failed: false, day: null, today: '2026-11-28' }

function sources(change: Partial<GlobeSources> = {}): GlobeSources {
  return {
    board: [],
    celebrated: noneCelebrated,
    onGlobe: [],
    past: live,
    waitingForGames: false,
    forced: null,
    settings: firstVisitSettings,
    ...change,
  }
}

describe('eventsOnGlobe', () => {
  it('has no events yet, and no message, before the first snapshot', () => {
    expect(eventsOnGlobe(sources({ board: null }))).toEqual({ games: null, message: null })
  })

  it('tells an empty board apart from no snapshot yet', () => {
    expect(eventsOnGlobe(sources({ board: [] }))).toEqual({ games: [], message: 'No events right now.' })
  })

  it("shows the board's events on the globe, fill-in events included", () => {
    const a = game('a')
    const fillIn = game('b', 'Upcoming')
    expect(eventsOnGlobe(sources({ board: [a, fillIn], onGlobe: [a, fillIn] }))).toEqual({ games: [a, fillIn], message: null })
  })

  it('leaves a celebrated event out, and counts the board without it', () => {
    const a = game('a', 'Final')
    const events = eventsOnGlobe(sources({ board: [a], celebrated: new Set(['a']), onGlobe: [a] }))
    expect(events).toEqual({ games: [], message: 'No events right now.' })
  })

  it('waits for Past events until the globe is ready, then shows an empty globe', () => {
    const past = { ...live, showing: true, day: '2026-11-27' }
    expect(eventsOnGlobe(sources({ past, waitingForGames: true })).games).toBeNull()
    expect(eventsOnGlobe(sources({ past })).games).toEqual([])
  })

  it("says when Past events couldn't be loaded, with an empty globe even before it's ready", () => {
    const past = { ...live, showing: true, day: '2026-11-27', failed: true }
    const events = eventsOnGlobe(sources({ past, waitingForGames: true }))
    expect(events.games).toEqual([])
    expect(events.message).toMatch(/couldn't be loaded/)
  })

  it("shows Past events under the viewer's settings, not the board's", () => {
    const nfl = game('nfl', 'Final')
    const nba = game('nba', 'Final', 'NBA')
    const past = { ...live, showing: true, day: '2026-11-27', games: [nfl, nba] }
    const settings = { ...firstVisitSettings, hiddenLeagues: ['NBA'] }
    expect(eventsOnGlobe(sources({ board: [game('live')], onGlobe: [game('live')], past, settings }))).toEqual({ games: [nfl], message: null })
  })

  it('adds the forced event once, with no message', () => {
    const forced = game('forced', 'Final')
    expect(eventsOnGlobe(sources({ forced }))).toEqual({ games: [forced], message: null })
    expect(eventsOnGlobe(sources({ board: null, forced }))).toEqual({ games: [forced], message: null })
    const onGlobe = [game('a'), forced]
    expect(eventsOnGlobe(sources({ board: onGlobe, onGlobe, forced })).games).toBe(onGlobe)
  })
})

describe('shownMessage', () => {
  it('shows the message once revealed, but not during the welcome tour', () => {
    expect(shownMessage('No events right now.', true, false)).toBe('No events right now.')
    expect(shownMessage('No events right now.', false, false)).toBeNull()
    expect(shownMessage('No events right now.', true, true)).toBeNull()
  })
})
