import { useEffect, useMemo, useRef, useState } from 'react'
import type { Game } from '../games/game'
import { boardTime, type BoardClock } from '../live/boardClock'
import type { ViewerSettings } from '../settings/viewerSettings'
import { addDays, addressWithPastDay, dayIn, linkedPastDay, openingDay, shownPastEvents, withBoardFinals } from './pastEvents'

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
  /** The day shown, as "2026-11-28"; null while the day they open on is being found, and on the running game board. */
  day: string | null
  /** Today on the board's clock, in the viewer's time zone: the latest day that can be picked. */
  today: string
  /** The day's events, a recent day's joined by the board's as they turn Final; null while on their way. */
  games: Game[] | null
  /** Whether the day's events couldn't be fetched (tried again shortly). */
  failed: boolean
  /** The viewer's time zone, which the server takes the day in. */
  timeZone: string
  /** Shows Past events, on the latest day with an event to show (see openingDay). */
  open: () => void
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
export function usePastEvents(demo: boolean, boardGames: readonly Game[] | null, boardClock: BoardClock | null, settings: ViewerSettings, restoreLinkedDay = true): PastEvents {
  const [day, setDay] = useState(() => restoreLinkedDay ? dayFromLink() : null)
  const [finding, setFinding] = useState(false)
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

  // The latest of these for the search for the opening day, which runs on after a render.
  const latest = useRef({ today, boardGames, settings })
  useEffect(() => {
    latest.current = { today, boardGames, settings }
  })
  const search = useRef<AbortController | null>(null)
  const stopSearch = () => {
    search.current?.abort()
    search.current = null
    setFinding(false)
  }

  // New each render, as pick and close are: nothing holds on to them.
  const open = () => {
    search.current?.abort()
    const controller = new AbortController()
    search.current = controller
    setFinding(true)
    setDay(null)
    const { today: from } = latest.current
    void openingDay(from, async (candidate) => {
      try {
        const events = await fetchPastEvents(candidate, demo, controller.signal)
        const { boardGames: board, settings: picks } = latest.current
        const all = candidate >= addDays(from, -1) && board ? withBoardFinals(events, board, candidate) : events
        if (!controller.signal.aborted) setFetched({ day: candidate, games: events, failed: false })
        return shownPastEvents(all, picks)
      } catch {
        return null
      }
    }).then((opening) => {
      if (controller.signal.aborted) return
      search.current = null
      setFinding(false)
      setDay(opening)
    })
  }

  const pick = (picked: string) => {
    stopSearch()
    setDay(picked)
  }

  const close = () => {
    stopSearch()
    setDay(null)
  }

  return { showing: day !== null || finding, day, today, games, failed, timeZone: timeZone(), open, pick, close }
}
