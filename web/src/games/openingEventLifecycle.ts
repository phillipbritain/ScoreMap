import { dayIn } from '../pastEvents/pastEvents'
import type { PastEvents } from '../pastEvents/usePastEvents'
import type { Game, GameStatus } from './game'
import { eventLinkId, type LinkedEvent } from './eventLink'

/** The event panel open when the tab was last refreshed or left, if any, with its tab and its status then. */
export interface SavedOpenEvent {
  /** Its event link (see GLOSSARY.md), or null when no event panel was open. */
  id: string | null
  /** Whether anything was saved: a refresh, rather than a fresh visit. */
  reload: boolean
  tab?: string
  /** Its status as its panel opened; missing from what an older ScoreMap saved. */
  status?: GameStatus
}

/** Where the open event panel is kept for a refresh: the browser tab's session storage (see eventLink.ts), or memory. */
export interface OpenEventStorage {
  /** What was saved, read once as the page opens. */
  load(): SavedOpenEvent
  /**
   * Keeps which event panel is open, or none, with the event's status as it opened. The same event
   * again keeps what was saved with it, its tab too.
   */
  remember(id: string | null, status?: GameStatus): void
  /** Keeps the open event panel's tab. */
  rememberTab(id: string, tab: string): void
}

/** Finds an event by its event link outside what the page already has: null when there's no such event. */
export type FindEvent = (id: string, signal: AbortSignal) => Promise<LinkedEvent | null>

/** Storage kept in memory, for a page that saves nothing. */
export function memoryOpenEvents(saved: { id: string; tab?: string; status: GameStatus } | null = null): OpenEventStorage {
  let kept = saved
  const reload = saved !== null
  return {
    load: () => ({ id: kept?.id ?? null, reload, tab: kept?.tab, status: kept?.status }),
    remember(id, status) {
      if (id === null || status === undefined) kept = null
      else if (kept?.id !== id) kept = { id, status }
    },
    rememberTab(id, tab) {
      if (kept?.id === id) kept = { ...kept, tab }
    },
  }
}

/** The event being brought back, once found, until the viewer leaves its panel. */
interface Linked {
  game: Game
  /** The Past events day it was found on, or null for the running game board. */
  day: string | null
  tab?: string
  /** Found only by its event link: it opens before, or without, a place on the board. */
  fallback: boolean
}

export interface OpeningEvent {
  saved: SavedOpenEvent
  /** The event link still to bring back, until it's found, rejected or the viewer moves on. */
  pending: string | null
  lookup: { game: LinkedEvent | null; failed: boolean } | null
  linked: Linked | null
  /** Whether the globe still has to pick the found event (and its day, for Past events) and turn to it. */
  centering: boolean
}

/** What the globe can show: the running game board, as served and less its celebrated events, and Past events. */
export interface OpeningEventSources {
  games: readonly Game[] | null
  boardGames: readonly Game[] | null
  past: Pick<PastEvents, 'showing' | 'day' | 'timeZone' | 'games' | 'failed'>
}

/** The sources, with where the page is: revealed, in the welcome tour, and the event panel open. */
export interface OpeningEventMoment extends OpeningEventSources {
  revealed: boolean
  /** Whether the welcome tour runs, holding the selection: restoration waits until it's done. */
  inTour: boolean
  selectedGameId: string | null
}

export type OpeningEventChange =
  | { kind: 'seen'; moment: OpeningEventMoment }
  | { kind: 'lookedUp'; id: string; game: LinkedEvent | null; failed: boolean }
  | { kind: 'selected'; gameId: string }
  | { kind: 'cancelled' }

export function startOpeningEvent(saved: SavedOpenEvent): OpeningEvent {
  return { saved, pending: saved.id, lookup: null, linked: null, centering: false }
}

/** The linked event as the globe has it now: on its board (or day) still, or not. */
function linkedNow(linked: Linked | null, { boardGames, past }: OpeningEventSources) {
  if (linked === null) return { shown: false, current: undefined }
  const shown = linked.day === null ? !past.showing : linked.day === past.day
  // The board less celebrated events, so a celebrated event isn't forced back once its panel closes.
  const source = past.showing ? past.games : boardGames
  const current = shown ? source?.find((game) => eventLinkId(game) === eventLinkId(linked.game)) : undefined
  return { shown, current }
}

/** The saved event among the games it was saved with: Past events when reloading on a day, else the whole board. */
function openingNow({ saved, pending }: OpeningEvent, { games, past }: OpeningEventSources) {
  const reloadingPast = saved.reload && past.showing
  const source = reloadingPast ? past.games : games
  const game = source?.find((game) => eventLinkId(game) === pending)
  const ready = source !== null || (reloadingPast && past.failed)
  return { reloadingPast, game, ready, needsLookup: pending !== null && ready && !game }
}

/** Whether a found event can open: not Disrupted, not Final since its panel opened, and on its Past events day. */
function canOpen(state: OpeningEvent, game: LinkedEvent | null | undefined, onBoard: boolean, past: OpeningEventSources['past'], reloadingPast: boolean): game is Game {
  if (!game || game.status === 'Disrupted') return false
  const { saved } = state
  // An older save has no status: a Final event on the board may open, but not one only the lookup found.
  const turnedFinal = saved.reload && !past.showing && game.status === 'Final'
    && saved.status !== 'Final' && (!onBoard || saved.status !== undefined)
  const outsidePastDay = reloadingPast && !onBoard
    && (game.status !== 'Final' || dayIn(Date.parse(game.startTime), past.timeZone) !== past.day)
  return !turnedFinal && !outsidePastDay
}

/** What the page now shows makes of the opening event. The same state back when nothing changes. */
function seen(state: OpeningEvent, moment: OpeningEventMoment): OpeningEvent {
  let next = state
  // A fallback the running game board now has is current from here on, even once it leaves.
  const { current } = linkedNow(next.linked, moment)
  if (current && next.linked?.fallback && next.linked.day === null) next = { ...next, linked: { ...next.linked, fallback: false } }

  const opening = openingNow(next, moment)
  if (next.pending !== null && moment.revealed && !moment.inTour
    && opening.ready && (!opening.needsLookup || next.lookup !== null)) {
    const game = opening.game ?? next.lookup?.game
    const onBoard = opening.game !== undefined
    next = canOpen(next, game, onBoard, moment.past, opening.reloadingPast)
      ? {
        ...next, pending: null, centering: true,
        linked: { game, day: moment.past.showing ? moment.past.day : null, tab: next.saved.tab, fallback: !onBoard },
      }
      : { ...next, pending: null }
  }

  // Once centered, the linked event lasts while its panel is open.
  if (next.linked && !next.centering && !moment.inTour && moment.selectedGameId !== next.linked.game.id) next = { ...next, linked: null }
  return next
}

/** Applies one change: what the page shows, the event-link lookup's answer, or the viewer's own move. */
export function openingEventAfter(state: OpeningEvent, change: OpeningEventChange): OpeningEvent {
  switch (change.kind) {
    case 'seen':
      return seen(state, change.moment)
    case 'lookedUp':
      if (state.pending !== change.id || state.lookup !== null) return state
      return { ...state, lookup: { game: change.game, failed: change.failed } }
    case 'selected': {
      const linked = state.linked && change.gameId !== state.linked.game.id ? null : state.linked
      if (state.pending === null && !state.centering && linked === state.linked) return state
      return { ...state, pending: null, centering: false, linked }
    }
    case 'cancelled':
      if (state.pending === null && !state.centering && state.linked === null) return state
      return { ...state, pending: null, centering: false, linked: null }
  }
}

/** What the open event does with the opening event as the globe now has it (see useOpenEvent). */
export function readOpeningEvent(state: OpeningEvent, sources: OpeningEventSources) {
  const { linked, centering } = state
  const { shown, current } = linkedNow(linked, sources)
  const forcedGame = current ?? (shown && linked?.fallback ? linked.game : null)
  const dayToPick = centering && linked?.day && linked.day !== sources.past.day ? linked.day : null
  const opening = openingNow(state, sources)
  return {
    /** The event the globe must have, though the viewer's settings or its board would leave it out. */
    forcedGame,
    /** The Past events day to show first. */
    dayToPick,
    /** The game for the globe to pick and turn to, once it has it. */
    gameToCenter: dayToPick === null && centering && forcedGame ? forcedGame.id : null,
    /** The event link to look up, when the saved event isn't among the games it was saved with. */
    lookingUp: opening.needsLookup && state.lookup === null ? state.pending : null,
    /** Whether the saved event is still to be brought back, so what was saved stays until then. */
    restoring: state.pending !== null,
    /** The tab to open the panel of `gameId` on. */
    tabFor: (gameId: string) => (linked?.game.id === gameId ? linked.tab : undefined),
    /** Whether `gameId` is shown from its event link alone, with no place on the board. */
    outsideBoard: (gameId: string) => linked?.game.id === gameId && linked.fallback && !current,
  }
}
