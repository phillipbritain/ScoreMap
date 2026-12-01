import type { Game, GameStatus } from '../games/game'
import type { View } from './viewerSettings'

/** The events list's All / Live / Upcoming toggle: every event, or only those of one status. */
export const statusFilters = ['All', 'Live', 'Upcoming'] as const

export type StatusFilter = (typeof statusFilters)[number]

/** What the viewer has narrowed the events list to: one sport (null for every sport), and the status toggle. */
export interface ListFilters {
  sport: string | null
  status: StatusFilter
}

export const noListFilters: ListFilters = { sport: null, status: 'All' }

/** A part of the events list: pinned events, in pin order, or the events of one status. */
export type SectionName = 'Pinned' | GameStatus

/** A section's events with their league's name over them; a pinned event's league is on its card alone (league null). */
export interface LeagueGroup {
  league: string | null
  games: readonly Game[]
}

export interface ListSection {
  name: SectionName
  groups: readonly LeagueGroup[]
}

/** What the screen shows: what the globe, the events list and the legend each read, so they always agree. */
export interface Screen {
  /** The events list's sections in order, Pinned, Live, Upcoming and Final, each with events after its filters; none empty. */
  sections: readonly ListSection[]
  /**
   * Which events may get a score card: in split view only the pinned events (onlyThese); in globe view
   * every event, the pinned ones first, as the card count and the card layout allow.
   */
  cardEvents: { games: readonly string[]; onlyThese: boolean }
  /** The sports with events on the globe, for the list's sport chips, in name order. */
  sports: readonly string[]
  /** The legend's sports: in globe view, those with events on the globe; none in split view, where the sport chips show the colors. */
  legend: readonly string[]
  /** The pinned events still on the globe, in pin order: the rest are dropped (see PinnedEvents.retain). */
  pinnedOnGlobe: readonly string[]
}

interface ScreenInput {
  /** The events on the globe (see gamesOnGlobe), in the order they came. */
  games: readonly Game[]
  /** The pinned events, in pin order, some perhaps no longer on the globe. */
  pinned: readonly string[]
  view: View
  filters: ListFilters
}

const statusOrder: readonly GameStatus[] = ['Live', 'Upcoming', 'Final']

/**
 * Everything the two halves of the screen show, from the events on the globe, the pinned events, the
 * view and the list's filters (see Screen).
 */
export function screenModel({ games, pinned, view, filters }: ScreenInput): Screen {
  const byId = new Map(games.map((game) => [game.id, game]))
  const pinnedOnGlobe = pinned.filter((gameId) => byId.has(gameId))
  const isPinned = new Set(pinnedOnGlobe)
  const shown = (game: Game) => (filters.sport === null || game.sport === filters.sport) && (filters.status === 'All' || game.status === filters.status)
  const pinnedShown = pinnedOnGlobe.map((gameId) => byId.get(gameId)!).filter(shown)
  const sections = [
    { name: 'Pinned', groups: [{ league: null, games: pinnedShown }] } satisfies ListSection,
    ...statusOrder.map((status): ListSection => ({
      name: status,
      groups: byLeague(games.filter((game) => game.status === status && !isPinned.has(game.id) && shown(game))),
    })),
  ].filter((section: ListSection) => section.groups.some((group) => group.games.length > 0))
  const sports = [...new Set(games.map((game) => game.sport))].sort()
  return {
    sections,
    cardEvents:
      view === 'split'
        ? { games: pinnedOnGlobe, onlyThese: true }
        : { games: [...pinnedOnGlobe, ...games.filter((game) => !isPinned.has(game.id)).map((game) => game.id)], onlyThese: false },
    sports,
    legend: view === 'globe' ? sports : [],
    pinnedOnGlobe,
  }
}

/** Events grouped by league, the leagues in name order, each league's soonest start first. */
function byLeague(games: readonly Game[]): LeagueGroup[] {
  const groups = new Map<string, Game[]>()
  for (const game of [...games].sort(byStart)) groups.set(game.league, [...(groups.get(game.league) ?? []), game])
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([league, inLeague]) => ({ league, games: inLeague }))
}

const byStart = (a: Game, b: Game) => Date.parse(a.startTime) - Date.parse(b.startTime) || a.id.localeCompare(b.id)
