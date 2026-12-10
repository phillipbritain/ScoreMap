import { withoutCelebrated, type Celebrated } from '../celebration/celebrated'
import type { Game, GameStatus } from '../games/game'
import { noneJustHappened, type JustHappened } from '../games/justHappened'
import { dayIn, noPastEventsMessage } from '../pastEvents/pastEvents'
import type { PastEvents } from '../pastEvents/usePastEvents'
import { matchesSearch } from '../settings/eventSearch'
import { chosenConferences, type View, type ViewerSettings } from '../settings/viewerSettings'
import type { TourProgress } from '../welcomeTour/welcomeTour'

/** What the viewer has narrowed the events list to: a search ('' for none), matching an event's teams, league, sport and venue. */
export interface ListFilters {
  search: string
}

export const noListFilters: ListFilters = { search: '' }

/** A part of the events list: pinned events, in pin order, or the events of one status. */
export type SectionName = 'Pinned' | GameStatus

/** A section's events: pinned ones in pin order, the rest by league, the leagues in name order and each league's soonest first. */
export interface ListSection {
  name: SectionName
  games: readonly Game[]
}

/** The welcome tour as the screen takes it (see useWelcomeTour). */
export interface TourOnScreen {
  /** The step showing, or null when none does: before the reveal, and once the tour is finished. */
  step: TourProgress | null
  /** The tour's own events while it runs (ADR-0027), shown in place of the Feed's; null once it's finished. */
  games: readonly Game[] | null
  /** What just happened to them, while it runs. */
  justHappened: JustHappened | null
}

/** What the globe screen is worked out from. */
export interface ScreenSources {
  /** The running game board as served; null until its first snapshot. */
  board: readonly Game[] | null
  /** What just happened on the running game board, for pulses and celebrations. */
  changes: JustHappened
  /** Past events, shown in place of the running game board while a day is picked (see usePastEvents). */
  past: Pick<PastEvents, 'showing' | 'games' | 'failed' | 'day' | 'today'>
  tour: TourOnScreen
  /** The board's events whose celebration has closed their panel: they leave the globe (see celebration/celebrated.ts). */
  celebrated: Celebrated
  /** The event the globe must have, whatever the Feed or the viewer's settings say: the open event being brought back. */
  forced: Game | null
  settings: ViewerSettings
  /** The pinned events, in pin order, some perhaps no longer on the globe. */
  pinned: readonly string[]
  filters: ListFilters
  /** Whether the globe still waits for its first events (see LoadingStage). */
  waitingForGames: boolean
  /** Whether the globe has been revealed (see revealPhase). */
  revealed: boolean
}

/** What the globe and the events list show, so they always agree, and the Feed's rules for them. */
export interface GlobeScreen {
  /**
   * The events on the globe and in the events list: the welcome tour's while it runs, else the Feed's
   * under the viewer's settings (on the running game board, the events on now and fill-in events, less
   * those celebrated), with the forced event. Null until the first arrive, as distinct from none to show.
   */
  events: readonly Game[] | null
  /** What just happened to them, for pulses and celebrations: nothing for Past events. */
  changes: JustHappened
  /** The view shown: globe view during the welcome tour, whose steps point at score cards. */
  view: View
  /** The events list's sections in order, Pinned, Live, Upcoming and Final, each with events after its filters; none empty. */
  sections: readonly ListSection[]
  /**
   * Which events may get a score card: in split view only the pinned events on the globe, in pin order;
   * null in globe view, where every event may, the pinned ones first, as the card count and the card
   * layout allow.
   */
  cardEvents: readonly string[] | null
  /** The pinned events still on the globe, in pin order. */
  pinnedOnGlobe: readonly string[]
  /**
   * Whether the pinned events no longer on the globe are let go (see PinnedEvents.retain): only on the
   * running game board's own events, once they've arrived, not the welcome tour's or Past events'.
   */
  dropsPins: boolean
  /** The message over an empty globe, so the viewer knows it isn't broken: not before the reveal, nor during the welcome tour. */
  message: string | null
  /** Whether a day of Past events shows, rather than the running game board. */
  past: boolean
  /** Whether an event finishing celebrates: on the running game board, not in Past events. */
  celebrates: boolean
}

/** How many events a globe with fewer on now is filled to with Upcoming events (ADR-0029). */
const fillTo = 12

/** An Upcoming event starting this soon is on now, whatever else is on (ADR-0021). */
const startsSoon = 30 * 60_000

/** The furthest off an Upcoming event can start and still fill in (ADR-0029); the server sends none further. */
const fillInReach = 6 * 60 * 60_000

const statusOrder: readonly GameStatus[] = ['Live', 'Upcoming', 'Final']

/**
 * The globe screen at the board's time `now` (ms since the epoch; see boardClock), in the viewer's time
 * zone (`timeZone`, the browser's unless given): see GlobeScreen.
 */
export function globeScreen(sources: ScreenSources, now: number, timeZone?: string): GlobeScreen {
  const { past, tour, settings, pinned, filters } = sources
  const touring = tour.step !== null
  const feed = feedEvents(sources, now, timeZone)
  const events = tour.games ?? feed.games
  const changes = tour.games ? (tour.justHappened ?? noneJustHappened) : past.showing ? noneJustHappened : sources.changes
  const view = touring ? 'globe' : settings.view
  return {
    events,
    changes,
    view,
    ...listed(events ?? [], pinned, view, filters),
    dropsPins: !touring && !past.showing && events !== null,
    message: sources.revealed && !touring ? feed.message : null,
    past: past.showing,
    celebrates: !past.showing,
  }
}

/**
 * The Feed's events on the globe and the message over it when it's empty: Past events while they show,
 * else the running game board's events on now and fill-in events, less those celebrated, with the
 * forced event added once. A forced event means the globe isn't empty, so there's no message then.
 */
function feedEvents({ board, past, celebrated, forced, settings, waitingForGames }: ScreenSources, now: number, timeZone: string | undefined) {
  let games: readonly Game[] | null
  let message: string | null
  if (past.showing) {
    // Top Events and "Show upcoming and recently finished events" are about the running game board, so they don't apply.
    const shown = past.games && pickedLeagueGames(past.games, settings)
    // Nothing before the globe is ready (it waits for its first events), and an empty globe after.
    games = shown ?? (waitingForGames && !past.failed ? null : [])
    message = noPastEventsMessage(past.games, shown ?? [], past.day ?? past.today, past.today, past.failed)
  } else {
    const boardGames = board && withoutCelebrated(board, celebrated)
    games = boardGames && onNowAndFillIns(boardGames, settings, now, timeZone)
    message = noPinsMessage(boardGames, games ?? [], settings)
  }
  if (!forced) return { games, message }
  return {
    games: games?.some((game) => game.id === forced.id) ? games : [...(games ?? []), forced],
    message: null,
  }
}

/**
 * The board's events whose pins the globe shows, under the viewer's settings. Every event on now shows:
 * Live, Final, or Upcoming and starting within 30 minutes. When fewer than 12 of those show across the
 * whole globe, Upcoming events fill in, soonest first, to make 12 (ADR-0029): each starting within 6
 * hours, on the same day as now in the viewer's time zone. With "Show upcoming and recently finished
 * events" off, only Live events show: no Upcoming event at all, and no Final one.
 */
function onNowAndFillIns(games: readonly Game[], settings: ViewerSettings, now: number, timeZone: string | undefined): Game[] {
  const visible = settings.topEventsOnly ? games.filter((game) => game.topEvent) : pickedLeagueGames(games, settings)
  if (settings.onlyLiveEvents) return visible.filter((game) => game.status === 'Live')
  const startsIn = (game: Game) => Date.parse(game.startTime) - now
  const isOnNow = (game: Game) => game.status !== 'Upcoming' || startsIn(game) <= startsSoon
  const onNow = visible.filter(isOnNow)
  if (onNow.length >= fillTo) return onNow
  const today = dayIn(now, timeZone)
  const fillIns = visible
    .filter((game) => !isOnNow(game) && startsIn(game) <= fillInReach && dayIn(Date.parse(game.startTime), timeZone) === today)
    .sort((a, b) => startsIn(a) - startsIn(b))
    .slice(0, fillTo - onNow.length)
  return [...onNow, ...fillIns]
}

/**
 * The events in the leagues the viewer has switched on and, in a league narrowed to some of its
 * conferences, with a team in one of them (either side), whatever Top Events says.
 */
function pickedLeagueGames(games: readonly Game[], settings: ViewerSettings): Game[] {
  const hidden = new Set(settings.hiddenLeagues)
  return games.filter((game) => !hidden.has(game.league) && inChosenConference(game, settings))
}

function inChosenConference(game: Game, settings: ViewerSettings): boolean {
  const chosen = chosenConferences(settings, game.league)
  if (chosen.length === 0) return true
  if (game.contest.kind !== 'sides') return false
  const { home, away } = game.contest
  return [home.conference, away.conference].some((conference) => conference !== null && chosen.includes(conference))
}

/** The message over an empty globe on the running game board; `games` is null until its first snapshot. */
function noPinsMessage(games: readonly Game[] | null, visible: readonly Game[], settings: ViewerSettings): string | null {
  if (games === null || visible.length > 0) return null
  if (games.length === 0) return 'No events right now.'
  return settings.topEventsOnly && !games.some((game) => game.topEvent)
    ? 'No top events right now.'
    : 'No events match your settings.'
}

/** The events list, the score cards and the pinned events, from the events on the globe (see GlobeScreen). */
function listed(games: readonly Game[], pinned: readonly string[], view: View, filters: ListFilters) {
  const byId = new Map(games.map((game) => [game.id, game]))
  const pinnedOnGlobe = pinned.filter((gameId) => byId.has(gameId))
  const isPinned = new Set(pinnedOnGlobe)
  const shown = (game: Game) => matchesSearch(game, filters.search)
  const sections = [
    { name: 'Pinned', games: pinnedOnGlobe.map((gameId) => byId.get(gameId)!).filter(shown) } satisfies ListSection,
    ...statusOrder.map((status): ListSection => ({
      name: status,
      games: games.filter((game) => game.status === status && !isPinned.has(game.id) && shown(game)).sort(byLeague),
    })),
  ].filter((section: ListSection) => section.games.length > 0)
  return { sections, cardEvents: view === 'split' ? pinnedOnGlobe : null, pinnedOnGlobe }
}

/** By league, the leagues in name order, each league's soonest start first. */
const byLeague = (a: Game, b: Game) =>
  a.league.localeCompare(b.league) || Date.parse(a.startTime) - Date.parse(b.startTime) || a.id.localeCompare(b.id)
