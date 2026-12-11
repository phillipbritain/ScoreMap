import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Game } from '../games/game'
import {
  celebrationLength,
  memoryOpenEvents,
  noneCelebrated,
  sessionOpenEvents,
  startOpenEvent,
  withoutCelebrated,
  type FindEvent,
  type LinkedEvent,
  type OpenEventPast,
  type OpenEventState,
  type OpenEventStorage,
  type OpenEventSync,
} from './openEventLifecycle'

const link = 'nfl-401772938'
const match: Game = {
  id: '401772938', eventLinkId: link, league: 'NFL', sport: 'Football',
  startTime: '2026-10-03T02:00:00Z', status: 'Live', delayed: false, endTime: null,
  contest: {
    kind: 'sides',
    home: { abbreviation: 'KC', fullName: 'Kansas City Chiefs', logoUrl: null, score: '24', rank: null, record: null, conference: null },
    away: { abbreviation: 'BUF', fullName: 'Buffalo Bills', logoUrl: null, score: '17', rank: null, record: null, conference: null },
  },
  clock: null, period: null, hot: false,
  venue: { name: null, city: null, region: null, country: null, latitude: 39, longitude: -94, timeZone: null, photo: null, court: null },
  streamLinks: [], note: null, situation: null, keyEvents: [], topEvent: false, scoreline: null, espnUrl: null, tv: null,
}
const final: Game = { ...match, status: 'Final' }
const other: Game = { ...match, id: '401772939', eventLinkId: 'nfl-401772939' }
const matchDay = '2026-10-03'

const live: OpenEventPast = { showing: false, day: null, timeZone: 'UTC', games: null, failed: false }
const onDay = (day: string, games: Game[] | null = []): OpenEventPast => ({ showing: true, day, timeZone: 'UTC', games, failed: false })

function syncInput(over: Partial<OpenEventSync> = {}): OpenEventSync {
  const board = over.board !== undefined ? over.board : []
  return {
    board,
    past: live,
    shown: over.shown ?? (board ?? []),
    revealed: true,
    inTour: false,
    celebrates: true,
    ...over,
  }
}

function harness(options: {
  storage?: OpenEventStorage
  findEvent?: FindEvent
} = {}) {
  const storage = options.storage ?? memoryOpenEvents()
  const onPickDay = vi.fn<(day: string) => void>()
  const onCenter = vi.fn<(gameId: string) => void>()
  const onCelebrateStart = vi.fn<(game: Game) => void>()
  const onCelebratedLeave = vi.fn<(gameId: string) => void>()
  const findEvent = options.findEvent ?? vi.fn<FindEvent>(async () => null)
  const states: OpenEventState[] = []
  const lifecycle = startOpenEvent(
    { storage, findEvent, onPickDay, onCenter, onCelebrateStart, onCelebratedLeave },
    (state) => states.push(state),
  )
  return { lifecycle, storage, findEvent, onPickDay, onCenter, onCelebrateStart, onCelebratedLeave, states }
}

function stubSessionStorage() {
  const items = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  })
  return items
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe.each([
  ['in session storage', () => { stubSessionStorage(); return sessionOpenEvents }],
  ['in memory', () => memoryOpenEvents()],
])('open event storage %s', (_, makeStorage) => {
  it('opens nothing when no event panel was open', () => {
    expect(makeStorage().load()).toEqual({ id: null, reload: false, tab: undefined, status: undefined })
  })

  it('keeps the open event with its tab and its status as it opened, and forgets it once closed', () => {
    const kept = makeStorage()
    kept.remember(link, 'Live')
    kept.rememberTab(link, 'Watch')
    kept.remember(link, 'Final')
    expect(kept.load()).toMatchObject({ id: link, tab: 'Watch', status: 'Live' })

    kept.remember('nfl-2', 'Final')
    kept.rememberTab(link, 'Stats')
    expect(kept.load()).toMatchObject({ id: 'nfl-2', tab: undefined, status: 'Final' })

    kept.remember(null)
    expect(kept.load().id).toBeNull()
  })
})

describe('sessionStorage resilience', () => {
  it('opens nothing when the browser blocks storage', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => { throw new DOMException('The operation is insecure.', 'SecurityError') },
      setItem: () => { throw new DOMException('The operation is insecure.', 'SecurityError') },
      removeItem: () => {},
    })
    expect(() => sessionOpenEvents.remember(link, 'Live')).not.toThrow()
    expect(sessionOpenEvents.load().id).toBeNull()
  })
})

describe('open-event lifecycle', () => {
  it('waits for nothing when no event panel was open and remembers selections and tabs', () => {
    const { lifecycle, storage, onCenter, findEvent } = harness()
    lifecycle.sync(syncInput({ board: [match] }))
    expect(onCenter).not.toHaveBeenCalled()
    expect(findEvent).not.toHaveBeenCalled()
    expect(lifecycle.holdFor({ board: [match], past: live }).forced).toBeNull()

    lifecycle.open(match.id)
    lifecycle.sync(syncInput({ board: [match] }))
    expect(storage.load()).toMatchObject({ id: link, status: 'Live' })

    lifecycle.rememberTab(match, 'Watch')
    expect(storage.load()).toMatchObject({ id: link, tab: 'Watch' })

    lifecycle.close()
    lifecycle.sync(syncInput({ board: [match] }))
    expect(storage.load().id).toBeNull()
    lifecycle.stop()
  })

  it('brings back an event on the running game board on its saved tab, waits until shown before centering, and releases it on close', () => {
    const { lifecycle, onCenter } = harness({ storage: memoryOpenEvents({ id: link, status: 'Live', tab: 'Watch' }) })
    // Hidden league: on the board, not yet in shown.
    lifecycle.sync(syncInput({ board: [match], shown: [] }))
    expect(onCenter).not.toHaveBeenCalled()
    expect(lifecycle.holdFor({ board: [match], past: live }).forced).toBe(match)
    expect(lifecycle.state.initialTab(match.id)).toBe('Watch')

    // Once globeScreen includes the forced event in shown, onCenter fires.
    lifecycle.sync(syncInput({ board: [match], shown: [match] }))
    expect(onCenter).toHaveBeenCalledExactlyOnceWith(match.id)

    // Globe picks it; forced stays while panel is open, then releases on close.
    lifecycle.open(match.id)
    lifecycle.sync(syncInput({ board: [match], shown: [match] }))
    expect(lifecycle.holdFor({ board: [match], past: live }).forced).toBe(match)
    expect(lifecycle.state.initialTab(match.id)).toBe('Watch')

    lifecycle.close()
    lifecycle.sync(syncInput({ board: [match], shown: [match] }))
    expect(lifecycle.holdFor({ board: [match], past: live }).forced).toBeNull()
    lifecycle.stop()
  })

  it('waits for reveal and welcome tour before restoring', () => {
    const { lifecycle, onCenter } = harness({ storage: memoryOpenEvents({ id: link, status: 'Live' }) })
    lifecycle.sync(syncInput({ board: [match], revealed: false }))
    expect(onCenter).not.toHaveBeenCalled()
    lifecycle.sync(syncInput({ board: [match], inTour: true }))
    expect(onCenter).not.toHaveBeenCalled()
    lifecycle.sync(syncInput({ board: [match], revealed: true, inTour: false }))
    expect(onCenter).not.toHaveBeenCalled()
    lifecycle.sync(syncInput({ board: [match], revealed: true, inTour: false }))
    expect(onCenter).toHaveBeenCalledExactlyOnceWith(match.id)
    lifecycle.stop()
  })

  it('gives up an event that went Final since its panel opened, on the board or from lookup', async () => {
    const onBoard = harness({ storage: memoryOpenEvents({ id: link, status: 'Live' }) })
    onBoard.lifecycle.sync(syncInput({ board: [final] }))
    expect(onBoard.onCenter).not.toHaveBeenCalled()
    expect(onBoard.lifecycle.holdFor({ board: [final], past: live }).forced).toBeNull()
    onBoard.lifecycle.stop()

    const looked = harness({
      storage: memoryOpenEvents({ id: link, status: 'Live' }),
      findEvent: async () => final,
    })
    looked.lifecycle.sync(syncInput({ board: [] }))
    await vi.waitFor(() => expect(looked.lifecycle.holdFor({ board: [], past: live }).forced).toBeNull())
    expect(looked.onCenter).not.toHaveBeenCalled()
    looked.lifecycle.stop()
  })

  it('keeps an already-Final fallback from lookup until the board has it, then tracks the board copy', async () => {
    const { lifecycle, onCenter } = harness({
      storage: memoryOpenEvents({ id: link, status: 'Final' }),
      findEvent: async () => final,
    })
    lifecycle.sync(syncInput({ board: [] }))
    await vi.waitFor(() => expect(lifecycle.holdFor({ board: [], past: live }).forced).toBe(final))
    expect(lifecycle.state.outsideBoard(final.id)).toBe(true)

    lifecycle.sync(syncInput({ board: [], shown: [final] }))
    expect(onCenter).toHaveBeenCalledExactlyOnceWith(final.id)
    lifecycle.open(final.id)

    // Board catches up and replaces fallback.
    const boardCopy: Game = { ...final, note: 'From the board' }
    lifecycle.sync(syncInput({ board: [boardCopy], shown: [boardCopy] }))
    expect(lifecycle.holdFor({ board: [boardCopy], past: live }).forced).toBe(boardCopy)
    expect(lifecycle.state.outsideBoard(final.id)).toBe(false)

    // Once it leaves the board, it is no longer forced back.
    expect(lifecycle.holdFor({ board: [], past: live }).forced).toBeNull()
    lifecycle.stop()
  })

  it('reopens an older save with no status on the board, but not from lookup alone', async () => {
    const legacyStorage = (): OpenEventStorage => ({
      load: () => ({ id: link, reload: true, tab: undefined, status: undefined }),
      remember() {},
      rememberTab() {},
    })
    const onBoard = harness({ storage: legacyStorage() })
    onBoard.lifecycle.sync(syncInput({ board: [final] }))
    onBoard.lifecycle.sync(syncInput({ board: [final] }))
    expect(onBoard.onCenter).toHaveBeenCalledExactlyOnceWith(final.id)
    onBoard.lifecycle.stop()

    const looked = harness({ storage: legacyStorage(), findEvent: async () => final })
    looked.lifecycle.sync(syncInput({ board: [] }))
    await Promise.resolve()
    await Promise.resolve()
    expect(looked.onCenter).not.toHaveBeenCalled()
    expect(looked.lifecycle.holdFor({ board: [], past: live }).forced).toBeNull()
    looked.lifecycle.stop()
  })

  it('gives up Disrupted, missing, or failed event-link lookups', async () => {
    for (const answer of [
      async () => ({ status: 'Disrupted' } as LinkedEvent),
      async () => null,
      async () => { throw new Error('network') },
    ]) {
      const h = harness({ storage: memoryOpenEvents({ id: link, status: 'Live' }), findEvent: answer })
      h.lifecycle.sync(syncInput({ board: [] }))
      await Promise.resolve()
      await Promise.resolve()
      expect(h.onCenter).not.toHaveBeenCalled()
      expect(h.lifecycle.holdFor({ board: [], past: live }).forced).toBeNull()
      h.lifecycle.stop()
    }
  })

  it('aborts an in-flight lookup and drops a late answer once the viewer picks another event', async () => {
    let signal!: AbortSignal
    let resolve!: (value: LinkedEvent | null) => void
    const { lifecycle, onCenter } = harness({
      storage: memoryOpenEvents({ id: link, status: 'Final' }),
      findEvent: (_id, s) => {
        signal = s
        return new Promise((done) => { resolve = done })
      },
    })
    lifecycle.sync(syncInput({ board: [other], shown: [other] }))
    expect(signal.aborted).toBe(false)

    lifecycle.open(other.id)
    expect(signal.aborted).toBe(true)
    resolve(final)
    await Promise.resolve()
    await Promise.resolve()
    lifecycle.sync(syncInput({ board: [other], shown: [other] }))
    expect(lifecycle.state.selectedGameId).toBe(other.id)
    expect(lifecycle.holdFor({ board: [other], past: live }).forced).toBeNull()
    expect(onCenter).not.toHaveBeenCalled()
    lifecycle.stop()
  })

  it('restores a Final event on its Past events day and rejects wrong day or non-Final', async () => {
    const { lifecycle, onCenter, onPickDay } = harness({
      storage: memoryOpenEvents({ id: link, status: 'Final' }),
      findEvent: async () => final,
    })
    // Wait while past day is still loading.
    lifecycle.sync(syncInput({ board: [final], past: onDay(matchDay, null), shown: [] }))
    expect(onCenter).not.toHaveBeenCalled()

    // Past day loads empty: triggers event-link lookup.
    lifecycle.sync(syncInput({ board: [final], past: onDay(matchDay, []), shown: [] }))
    await vi.waitFor(() => expect(lifecycle.holdFor({ board: [final], past: onDay(matchDay, []) }).forced).toBe(final))
    lifecycle.sync(syncInput({ board: [final], past: onDay(matchDay, []), shown: [final] }))
    expect(onCenter).toHaveBeenCalledExactlyOnceWith(final.id)
    expect(onPickDay).not.toHaveBeenCalled()

    // Wrong day rejects the event.
    const wrongDay = harness({
      storage: memoryOpenEvents({ id: link, status: 'Final' }),
      findEvent: async () => final,
    })
    wrongDay.lifecycle.sync(syncInput({ board: [], past: onDay('2026-10-01', []), shown: [] }))
    await Promise.resolve()
    await Promise.resolve()
    expect(wrongDay.lifecycle.holdFor({ board: [], past: onDay('2026-10-01', []) }).forced).toBeNull()
    wrongDay.lifecycle.stop()
    lifecycle.stop()
  })

  it('celebrates an event that finishes while open, removes it after celebrationLength, and cancels if closed early', () => {
    vi.useFakeTimers()
    const { lifecycle, onCelebrateStart, onCelebratedLeave } = harness()
    lifecycle.sync(syncInput({ board: [match, other], shown: [match, other] }))
    lifecycle.open(match.id)
    lifecycle.sync(syncInput({ board: [match, other], shown: [match, other] }))
    expect(onCelebrateStart).not.toHaveBeenCalled()

    // Event finishes while its panel is open.
    lifecycle.sync(syncInput({ board: [final, other], shown: [final, other] }))
    expect(onCelebrateStart).toHaveBeenCalledExactlyOnceWith(final)
    expect(lifecycle.state.celebrated).toEqual(noneCelebrated)

    // Still present until celebrationLength elapses.
    vi.advanceTimersByTime(celebrationLength - 1)
    expect(onCelebratedLeave).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(onCelebratedLeave).toHaveBeenCalledExactlyOnceWith(final.id)
    expect(lifecycle.state.celebrated.has(final.id)).toBe(true)
    expect(withoutCelebrated([final, other], lifecycle.state.celebrated).map((g) => g.id)).toEqual([other.id])

    // Closing early cancels celebration for a second event.
    const secondLive: Game = { ...other, status: 'Live' }
    const secondFinal: Game = { ...other, status: 'Final' }
    lifecycle.open(secondLive.id)
    lifecycle.sync(syncInput({ board: [secondLive], shown: [secondLive] }))
    lifecycle.sync(syncInput({ board: [secondFinal], shown: [secondFinal] }))
    lifecycle.close()
    lifecycle.sync(syncInput({ board: [secondFinal], shown: [secondFinal] }))
    vi.advanceTimersByTime(celebrationLength)
    expect(lifecycle.state.celebrated.has(secondFinal.id)).toBe(false)
    lifecycle.stop()
  })

  it('does not celebrate an event already Final when opened, or on Past events', () => {
    vi.useFakeTimers()
    const { lifecycle, onCelebrateStart } = harness()
    lifecycle.open(final.id)
    lifecycle.sync(syncInput({ board: [final], shown: [final] }))
    expect(onCelebrateStart).not.toHaveBeenCalled()

    lifecycle.open(match.id)
    lifecycle.sync(syncInput({ board: [match], shown: [match], celebrates: false }))
    lifecycle.sync(syncInput({ board: [final], shown: [final], celebrates: false }))
    expect(onCelebrateStart).not.toHaveBeenCalled()
    lifecycle.stop()
  })

  it('forgets saved open event and cancels restoration on forget() and changeFeed()', () => {
    const storage = memoryOpenEvents({ id: link, status: 'Live' })
    const { lifecycle } = harness({ storage })
    const switched = vi.fn()
    lifecycle.changeFeed(switched)
    expect(switched).toHaveBeenCalledOnce()
    expect(lifecycle.state.selectedGameId).toBeNull()

    lifecycle.forget()
    expect(storage.load().id).toBeNull()
    lifecycle.stop()
  })
})
