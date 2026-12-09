import { withoutCelebrated, type Celebrated } from '../celebration/celebrated'
import type { Game } from '../games/game'
import { noPastEventsMessage, shownPastEvents } from '../pastEvents/pastEvents'
import type { PastEvents } from '../pastEvents/usePastEvents'
import type { ViewerSettings } from './viewerSettings'
import { noPinsMessage } from './visibleGames'

/** What decides the events on the globe, before the welcome tour has its say. */
export interface GlobeSources {
  /** The running game board as served; null until the server's first snapshot. */
  board: readonly Game[] | null
  /** The board's events whose celebration has closed their panel (see celebration/celebrated.ts). */
  celebrated: Celebrated
  /** The board's events on the globe at its time, fill-in events included (see useGamesOnGlobe). */
  onGlobe: readonly Game[]
  past: Pick<PastEvents, 'showing' | 'games' | 'failed' | 'day' | 'today'>
  /** Whether the globe still waits for its first events (see LoadingStage). */
  waitingForGames: boolean
  /** The event the globe must have from the opening-event lifecycle, whatever the board or settings say. */
  forced: Game | null
  settings: ViewerSettings
}

export interface GlobeEvents {
  /** The events on the globe; null while none have arrived yet, as distinct from none to show. */
  games: readonly Game[] | null
  /** The empty-globe message, before the reveal and the welcome tour (see shownMessage). */
  message: string | null
}

/**
 * The events on the globe and the message over it when it's empty: Past events while they show, else
 * the running game board's events on the globe less those celebrated, with the forced event added once.
 * A forced event means the globe isn't empty, so there's no message then.
 */
export function eventsOnGlobe({ board, celebrated, onGlobe, past, waitingForGames, forced, settings }: GlobeSources): GlobeEvents {
  const boardGames = board && withoutCelebrated(board, celebrated)
  let games: readonly Game[] | null
  let message: string | null
  if (past.showing) {
    const shown = past.games && shownPastEvents(past.games, settings)
    // Nothing before the globe is ready (it waits for its first events), and an empty globe after.
    games = shown ?? (waitingForGames && !past.failed ? null : [])
    message = noPastEventsMessage(past.games, shown ?? [], past.day ?? past.today, past.today, past.failed)
  } else {
    games = boardGames && withoutCelebrated(onGlobe, celebrated)
    message = noPinsMessage(boardGames, games ?? [], settings)
  }
  if (!forced) return { games, message }
  return {
    games: games?.some((game) => game.id === forced.id) ? games : [...(games ?? []), forced],
    message: null,
  }
}

/** The empty-globe message as shown: not before the reveal, nor during the welcome tour. */
export function shownMessage(message: string | null, revealed: boolean, touring: boolean): string | null {
  return revealed && !touring ? message : null
}
