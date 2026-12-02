import type { Game, GameStatus } from './game'
import type { FindEvent, OpenEventStorage, SavedOpenEvent } from './openingEventLifecycle'

/**
 * The open event panel, kept in the tab's session storage so a refresh opens it again: not in the
 * address, and gone with the tab.
 */
const openEventKey = 'scoremap.openEvent'

interface OpenEvent {
  id: string
  tab?: string
  status: GameStatus
}

export type LinkedEvent = Game | { status: 'Disrupted' }

/** The id an event is known by across the running game board and Past events (see the server's event links). */
export function eventLinkId(game: Game): string {
  return game.eventLinkId ?? game.id
}

function savedOpenEvent(): OpenEvent | undefined {
  try {
    const saved = sessionStorage.getItem(openEventKey)
    return saved ? (JSON.parse(saved) as OpenEvent) : undefined
  } catch {
    return undefined
  }
}

function saveOpenEvent(event: OpenEvent | null) {
  try {
    if (event) sessionStorage.setItem(openEventKey, JSON.stringify(event))
    else sessionStorage.removeItem(openEventKey)
  } catch {
    // A refresh will just open no event panel.
  }
}

/** The event panel open when the tab was last refreshed or left, if any, with its tab and its status then. */
export function openingEvent(): SavedOpenEvent {
  const saved = savedOpenEvent()
  return { id: saved?.id ?? null, reload: saved !== undefined, tab: saved?.tab, status: saved?.status }
}

/**
 * Keeps which event panel is open, or none, for a refresh, with the event's status as it opened. The
 * same event again keeps what was saved with it, its tab too.
 */
export function rememberOpenEvent(id: string | null, status?: GameStatus) {
  if (id === null || status === undefined) return saveOpenEvent(null)
  if (savedOpenEvent()?.id !== id) saveOpenEvent({ id, status })
}

/** Keeps the open event panel's tab, for a refresh. */
export function rememberEventPanel(id: string, { tab }: { tab: string }) {
  const saved = savedOpenEvent()
  if (saved?.id === id) saveOpenEvent({ ...saved, tab })
}

export async function fetchLinkedEvent(id: string, demo: boolean, signal: AbortSignal): Promise<LinkedEvent | null> {
  const query = new URLSearchParams({ id, ...(demo ? { demo: 'true' } : {}) })
  const response = await fetch(`/api/event-link?${query}`, { signal })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Event lookup failed')
  return response.json()
}

/** The browser's own: the open event panel kept in the tab's session storage. */
export const sessionOpenEvents: OpenEventStorage = {
  load: openingEvent,
  remember: rememberOpenEvent,
  rememberTab: (id, tab) => rememberEventPanel(id, { tab }),
}

/** Looks events up by their event link on the server: the running game board's, or a demo's. */
export function serverEventLinks(demo: boolean): FindEvent {
  return (id, signal) => fetchLinkedEvent(id, demo, signal)
}
