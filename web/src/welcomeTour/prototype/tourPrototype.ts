/**
 * THROWAWAY UI PROTOTYPE — Welcome tour redesign.
 *
 * Plan: Four radically different variants of the welcome tour for the latest ScoreMap,
 * switchable via `?tourProto=` (A, B, C, D) on the live app route.
 */
import type { Game } from '../../games/game'
import type { Camera } from '../../globe/camera'
import type { LeagueList } from '../../settings/leagues'
import type { View, ViewerSettings } from '../../settings/viewerSettings'
import type { ShownScoreCard } from '../../globe/scoreCardMarkers'

export type TourProtoVariant = 'A' | 'B' | 'C' | 'D'

export interface TourProtoMeta {
  id: TourProtoVariant
  name: string
  shortName: string
  summary: string
}

export const tourProtoVariants: readonly TourProtoMeta[] = [
  {
    id: 'A',
    name: 'Floating Coach',
    shortName: 'Coach',
    summary: 'Compact floating bar over a live globe with spotlights & live List view',
  },
  {
    id: 'B',
    name: 'Sandbox Missions',
    shortName: 'Missions',
    summary: 'Unlocked globe with a non-blocking 4-mission corner checklist',
  },
  {
    id: 'C',
    name: 'Visual Deck',
    shortName: 'Deck',
    summary: '4-slide visual showcase with live mini-demos & 1-tap setup',
  },
  {
    id: 'D',
    name: "Director's Cut",
    shortName: 'Director',
    summary: 'Left-docked tour that flies the 3D camera to stadiums & opens views on cue',
  },
] as const

const variantIds = new Set<string>(tourProtoVariants.map((v) => v.id))

/** Reads `?tourProto=` from the URL; returns null when absent or in production builds. */
export function readTourProtoParam(search: string = window.location.search): TourProtoVariant | null {
  if (!import.meta.env.DEV) return null
  const raw = new URLSearchParams(search).get('tourProto')
  if (raw === null) return null
  const upper = raw.trim().toUpperCase()
  return variantIds.has(upper) ? (upper as TourProtoVariant) : 'A'
}

/** Writes `?tourProto=` in place (or removes it when null) without reloading. */
export function writeTourProtoParam(variant: TourProtoVariant | null): void {
  const url = new URL(window.location.href)
  if (variant === null) url.searchParams.delete('tourProto')
  else url.searchParams.set('tourProto', variant)
  window.history.replaceState(null, '', url)
}

export function nextTourProtoVariant(current: TourProtoVariant, delta: 1 | -1): TourProtoVariant {
  const index = tourProtoVariants.findIndex((v) => v.id === current)
  const next = (index + delta + tourProtoVariants.length) % tourProtoVariants.length
  return tourProtoVariants[next].id
}

export function tourProtoMeta(variant: TourProtoVariant): TourProtoMeta {
  return tourProtoVariants.find((v) => v.id === variant) ?? tourProtoVariants[0]
}

/**
 * Marks one of the tour's games as Hot so viewers can see the holographic hot-event
 * indicator live on the globe during the prototype tour.
 */
export function withPrototypeHotGame(games: readonly Game[]): Game[] {
  return games.map((game) =>
    game.id === 'tour-nfl-nyg'
      ? { ...game, hot: true, clock: 'Q4 2:14' }
      : game,
  )
}

/** Pittsburgh's Acrisure Stadium at street-level 3D zoom, for demonstrating "Zoom to venue". */
export const stadiumCamera: Camera = {
  longitude: -80.0158,
  latitude: 40.4468,
  zoom: 15.6,
}

/** Shared props passed to every prototype welcome tour variant. */
export interface TourVariantProps {
  leagueList: LeagueList
  settings: ViewerSettings
  onChangeSettings: (settings: ViewerSettings) => void
  view: View
  onChangeView: (view: View) => void
  selectedGameId: string | null
  onSelectGame: (gameId: string) => void
  onCloseGame: () => void
  pinnedIds: readonly string[]
  onTogglePin: (gameId: string) => void
  scoreCards: () => ShownScoreCard[]
  gameToTry: string
  onFlyTo: (camera: Camera) => void
  defaultCamera: Camera
  onFinish: () => void
  onStateLabel: (label: string) => void
  onSpotlightRail: (on: boolean) => void
  onUnlockGlobe: (unlocked: boolean) => void
}
