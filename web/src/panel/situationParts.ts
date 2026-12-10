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

/** The plays a kickoff follows: an extra point or two-point try (made or not), a field goal made, a safety. */
const beforeKickoff = /extra point|two-point|field goal is good|\bsafety\b/i

/** A half's or overtime's first snap still to come: the clock at its full length. */
const periodStart = /^(Q1|Q3|OT)\s+(15|10):00$/

/**
 * Whether a Live football game is waiting on a kickoff: no down, the clock not stopped for a break, and either
 * a half or overtime about to start or its last play the try, field goal or safety a kickoff follows. ESPN
 * gives no down for a kickoff.
 */
export function awaitingKickoff(game: Game): boolean {
  if (game.status !== 'Live' || game.sport !== 'Football' || game.situation?.downAndDistance) return false
  const clock = game.clock ?? ''
  if (!/\d:\d{2}$/.test(clock)) return false
  return periodStart.test(clock) || beforeKickoff.test(game.situation?.lastPlay ?? '')
}

/** A Live football game's drive under way, the last of its details' drives; null between drives. */
export function currentDrive(game: Game, details: GameDetails | null): GameDrive | null {
  if (game.status !== 'Live' || game.sport !== 'Football' || game.contest.kind !== 'sides' || !details) return null
  const drive = details.drives.at(-1)
  return drive && drive.outcome === null ? drive : null
}

/** A spot ("NAVY 36", "50") as yards from the driving team's own goal line; null if it can't be read. */
export function yardsFromOwnGoal(spot: string | null, driving: string): number | null {
  if (!spot) return null
  const match = /^(?:(\S+) )?(\d+)$/.exec(spot.trim())
  if (!match) return null
  const yards = Number(match[2])
  return match[1] === undefined || match[1] === driving ? yards : 100 - yards
}

/** The yards to go from "3rd & 7"; null for "& Goal", the goal line being the line to gain. */
export function toGo(down: string): number | null {
  const match = /&\s*(\d+)/.exec(down)
  return match ? Number(match[1]) : null
}

const ordinals = ['1st', '2nd', '3rd', '4th']

/**
 * The down after a drive's last play, from its down before it, the yards it gained and where the ball is
 * now (yards from the driving team's goal line): for a game whose Situation isn't the drive's, as in a
 * scenario. Null when it can't be read, or after a 4th down.
 */
export function downAfter(before: string | null, gained: number | null, ball: number | null): string | null {
  const match = before && /^(\d)\D+&\s*(Goal|\d+)/.exec(before)
  if (!match || gained === null || ball === null) return null
  const goal = match[2] === 'Goal'
  const distance = goal ? 100 - (ball - gained) : Number(match[2])
  if (gained >= distance) return ball + 10 >= 100 ? '1st & Goal' : '1st & 10'
  const down = Number(match[1]) + 1
  return down > 4 ? null : `${ordinals[down - 1]} & ${goal ? 'Goal' : distance - gained}`
}
