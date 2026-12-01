import type { Game } from '../games/game'
import { sports, theme as defaultTheme, type Sport, type Theme } from '../theme/tokens'

/** What a game's color depends on. */
export type ColoredGame = Pick<Game, 'sport'>

/**
 * The color a game shows in wherever it's drawn: its small pin, its score card, its trail, its
 * pulses, its list card, the legend and the event panel. The theme's color for its sport, whatever its
 * status (ADR-0037): color stands for sport, status shows by glow and brightness (ADR-0012). A sport the
 * theme has no color for takes the theme's accent.
 */
export function gameColor(game: ColoredGame, theme: Theme = defaultTheme): string {
  return isSport(game.sport) ? theme.palette.sports[game.sport] : accentColor(theme)
}

const isSport = (sport: string): sport is Sport => (sports as readonly string[]).includes(sport)

/** The theme's accent: Live's color. A cluster of games of different sports shows in it. */
export const accentColor = (theme: Theme = defaultTheme): string => theme.palette.live.main
