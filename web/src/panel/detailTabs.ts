import type { Game } from '../games/game'

/** A tab of the event panel's details (see GLOSSARY.md, "Event details"). */
export type DetailTab =
  | 'Gamecast' | 'Summary' | 'Box Score' | 'Play-by-Play' | 'Team Stats' | 'Match Stats' | 'Player Stats'
  | 'Commentary' | 'Lineups' | 'Table'
  | 'Score' | 'Scoring' | 'Stats'
  | 'Watch'

/** The sports whose games of two sides get ESPN's game-page tabs, trimmed (see detailTabs). */
export const espnTabSports = ['Football', 'Basketball', 'Hockey', 'Baseball', 'Soccer', 'Rugby']

/** Whether a game has ESPN's game-page tabs (see detailTabs). */
export const hasEspnTabs = (game: Game) => game.contest.kind === 'sides' && espnTabSports.includes(game.sport)

/**
 * A game's tabs, in order. A game of two sides in football, basketball, hockey, baseball, soccer or rugby
 * has ESPN's game-page tabs, trimmed (no Recap, and Watch for Videos):
 *   Football, Basketball, Hockey: Gamecast · Box Score · Play-by-Play · Team Stats · Watch
 *   Baseball:                     Gamecast · Box Score · Play-by-Play · Watch
 *   Soccer:                       Gamecast · Team Stats · Player Stats · Commentary · Watch
 *   Rugby:                        Summary · Match Stats · Player Stats · Lineups · Table · Watch
 * Before it starts, only Gamecast (rugby's Summary, Lineups and Table) and Watch. Any other game keeps
 * ScoreMap's own: tennis's score by set (Score), the scoring plays (Scoring) of any other game of two
 * sides, the player stats (Stats), and Watch.
 */
export function detailTabs(game: Game): DetailTab[] {
  if (hasEspnTabs(game)) {
    const upcoming = game.status === 'Upcoming'
    if (game.sport === 'Rugby') return upcoming ? ['Summary', 'Lineups', 'Table', 'Watch'] : ['Summary', 'Match Stats', 'Player Stats', 'Lineups', 'Table', 'Watch']
    if (upcoming) return ['Gamecast', 'Watch']
    if (game.sport === 'Baseball') return ['Gamecast', 'Box Score', 'Play-by-Play', 'Watch']
    if (game.sport === 'Soccer') return ['Gamecast', 'Team Stats', 'Player Stats', 'Commentary', 'Watch']
    return ['Gamecast', 'Box Score', 'Play-by-Play', 'Team Stats', 'Watch']
  }
  const sides = game.contest.kind === 'sides'
  const tabs: DetailTab[] = []
  if (sides && game.sport === 'Tennis' && game.scoreline) tabs.push('Score')
  if (sides && game.sport !== 'Tennis') tabs.push('Scoring')
  tabs.push('Stats', 'Watch')
  return tabs
}
