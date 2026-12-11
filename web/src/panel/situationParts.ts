import type { Game, GameTeam } from '../games/game'
import type { GameDetails, GameDrive } from './gameDetails'

/** Football's Situation: the team with the ball, the down and distance ("3rd & 7"), and the spot ("DEN 34"). */
export interface FootballSituation { kind: 'football'; team: GameTeam | null; down: string; spot: string | null }

/** Baseball's Situation: the count, the outs, and which bases have runners on (first, second, third). */
export interface BaseballSituation { kind: 'baseball'; balls: number; strikes: number; outs: number; bases: [boolean, boolean, boolean] }

/** A Live game's Situation in the parts the event panel's top shows; null for any other game, or with none. */
export function situationParts(game: Game): FootballSituation | BaseballSituation | null {
  const situation = game.situation
  if (game.status !== 'Live' || !situation) return null
  const teams = game.contest.kind === 'sides' ? [game.contest.away, game.contest.home] : []
  if (situation.downAndDistance) {
    const [down, spot = null] = situation.downAndDistance.split(' at ')
    return { kind: 'football', team: teams.find((team) => team.abbreviation === situation.possession) ?? null, down, spot }
  }
  if (situation.balls !== null && situation.strikes !== null) {
    return {
      kind: 'baseball', balls: situation.balls, strikes: situation.strikes, outs: situation.outs ?? 0,
      bases: [situation.onFirst, situation.onSecond, situation.onThird],
    }
  }
  return null
}

/** A Live football game's drive under way, the last of its details' drives; null between drives. */
export function currentDrive(game: Game, details: GameDetails | null): GameDrive | null {
  if (game.status !== 'Live' || game.sport !== 'Football' || game.contest.kind !== 'sides' || !details) return null
  const drive = details.drives.at(-1)
  return drive && drive.outcome === null ? drive : null
}

/** The yards to go from "3rd & 7"; null for "& Goal", the goal line being the line to gain. */
export function toGo(down: string): number | null {
  const match = /&\s*(\d+)/.exec(down)
  return match ? Number(match[1]) : null
}
