import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Game, GameStatus } from '../games/game'
import type { BoardClock } from '../live/boardClock'
import {
  retryMs,
  startPastEvents,
  todayRefreshMs,
  todayTickMs,
  type FetchPastEvents,
  type PastEventsAddress,
  type PastEventsState,
} from './pastEventsLifecycle'

const timeZone = 'America/New_York'
const flush = () => Promise.resolve().then(() => Promise.resolve())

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

function fakeAddress(initial = 'https://scoremap.test/') {
  let current = initial
  const history: string[] = []
  const address: PastEventsAddress = {
    href: () => current,
    replace: (href) => {
      current = href
      history.push(href)
    },
  }
  return { address, href: () => current, history }
}

interface PendingFetch {
  day: string
  demo: boolean
  timeZone: string
  signal: AbortSignal
  resolve: (games: Game[]) => Promise<void>
  reject: (error?: Error) => Promise<void>
}

function fakeFetcher() {
  const requests: PendingFetch[] = []
  const fetch: FetchPastEvents = (day, demo, tz, signal) =>
    new Promise<Game[]>((res, rej) => {
      requests.push({
        day,
        demo,
        timeZone: tz,
        signal,
        resolve: async (games) => {
          res(games)
          await flush()
        },
        reject: async (error = new Error('network error')) => {
          rej(error)
          await flush()
        },
      })
    })
  return { fetch, requests }
}

describe('pastEventsLifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // 2026-11-30 15:00 EST (20:00 UTC)
    vi.setSystemTime(Date.parse('2026-11-30T20:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts live on a plain link, picks a day with one fetch, and keeps the address in step', async () => {
    const { address, href } = fakeAddress('https://scoremap.test/?demo=true#top')
    const { fetch, requests } = fakeFetcher()
    const seen: PastEventsState[] = []

    const past = startPastEvents({ demo: true, fetch, address, timeZone }, (s) => seen.push(s))

    expect(past.state).toEqual({
      showing: false,
      day: null,
      today: '2026-11-30',
      games: null,
      failed: false,
      timeZone,
    })
    expect(requests).toHaveLength(0)

    past.pick('2026-11-28')
    expect(requests).toHaveLength(1)
    expect(requests[0].day).toBe('2026-11-28')
    expect(requests[0].demo).toBe(true)
    expect(href()).toBe('https://scoremap.test/?demo=true&past=2026-11-28#top')
    expect(past.state.showing).toBe(true)
    expect(past.state.games).toBeNull()

    // Picking the same day again does not fetch a second time.
    past.pick('2026-11-28')
    expect(requests).toHaveLength(1)

    const fetched = [game('g1', '2026-11-28T18:00:00Z')]
    await requests[0].resolve(fetched)
    expect(past.state.games).toEqual(fetched)
    expect(past.state.failed).toBe(false)

    past.close()
    expect(past.state.showing).toBe(false)
    expect(past.state.day).toBeNull()
    expect(past.state.games).toBeNull()
    expect(href()).toBe('https://scoremap.test/?demo=true#top')

    past.stop()
  })

  it('opens on the linked day and clamps a future day to today', async () => {
    const { address, href } = fakeAddress('https://scoremap.test/?past=2026-12-25')
    const { fetch, requests } = fakeFetcher()

    const past = startPastEvents({ demo: false, fetch, address, timeZone }, () => {})

    expect(past.state.showing).toBe(true)
    expect(past.state.day).toBe('2026-11-30')
    expect(href()).toBe('https://scoremap.test/?past=2026-11-30')
    expect(requests).toHaveLength(1)
    expect(requests[0].day).toBe('2026-11-30')

    past.stop()
  })

  it('cancels an older request when a newer day is picked and ignores its late result', async () => {
    const { address } = fakeAddress()
    const { fetch, requests } = fakeFetcher()

    const past = startPastEvents({ demo: false, fetch, address, timeZone }, () => {})
    past.pick('2026-11-28')
    past.pick('2026-11-29')

    expect(requests).toHaveLength(2)
    expect(requests[0].signal.aborted).toBe(true)
    expect(requests[1].signal.aborted).toBe(false)

    const stale = [game('stale', '2026-11-28T18:00:00Z')]
    await requests[0].resolve(stale)
    expect(past.state.day).toBe('2026-11-29')
    expect(past.state.games).toBeNull()

    const fresh = [game('fresh', '2026-11-29T18:00:00Z')]
    await requests[1].resolve(fresh)
    expect(past.state.games).toEqual(fresh)

    past.stop()
  })

  it('refreshes today and yesterday every 5 minutes, but does not refresh older days', async () => {
    const { address } = fakeAddress()
    const { fetch, requests } = fakeFetcher()

    const past = startPastEvents({ demo: false, fetch, address, timeZone }, () => {})

    // Today refreshes after 5 minutes.
    past.pick('2026-11-30')
    await requests[0].resolve([game('a', '2026-11-30T15:00:00Z')])
    vi.advanceTimersByTime(todayRefreshMs - 1)
    expect(requests).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(requests).toHaveLength(2)
    await requests[1].resolve([game('a', '2026-11-30T15:00:00Z')])

    // Yesterday also refreshes after 5 minutes.
    past.pick('2026-11-29')
    await requests[2].resolve([game('b', '2026-11-29T15:00:00Z')])
    vi.advanceTimersByTime(todayRefreshMs)
    expect(requests).toHaveLength(4)
    await requests[3].resolve([game('b', '2026-11-29T15:00:00Z')])

    // An older day does not refresh on a timer.
    past.pick('2026-11-27')
    await requests[4].resolve([game('c', '2026-11-27T15:00:00Z')])
    vi.advanceTimersByTime(todayRefreshMs * 3)
    expect(requests).toHaveLength(5)

    past.stop()
  })

  it('retries 30 seconds after a failure and keeps previous games for that day until the retry succeeds', async () => {
    const { address } = fakeAddress()
    const { fetch, requests } = fakeFetcher()

    const past = startPastEvents({ demo: false, fetch, address, timeZone }, () => {})
    past.pick('2026-11-30')
    const initial = [game('a', '2026-11-30T15:00:00Z')]
    await requests[0].resolve(initial)

    // 5-minute refresh fails: keeps existing games and marks failed, then retries in 30s.
    vi.advanceTimersByTime(todayRefreshMs)
    expect(requests).toHaveLength(2)
    await requests[1].reject()
    expect(past.state.failed).toBe(true)
    expect(past.state.games).toEqual(initial)

    vi.advanceTimersByTime(retryMs - 1)
    expect(requests).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(requests).toHaveLength(3)

    const recovered = [game('a', '2026-11-30T15:00:00Z'), game('b', '2026-11-30T17:00:00Z')]
    await requests[2].resolve(recovered)
    expect(past.state.failed).toBe(false)
    expect(past.state.games).toEqual(recovered)

    past.stop()
  })

  it('rolls over today at midnight on the board clock and refetches when the board clock is replaced', async () => {
    // 2026-11-30 23:59:30 EST (2026-12-01 04:59:30 UTC)
    vi.setSystemTime(Date.parse('2026-12-01T04:59:30Z'))
    const { address } = fakeAddress()
    const { fetch, requests } = fakeFetcher()
    const clock: BoardClock = { at: '2026-12-01T04:59:30Z', reads: '2026-12-01T04:59:30Z', times: 1 }

    const past = startPastEvents({ demo: false, fetch, address, timeZone, boardClock: clock }, () => {})
    expect(past.state.today).toBe('2026-11-30')

    // Advance 1 minute past midnight EST.
    vi.advanceTimersByTime(todayTickMs)
    expect(past.state.today).toBe('2026-12-01')

    // Switching to another scenario's board clock refetches the open day and updates today.
    past.pick('2026-12-01')
    expect(requests).toHaveLength(1)
    const nextClock: BoardClock = { at: new Date(Date.now()).toISOString(), reads: '2026-10-15T16:00:00Z', times: 1 }
    past.updateBoard(null, nextClock)
    expect(past.state.today).toBe('2026-10-15')
    expect(requests).toHaveLength(2)
    expect(requests[0].signal.aborted).toBe(true)

    past.stop()
  })

  it('keeps board Finals past the board Final window until a fetch of that day has them', async () => {
    const { address } = fakeAddress()
    const { fetch, requests } = fakeFetcher()

    const past = startPastEvents({ demo: false, fetch, address, timeZone }, () => {})
    past.pick('2026-11-30')
    await requests[0].resolve([game('earlier', '2026-11-30T13:00:00Z')])

    // A game turns Final on the running game board.
    const newlyFinal = game('just-finished', '2026-11-30T16:00:00Z', 'Final', 'NFL', true)
    past.updateBoard([newlyFinal, game('live', '2026-11-30T17:00:00Z', 'Live')], null)
    expect(past.state.games?.map((g) => g.id)).toEqual(['earlier', 'just-finished'])

    // 5 minutes later, the running game board drops the Final game, but Past events still keeps it.
    past.updateBoard([game('live', '2026-11-30T17:00:00Z', 'Live')], null)
    expect(past.state.games?.map((g) => g.id)).toEqual(['earlier', 'just-finished'])

    past.stop()
  })
})
