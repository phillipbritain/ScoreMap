import type { Game } from './game'

/**
 * The side in possession of a Live game (see GLOSSARY.md, "Possession"), by its abbreviation: football's
 * team with the ball, the batting side in baseball and cricket, tennis's server. Null when it isn't Live
 * or no side is.
 */
export function possessionOf({ status, situation }: Pick<Game, 'status' | 'situation'>): string | null {
  return status === 'Live' ? situation?.possession ?? null : null
}
