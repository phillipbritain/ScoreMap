import type { Game } from './game'

/** One of a two-sided game's sides. */
export type Side = 'home' | 'away'

/** A score: the side that scored and how many points it added. */
export interface Score {
  side: Side
  points: number
}

/**
 * The side that last scored in a game, how many points, and when (the clock liveGames reads:
 * performance.now() in the app): what the score card, the event panel and the list card show as +N
 * for a moment (see spotlightMs), kept for each game since the last snapshot in what just happened
 * (see justHappened.ts).
 */
export interface Scorer extends Score {
  at: number
}

/** How long a scorer's +N shows, from when it scored. */
export const spotlightMs = 3_000

/**
 * The score made between two states of a two-sided game: the one side whose score went up, and by how
 * much. Null when neither did or both did (a correction, or two scores in one change, can't be told
 * apart), or when the game has no two sides (a field or a fight card).
 */
export function scoring(before: Game, after: Game): Score | null {
  if (before.contest.kind !== 'sides' || after.contest.kind !== 'sides') return null
  const home = rise(before.contest.home.score, after.contest.home.score)
  const away = rise(before.contest.away.score, after.contest.away.score)
  if ((home > 0) === (away > 0)) return null
  return home > 0 ? { side: 'home', points: home } : { side: 'away', points: away }
}

/** How far a score went up; 0 when it didn't, or either isn't a number. */
const rise = (before: string | null, after: string | null): number => {
  const was = Number(before ?? 0)
  const is = Number(after)
  return after !== null && Number.isFinite(was) && Number.isFinite(is) && is > was ? is - was : 0
}

/**
 * How far into its spotlight a scorer is, as of now: what its +N's animation starts from, so a
 * score drawn again partway through (a card redrawn for its clock, a panel opened) carries on rather
 * than starting over. Null once the spotlight is over, or with no scorer.
 */
export function spotlightElapsed(scorer: Pick<Scorer, 'at'> | undefined, now: number): number | null {
  if (!scorer) return null
  const elapsed = Math.max(0, now - scorer.at)
  return elapsed < spotlightMs ? elapsed : null
}
