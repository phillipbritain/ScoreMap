import type { Game } from '../games/game'

/** A day of Past events, in the viewer's time zone, as the server takes it. */
export interface PastDay {
  day: string
  timeZone: string
}

/**
 * Where the event panel's event lives, which its details are looked up by: on the live or demo board,
 * among a day's Past events for one of them (`pastDay`), or shown from its event link alone when it
 * has no place there (`eventLink`).
 */
export interface EventReference {
  kind: 'board'
  demo: boolean
  pastDay: PastDay | null
  eventLink: string | null
}

/** The reference to `game`, as the page now shows it. */
export function eventReference(game: Game, { demo, pastDay, outsideBoard }: { demo: boolean; pastDay: PastDay | null; outsideBoard: boolean }): EventReference {
  return { kind: 'board', demo, pastDay, eventLink: outsideBoard ? game.eventLinkId ?? null : null }
}

/** The request for an event's details. */
export interface DetailsRequest {
  /** The same while the request is for the same event's details, so those shown stay as it changes. */
  key: string
  url: string
  /** The JSON body to POST, or null to GET. */
  body: string | null
  /** Whether a Final event's details refresh while its Watch tab is open: only on the live board. */
  watchRefreshesFinal: boolean
}

/** The request for the details of `game`, where `reference` says it lives. */
export function detailsRequest({ id, league }: Pick<Game, 'id' | 'league'>, reference: EventReference): DetailsRequest {
  const { demo, pastDay, eventLink } = reference
  const query = new URLSearchParams({
    id,
    league,
    ...(eventLink ? { eventLink } : {}),
    ...(demo ? { demo: 'true' } : {}),
    ...(pastDay ? { day: pastDay.day, timeZone: pastDay.timeZone } : {}),
  }).toString()
  const url = `/api/game-details?${query}`
  return { key: url, url, body: null, watchRefreshesFinal: !demo }
}
