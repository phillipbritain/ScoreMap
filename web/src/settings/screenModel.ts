import type { Game, GameStatus } from '../games/game'
import { matchesSearch } from './eventSearch'
import type { View } from './viewerSettings'

/** What the viewer has narrowed the events list to: one sport (null for every sport), and a search ('' for none). */
export interface ListFilters {
  sport: string | null
  search: string
}

export const noListFilters: ListFilters = { sport: null, search: '' }

/** A part of the events list: pinned events, in pin order, or the events of one status. */
export type SectionName = 'Pinned' | GameStatus

/** A section's events: pinned ones in pin order, the rest by league, the leagues in name order and each league's soonest first. */
export interface ListSection {
  name: SectionName
  games: readonly Game[]
}

/** What the screen shows: what the globe and the events list each read, so they always agree. */
export interface Screen {
  /** The events list's sections in order, Pinned, Live, Upcoming and Final, each with events after its filters; none empty. */
  sections: readonly ListSection[]
  /**
   * Which events may get a score card: in split view only the pinned events (onlyThese); in globe view
   * every event, the pinned ones first, as the card count and the card layout allow.
   */
  cardEvents: { games: readonly string[]; onlyThese: boolean }
  /** The sports with events on the globe, for the list's sport filter, in name order. */
  sports: readonly string[]
  /**
   * The sport the list is narrowed to: the filters' sport while it has events on the globe, else null,
   * every sport (a sport remembered from an earlier visit, or one whose last event has gone).
   */
  sport: string | null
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
  const sports = [...new Set(games.map((game) => game.sport))].sort()
  const sport = filters.sport !== null && sports.includes(filters.sport) ? filters.sport : null
  const shown = (game: Game) => (sport === null || game.sport === sport) && matchesSearch(game, filters.search)
  const sections = [
    { name: 'Pinned', games: pinnedOnGlobe.map((gameId) => byId.get(gameId)!).filter(shown) } satisfies ListSection,
    ...statusOrder.map((status): ListSection => ({
      name: status,
      games: games.filter((game) => game.status === status && !isPinned.has(game.id) && shown(game)).sort(byLeague),
    })),
  ].filter((section: ListSection) => section.games.length > 0)
  return {
    sections,
    cardEvents:
      view === 'split'
        ? { games: pinnedOnGlobe, onlyThese: true }
        : { games: [...pinnedOnGlobe, ...games.filter((game) => !isPinned.has(game.id)).map((game) => game.id)], onlyThese: false },
    sports,
    sport,
    pinnedOnGlobe,
  }
}

/** By league, the leagues in name order, each league's soonest start first. */
const byLeague = (a: Game, b: Game) =>
  a.league.localeCompare(b.league) || Date.parse(a.startTime) - Date.parse(b.startTime) || a.id.localeCompare(b.id)
