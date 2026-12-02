import type { Game, GameTeam } from '../games/game'
import type { TourGame } from '../welcomeTour/tourGame'

/** A day of Past events, in the viewer's time zone, as the server takes it. */
export interface PastDay {
  day: string
  timeZone: string
}

/**
 * Where the event panel's event lives, which its details are looked up by: the welcome tour's own
 * made-up game, or an event on the live or demo board, among a day's Past events for one of them
 * (`pastDay`), and shown from its event link alone when it has no place there (`eventLink`).
 */
export type EventReference =
  | { kind: 'tour'; game: TourGame }
  | { kind: 'board'; demo: boolean; pastDay: PastDay | null; eventLink: string | null }

function isTourGame(game: Game): game is TourGame {
  return 'tourPlay' in game
}

/** The reference to `game`, as the page now shows it. */
export function eventReference(game: Game, { demo, pastDay, outsideBoard }: { demo: boolean; pastDay: PastDay | null; outsideBoard: boolean }): EventReference {
  if (isTourGame(game)) return { kind: 'tour', game }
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

function tourDetailsBody({ id, league, sport, status, period, note, contest, tourPlay }: TourGame): string {
  const team = ({ abbreviation, fullName, logoUrl }: GameTeam) => ({ abbreviation, fullName, logoUrl })
  const { phase, scores, clock } = tourPlay
  return JSON.stringify({
    id, league, status, period, note, phase,
    contest: { kind: contest.kind, home: team(contest.home), away: team(contest.away) },
    homeScore: scores.home, awayScore: scores.away,
    minute: clock.kind === 'minute' ? clock.minute : null,
    footballPlays: sport === 'Football' ? tourPlay.count : null,
  })
}

/**
 * The request for the details of `game`, where `reference` says it lives: the facts they're made from
 * for a tour game, else its id on its board, day or event link.
 */
export function detailsRequest({ id, league }: Pick<Game, 'id' | 'league'>, reference: EventReference): DetailsRequest {
  if (reference.kind === 'tour') {
    const body = tourDetailsBody(reference.game)
    return {
      key: `tour:${new URLSearchParams({ id, league })}`,
      url: '/api/tour-game-details',
      body,
      watchRefreshesFinal: false,
    }
  }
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
