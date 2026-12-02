import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Game, GameStatus } from '../games/game'
import type { BoardClock } from '../live/boardClock'
import { useGamesOnGlobe } from './useGamesOnGlobe'
import { firstVisitSettings, type ViewerSettings } from './viewerSettings'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

// Noon, the browser's time, on Sunday 15 November 2026.
const now = new Date(2026, 10, 15, 12).getTime()
const minutes = 60_000

function game(id: string, status: GameStatus, startTime: number): Game {
  return {
    id, league: 'NFL', sport: 'Football', startTime: new Date(startTime).toISOString(), status, delayed: false, endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: 'HOM', fullName: 'Home', logoUrl: null, score: null, rank: null, record: null, conference: null },
      away: { abbreviation: 'AWY', fullName: 'Away', logoUrl: null, score: null, rank: null, record: null, conference: null },
    },
    clock: null, period: null, hot: false,
    venue: { name: null, city: null, region: null, country: null, latitude: 0, longitude: 0, timeZone: null, photo: null, court: null },
    streamLinks: [], note: null, situation: null, keyEvents: [], topEvent: false, scoreline: null, espnUrl: null, tv: null,
  }
}

const twelveLive = Array.from({ length: 12 }, (_, i) => game(`live-${i}`, 'Live', now - 60 * minutes))

let root: Root | undefined
// What the hook returned at each of the component's renders.
let renders: Game[][]

function Shown({ games, settings, clock }: { games: readonly Game[]; settings: ViewerSettings; clock: BoardClock | null }) {
  renders.push(useGamesOnGlobe(games, settings, clock))
  return null
}

async function show(games: readonly Game[], clock: BoardClock | null = null) {
  root ??= createRoot(document.createElement('div'))
  const mounted = root
  await act(() => mounted.render(createElement(Shown, { games, settings: firstVisitSettings, clock })))
}

const seconds = (count: number) => act(() => vi.advanceTimersByTimeAsync(count * 1000))
const ids = () => renders.at(-1)!.map((shown) => shown.id)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(now)
  renders = []
})

afterEach(async () => {
  await act(() => root?.unmount())
  root = undefined
  vi.useRealTimers()
})

describe('useGamesOnGlobe', () => {
  it('renders nothing over quiet seconds', async () => {
    await show([game('live', 'Live', now - 60 * minutes), game('kickoff', 'Upcoming', now + 180 * minutes)])
    const before = renders.length

    await seconds(30)

    expect(renders.length).toBe(before)
    expect(ids()).toEqual(['live', 'kickoff'])
  })

  it('shows a new score at once, and keeps the same list while its games are the same', async () => {
    const live = game('live', 'Live', now - 60 * minutes)
    await show([live])
    const first = renders.at(-1)
    await show([live])
    expect(renders.at(-1)).toBe(first)

    const scored: Game = { ...live, clock: '12:00' }
    await show([scored])

    expect(renders.at(-1)).toEqual([scored])
  })

  it('adds an Upcoming game once it comes within 30 minutes of its start, rendering once', async () => {
    await show([...twelveLive, game('kickoff', 'Upcoming', now + 31 * minutes)])
    await seconds(50)
    const before = renders.length
    expect(ids()).not.toContain('kickoff')

    await seconds(20)

    expect(ids()).toContain('kickoff')
    expect(renders.length).toBe(before + 1)
  })

  it('keeps up with a sped-up board clock', async () => {
    const clock: BoardClock = { at: new Date(now).toISOString(), reads: new Date(now).toISOString(), times: 60 }
    // An hour and a half off on the board: within 30 minutes after an hour of its time, a minute of real time.
    await show([...twelveLive, game('kickoff', 'Upcoming', now + 90 * minutes)], clock)
    await seconds(59)
    expect(ids()).not.toContain('kickoff')

    await seconds(2)

    expect(ids()).toContain('kickoff')
  })

  it("fills in the next day's games once the board's day turns", async () => {
    const midnight = new Date(2026, 10, 16).getTime()
    const clock: BoardClock = { at: new Date(now).toISOString(), reads: new Date(midnight - minutes / 2).toISOString(), times: 60 }
    await show([game('live', 'Live', now - 60 * minutes), game('tomorrow', 'Upcoming', midnight + 60 * minutes)], clock)
    expect(ids()).toEqual(['live'])

    await seconds(1)

    expect(ids()).toEqual(['live', 'tomorrow'])
  })

  it('works the games out at the time now when they change after a quiet spell', async () => {
    await show([...twelveLive])
    await seconds(10 * 60)

    await show([...twelveLive, game('kickoff', 'Upcoming', now + 35 * minutes)])

    expect(ids()).toContain('kickoff')
  })
})
