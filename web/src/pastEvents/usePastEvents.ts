import { useEffect, useMemo, useState } from 'react'
import type { Game } from '../games/game'
import { boardTime, type BoardClock } from '../live/boardClock'
import { addDays, addressWithPastDay, dayIn, linkedPastDay, withBoardFinals } from './pastEvents'

/**
 * How often, in real time, today's or yesterday's Past events are fetched again while shown (yesterday's late
 * events can still be finishing just after midnight), as the server keeps those days' that long.
 */
const todayRefreshMs = 5 * 60_000

/** How soon, in real time, a day whose events couldn't be fetched is tried again. */
const retryMs = 30_000

/** How often, in real time, today is worked out again, so it moves on at midnight on the board's clock. */
const todayTickMs = 60_000

const noGames: readonly Game[] = []

function sameGames(a: readonly Game[], b: readonly Game[]): boolean {
  return a.length === b.length && a.every((game, i) => game === b[i])
}

/** The viewer's time zone, which their days are in. */
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The page's day of Past events, from its link, or null for the running game board (see linkedPastDay). */
function dayFromLink(): string | null {
  return linkedPastDay(window.location.search, dayIn(Date.now()))
}

/** A day's Past events from the server: the running game board's, or a demo's (ADR-0019). */
async function fetchPastEvents(day: string, demo: boolean, signal?: AbortSignal): Promise<Game[]> {
  const query = new URLSearchParams({ day, timeZone: timeZone(), ...(demo ? { demo: 'true' } : {}) })
  const response = await fetch(`/api/past-events?${query}`, { signal })
  if (!response.ok) throw new Error('Past events request failed')
  return response.json()
}

/** Past events, as the app shows them. */
export interface PastEvents {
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
  /** Shows Past events for `day`. */
  pick: (day: string) => void
  /** Goes back to live: the running game board. */
  close: () => void
}

/**
 * Past events (see GLOSSARY.md): the globe showing one day's Final events, in place of the running game
 * board, which keeps running for when the viewer goes back to live. The day shown is in the page's link
 * (`?past=2026-11-28`), so a reload or a shared link opens it; a plain link opens the running game board. Days are the
 * viewer's own, on the board's clock (a scenario's or a demo's, where one runs).
 */
export function usePastEvents(demo: boolean, boardGames: readonly Game[] | null, boardClock: BoardClock | null, restoreLinkedDay = true): PastEvents {
  const [day, setDay] = useState(() => restoreLinkedDay ? dayFromLink() : null)
  const [realNow, setRealNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setRealNow(Date.now()), todayTickMs)
    return () => clearInterval(timer)
  }, [])
  const today = dayIn(boardTime(boardClock, realNow))
  // The day's events as last fetched, and whether that failed; a fresh fetch is asked for by bumping `asked`.
  const [fetched, setFetched] = useState<{ day: string; games: Game[] | null; failed: boolean } | null>(null)
  const [asked, setAsked] = useState(0)

  useEffect(() => {
    window.history.replaceState(window.history.state, '', addressWithPastDay(window.location.href, day))
  }, [day])

  useEffect(() => {
    if (day === null) return
    const controller = new AbortController()
    fetchPastEvents(day, demo, controller.signal).then(
      (games) => setFetched({ day, games, failed: false }),
      () => {
        if (!controller.signal.aborted) setFetched((before) => ({ day, games: before?.day === day ? before.games : null, failed: true }))
      },
    )
    return () => controller.abort()
    // A new board clock is a new board: a reconnect, or another scenario, whose days may differ.
  }, [day, demo, boardClock, asked])

  const current = fetched?.day === day ? fetched : null
  const failed = current?.failed ?? false
  // Today and yesterday, whose events may still be finishing.
  const recent = day !== null && day >= addDays(today, -1)
  useEffect(() => {
    if (day === null || !(failed || recent)) return
    const timer = setTimeout(() => setAsked((n) => n + 1), failed ? retryMs : todayRefreshMs)
    return () => clearTimeout(timer)
  }, [day, failed, recent, current])

  // The board's events of the day as they turn Final, kept after the board drops them (5 minutes on), so
  // none goes missing until a fetch of the day has it.
  const [boardFinals, setBoardFinals] = useState<{ day: string | null; games: readonly Game[] }>({ day: null, games: noGames })
  const keptFinals = boardFinals.day === day ? boardFinals.games : noGames
  const joinedFinals = day !== null && recent && boardGames ? withBoardFinals(keptFinals, boardGames, day) : keptFinals
  // Kept from the last render while the same, as React's pattern for state from earlier renders.
  if (!sameGames(joinedFinals, keptFinals)) setBoardFinals({ day, games: joinedFinals })

  const games = useMemo(() => {
    if (day === null || !current?.games) return null
    return keptFinals.length > 0 ? withBoardFinals(current.games, keptFinals, day) : current.games
  }, [day, current, keptFinals])

  // New each render, as the app's handlers are: nothing holds on to them.
  const pick = (picked: string) => setDay(picked)
  const close = () => setDay(null)

  return { showing: day !== null, day, today, games, failed, timeZone: timeZone(), pick, close }
}
