import type { Game } from '../games/game'
import { boardTime, type BoardClock } from '../live/boardClock'
import { addDays, addressWithPastDay, dayIn, linkedPastDay, withBoardFinals } from './pastEvents'

/**
 * How often, in real time, today's or yesterday's Past events are fetched again while shown (yesterday's late
 * events can still be finishing just after midnight), as the server keeps those days' that long.
 */
export const todayRefreshMs = 5 * 60_000

/** How soon, in real time, a day whose events couldn't be fetched is tried again. */
export const retryMs = 30_000

/** How often, in real time, today is worked out again, so it moves on at midnight on the board's clock. */
export const todayTickMs = 60_000

const noGames: readonly Game[] = []

function sameGames(a: readonly Game[] | null, b: readonly Game[] | null): boolean {
  if (a === b) return true
  if (a === null || b === null) return false
  return a.length === b.length && a.every((game, i) => game === b[i])
}

/** Where the page's address is read and kept in step with the day of Past events. */
export interface PastEventsAddress {
  href(): string
  replace(href: string): void
}

/** Fetches one day's Past events from the server: the running game board's, or a demo's (ADR-0019). */
export type FetchPastEvents = (day: string, demo: boolean, timeZone: string, signal: AbortSignal) => Promise<Game[]>

/** The state of Past events, as the app shows them. */
export interface PastEventsState {
  /** Whether the globe shows Past events rather than the running game board. */
  showing: boolean
  /** The day shown, as "2026-11-28"; null on the running game board. */
  day: string | null
  /** Today on the board's clock, in the viewer's time zone: the latest day that can be picked. */
  today: string
  /** The day's events, a recent day's joined by the board's as they turn Final; null while on their way. */
  games: Game[] | null
  /** Whether the day's events couldn't be fetched (tried again shortly). */
  failed: boolean
  /** The viewer's time zone, which the server takes the day in. */
  timeZone: string
}

export interface PastEventsOptions {
  demo: boolean
  fetch: FetchPastEvents
  address: PastEventsAddress
  /** The viewer's time zone, which their days are in (Intl.DateTimeFormat().resolvedOptions().timeZone in the app). */
  timeZone: string
  /** The wall clock in ms since the epoch (Date.now in the app). */
  now?: () => number
  /** Initial running game board events, if already received. */
  boardGames?: readonly Game[] | null
  /** Initial game board clock, if already received. */
  boardClock?: BoardClock | null
}

export interface PastEventsLifecycle {
  readonly state: PastEventsState
  /** Shows Past events for `day`. */
  pick: (day: string) => void
  /** Goes back to live: the running game board. */
  close: () => void
  /** Updates the running game board's events and clock, keeping today's/yesterday's Finals and rolling over at midnight. */
  updateBoard: (games: readonly Game[] | null, clock: BoardClock | null) => void
  /** Cancels any in-flight request and stops all timers. */
  stop: () => void
}

function dayFromAddress(href: string, now: number, timeZone: string): string | null {
  return linkedPastDay(new URL(href).search, dayIn(now, timeZone))
}

function isRecent(day: string | null, today: string): boolean {
  return day !== null && day >= addDays(today, -1)
}

/** The initial Past events state from the page's link and clock, before any fetch runs. */
export function initialPastEventsState(
  href: string,
  timeZone: string,
  boardClock: BoardClock | null = null,
  now: number = Date.now(),
): PastEventsState {
  const day = dayFromAddress(href, now, timeZone)
  const today = dayIn(boardTime(boardClock, now), timeZone)
  return { showing: day !== null, day, today, games: null, failed: false, timeZone }
}

/**
 * Starts the Past events lifecycle (see GLOSSARY.md): fetching a picked day's Final events with cancellation,
 * refreshing today's and yesterday's every 5 minutes (or retrying after 30 seconds on failure), keeping the
 * running game board's Finals past its Final window, rolling over `today` at midnight on the board's clock,
 * and keeping `?past=` in the address in step with the day.
 */
export function startPastEvents(options: PastEventsOptions, onChange: (state: PastEventsState) => void): PastEventsLifecycle {
  const { demo, fetch: fetchDay, address, timeZone } = options
  const now = options.now ?? Date.now

  let boardGames: readonly Game[] | null = options.boardGames ?? null
  let boardClock: BoardClock | null = options.boardClock ?? null
  let day = dayFromAddress(address.href(), now(), timeZone)
  let today = dayIn(boardTime(boardClock, now()), timeZone)
  let fetched: { day: string; games: Game[] | null; failed: boolean } | null = null
  let keptFinals: readonly Game[] =
    day !== null && isRecent(day, today) && boardGames ? withBoardFinals(noGames, boardGames, day, timeZone) : noGames
  let inFlight: AbortController | null = null
  let refreshTimer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  function computeState(): PastEventsState {
    const current = fetched?.day === day ? fetched : null
    const failed = current?.failed ?? false
    const games =
      day === null || !current?.games
        ? null
        : keptFinals.length > 0
          ? withBoardFinals(current.games, keptFinals, day, timeZone)
          : current.games
    return { showing: day !== null, day, today, games, failed, timeZone }
  }

  let state = computeState()

  function emit() {
    const next = computeState()
    if (
      next.showing === state.showing &&
      next.day === state.day &&
      next.today === state.today &&
      next.failed === state.failed &&
      sameGames(next.games, state.games)
    ) {
      return
    }
    state = next
    onChange(state)
  }

  function syncAddress() {
    const nextHref = addressWithPastDay(address.href(), day)
    if (nextHref !== address.href()) address.replace(nextHref)
  }

  function clearRefresh() {
    if (refreshTimer !== null) {
      clearTimeout(refreshTimer)
      refreshTimer = null
    }
  }

  function cancelFetch() {
    inFlight?.abort()
    inFlight = null
  }

  function scheduleRefresh() {
    clearRefresh()
    if (stopped || day === null) return
    const current = fetched?.day === day ? fetched : null
    const failed = current?.failed ?? false
    if (!(failed || isRecent(day, today))) return
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      load()
    }, failed ? retryMs : todayRefreshMs)
  }

  function load() {
    cancelFetch()
    clearRefresh()
    if (stopped || day === null) return
    const targetDay = day
    const controller = new AbortController()
    inFlight = controller
    fetchDay(targetDay, demo, timeZone, controller.signal).then(
      (games) => {
        if (stopped || controller.signal.aborted || day !== targetDay) return
        inFlight = null
        fetched = { day: targetDay, games, failed: false }
        emit()
        scheduleRefresh()
      },
      () => {
        if (stopped || controller.signal.aborted || day !== targetDay) return
        inFlight = null
        fetched = { day: targetDay, games: fetched?.day === targetDay ? fetched.games : null, failed: true }
        emit()
        scheduleRefresh()
      },
    )
  }

  function mergeBoardFinals() {
    if (day === null || !isRecent(day, today) || !boardGames) return
    const joined = withBoardFinals(keptFinals, boardGames, day, timeZone)
    if (!sameGames(joined, keptFinals)) keptFinals = joined
  }

  const todayTimer = setInterval(() => {
    if (stopped) return
    const nextToday = dayIn(boardTime(boardClock, now()), timeZone)
    if (nextToday === today) return
    const wasRecent = isRecent(day, today)
    today = nextToday
    if (wasRecent && !isRecent(day, today) && !state.failed) clearRefresh()
    emit()
  }, todayTickMs)

  syncAddress()
  if (day !== null) load()

  return {
    get state() {
      return state
    },
    pick(picked) {
      if (stopped || picked === day) return
      day = picked
      keptFinals = noGames
      mergeBoardFinals()
      syncAddress()
      emit()
      load()
    },
    close() {
      if (stopped || day === null) return
      day = null
      keptFinals = noGames
      cancelFetch()
      clearRefresh()
      syncAddress()
      emit()
    },
    updateBoard(nextGames, nextClock) {
      if (stopped) return
      const clockChanged = nextClock !== boardClock
      boardGames = nextGames
      boardClock = nextClock
      if (clockChanged) {
        today = dayIn(boardTime(boardClock, now()), timeZone)
        if (day !== null) load()
      }
      mergeBoardFinals()
      emit()
    },
    stop() {
      stopped = true
      cancelFetch()
      clearRefresh()
      clearInterval(todayTimer)
    },
  }
}
