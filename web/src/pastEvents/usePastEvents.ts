import { useEffect, useRef, useState } from 'react'
import type { Game } from '../games/game'
import type { BoardClock } from '../live/boardClock'
import {
  initialPastEventsState,
  startPastEvents,
  type PastEventsAddress,
  type PastEventsLifecycle,
  type PastEventsState,
} from './pastEventsLifecycle'

/** The viewer's time zone, which their days are in. */
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

const browserAddress: PastEventsAddress = {
  href: () => window.location.href,
  replace: (href) => window.history.replaceState(window.history.state, '', href),
}

/** A day's Past events from the server: the running game board's, or a demo's (ADR-0019). */
async function fetchPastEvents(day: string, demo: boolean, timeZone: string, signal: AbortSignal): Promise<Game[]> {
  const query = new URLSearchParams({ day, timeZone, ...(demo ? { demo: 'true' } : {}) })
  const response = await fetch(`/api/past-events?${query}`, { signal })
  if (!response.ok) throw new Error('Past events request failed')
  return response.json()
}

/** Past events, as the app shows them. */
export interface PastEvents extends PastEventsState {
  /** Shows Past events for `day`. */
  pick: (day: string) => void
  /** Goes back to live: the running game board. */
  close: () => void
}

/**
 * Past events (see GLOSSARY.md): the globe showing one day's Final events, in place of the running game
 * board, which keeps running for when the viewer goes back to live. Thin React adapter over pastEventsLifecycle.ts.
 */
export function usePastEvents(demo: boolean, boardGames: readonly Game[] | null, boardClock: BoardClock | null): PastEvents {
  const [state, setState] = useState<PastEventsState>(() =>
    initialPastEventsState(browserAddress.href(), browserTimeZone(), boardClock),
  )
  const lifecycle = useRef<PastEventsLifecycle | null>(null)
  const latestBoard = useRef({ boardGames, boardClock })

  useEffect(() => {
    const started = startPastEvents(
      {
        demo,
        fetch: fetchPastEvents,
        address: browserAddress,
        timeZone: browserTimeZone(),
        boardGames: latestBoard.current.boardGames,
        boardClock: latestBoard.current.boardClock,
      },
      setState,
    )
    lifecycle.current = started
    setState(started.state)
    return () => {
      started.stop()
      lifecycle.current = null
    }
  }, [demo])

  useEffect(() => {
    latestBoard.current = { boardGames, boardClock }
    lifecycle.current?.updateBoard(boardGames, boardClock)
  }, [boardGames, boardClock])

  const pick = (picked: string) => lifecycle.current?.pick(picked)
  const close = () => lifecycle.current?.close()

  return { ...state, pick, close }
}
