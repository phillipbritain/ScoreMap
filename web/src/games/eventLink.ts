import { demoQuery } from '../demo/demo'
import type { Game, GameStatus } from './game'

const eventQuery = 'event'
const entryKey = 'scoreMapEvent'

interface EventHistoryEntry {
  id: string
  tab?: string
  status: GameStatus
  detailsOpen: boolean
}

export type LinkedEvent = Game | { status: 'Disrupted' }

export function eventLinkId(game: Game): string {
  return game.eventLinkId ?? game.id
}

/** A reload can recover the tab from this history entry. A new visit starts on the first tab. */
export function openingEvent() {
  const url = new URL(window.location.href)
  const id = url.searchParams.get(eventQuery)
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  const reload = navigation?.type === 'reload'
  const saved = window.history.state?.[entryKey] as EventHistoryEntry | undefined
  const entry = reload && saved?.id === id ? saved : undefined
  return { id, reload, tab: entry?.tab, status: entry?.status, detailsOpen: entry?.detailsOpen }
}

export function replaceEventInAddress(id: string | null, entry?: Omit<EventHistoryEntry, 'id' | 'tab'>, reset = false) {
  const url = new URL(window.location.href)
  const state = { ...window.history.state }
  if (!reset && url.searchParams.get(eventQuery) === id && (id === null || state[entryKey]?.id === id)) return
  if (id === null) {
    url.searchParams.delete(eventQuery)
    delete state[entryKey]
  } else {
    url.searchParams.set(eventQuery, id)
    state[entryKey] = { ...entry, id }
  }
  window.history.replaceState(state, '', url)
}

export function rememberEventPanel(id: string, change: Pick<EventHistoryEntry, 'tab'> | Pick<EventHistoryEntry, 'detailsOpen'>) {
  const saved = window.history.state?.[entryKey] as EventHistoryEntry | undefined
  if (saved?.id === id) {
    window.history.replaceState({ ...window.history.state, [entryKey]: { ...saved, ...change } }, '')
  }
}

/** The event on its own, with the demo flag when its board is the demo's. */
export function sharedEventAddress(href: string, id: string, demo: boolean): string {
  const url = new URL(href)
  url.search = ''
  url.hash = ''
  if (demo) url.searchParams.set(demoQuery, '')
  url.searchParams.set(eventQuery, id)
  return url.href
}

export async function fetchLinkedEvent(id: string, demo: boolean, signal: AbortSignal): Promise<LinkedEvent | null> {
  const query = new URLSearchParams({ id, ...(demo ? { demo: 'true' } : {}) })
  const response = await fetch(`/api/event-link?${query}`, { signal })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Event lookup failed')
  return response.json()
}

export function eventShareTitle(game: Game): string {
  const { contest } = game
  const name = contest.kind === 'sides' ? `${contest.away.fullName} v ${contest.home.fullName}` : game.note || game.league
  return `${name} on ScoreMap`
}
