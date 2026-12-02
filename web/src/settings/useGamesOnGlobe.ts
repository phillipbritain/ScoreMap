import { useEffect, useRef, useState } from 'react'
import type { Game } from '../games/game'
import { boardTime, type BoardClock } from '../live/boardClock'
import { gamesOnGlobe } from './gamesOnGlobe'
import type { ViewerSettings } from './viewerSettings'

// How often, in real time, the games on the globe are looked at again, as Upcoming games come within
// 30 minutes of their start or fill-in games' days end: each second, so a sped-up scenario keeps up.
const tickMs = 1000

/** The games on the globe, and what they were worked out from. */
interface Looked {
  games: readonly Game[]
  settings: ViewerSettings
  clock: BoardClock | null
  shown: Game[]
}

/**
 * The games whose pins the globe shows (see gamesOnGlobe) at the board's time, read from its clock
 * (see boardTime): at once when the games, the settings or the clock change, and each second between.
 * The same list (the same array) while its games stay the same, and the clock's ticks re-render the
 * component only when they change it, so a quiet second renders nothing.
 */
export function useGamesOnGlobe(games: readonly Game[], settings: ViewerSettings, clock: BoardClock | null): Game[] {
  const [looked, setLooked] = useState<Looked>(() => ({ games, settings, clock, shown: shownNow(games, settings, clock) }))
  let current = looked
  // Worked out again at the time now when what it's from changes, as React's pattern for state from earlier renders.
  if (games !== looked.games || settings !== looked.settings || clock !== looked.clock) {
    const shown = shownNow(games, settings, clock)
    current = { games, settings, clock, shown: sameGames(looked.shown, shown) ? looked.shown : shown }
    setLooked(current)
  }
  // The ticks look at the latest, and set state only when the games change.
  const latest = useRef(current)
  useEffect(() => {
    latest.current = current
  })
  useEffect(() => {
    const timer = setInterval(() => {
      const { games, settings, clock, shown } = latest.current
      const next = shownNow(games, settings, clock)
      if (!sameGames(shown, next)) setLooked({ games, settings, clock, shown: next })
    }, tickMs)
    return () => clearInterval(timer)
  }, [])
  return current.shown
}

function shownNow(games: readonly Game[], settings: ViewerSettings, clock: BoardClock | null): Game[] {
  return gamesOnGlobe(games, settings, boardTime(clock, Date.now()))
}

function sameGames(a: readonly Game[], b: readonly Game[]): boolean {
  return a.length === b.length && a.every((game, i) => game === b[i])
}
