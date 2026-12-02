import { accentColor } from '../settings/gameColor'
import { theme as defaultTheme, type Theme } from '../theme/tokens'

/**
 * A cluster's color (card clusters and venue clusters alike): the color its games share (see
 * gameColor), or the theme's accent when their colors differ, so a cluster's color never misleads.
 */
export function clusterColor(games: readonly { color: string }[], theme: Theme = defaultTheme): string {
  const colors = new Set(games.map((game) => game.color))
  return colors.size === 1 ? [...colors][0] : accentColor(theme)
}
