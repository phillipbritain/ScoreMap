import type { Game, SituationPlayer } from '../games/game'
import type { GameDetails, GameStatSection } from './gameDetails'

/** One figure on a player's line, as a stadium's board labels it ("AVG", ".285"). */
export interface AtBatStat {
  label: string
  value: string
}

/** The batter or the pitcher, their side (its abbreviation; null when it can't be told) and their figures. */
export interface AtBatLine {
  role: 'At bat' | 'Pitching'
  player: SituationPlayer
  team: string | null
  stats: AtBatStat[]
}

/**
 * A Live baseball game's batter, then its pitcher, with the figures a stadium's board shows for each: the
 * batter's game so far ("1-3"), average, home runs and runs batted in; the pitcher's pitch count, innings,
 * strikeouts and ERA. The game's figures come from the box score, where the player's row is found by the
 * name it lists them by, the season's home runs and runs batted in from the situation; a player not in the
 * box score yet has what the feed sums up instead. A player the feed gives no team takes the side the half
 * inning says. None but Live baseball, or when the feed names neither.
 */
export function atBat(game: Game, details: GameDetails | null): AtBatLine[] {
  const situation = game.status === 'Live' && game.sport === 'Baseball' ? game.situation : null
  if (!situation || game.contest.kind !== 'sides') return []
  const { home, away } = game.contest
  const batting = situation.batter?.team ?? situation.possession
  const other = batting === home.abbreviation ? away.abbreviation : batting === away.abbreviation ? home.abbreviation : null
  const fielding = situation.pitcher?.team ?? other
  const lines: AtBatLine[] = []
  if (situation.batter) {
    const player = situation.batter
    const row = boxRow(details, batting, 'Hitting', player)
    const season = player.season
    lines.push({
      role: 'At bat', player, team: batting,
      stats: present([
        ['Today', row ? hitsOfAtBats(row) : firstPart(player.summary)],
        ['AVG', row?.('AVG') ?? season?.average],
        ['HR', season?.homeRuns],
        ['RBI', season?.runsBattedIn],
      ]),
    })
  }
  if (situation.pitcher) {
    const player = situation.pitcher
    const row = boxRow(details, fielding, 'Pitching', player)
    lines.push({
      role: 'Pitching', player, team: fielding,
      stats: row
        ? present([['PC', row('PC-ST')?.split('-')[0]], ['IP', row('IP')], ['K', row('K')], ['ERA', row('ERA')]])
        : present([['Today', player.summary]]),
    })
  }
  return lines
}

type Row = (column: string) => string | null

/** The player's row in their side's box score table ("Hitting"), read by column; null where it isn't. */
function boxRow(details: GameDetails | null, team: string | null, table: string, player: SituationPlayer): Row | null {
  const section: GameStatSection | undefined = details?.stats
    .find((side) => side.team === team)?.sections.find((each) => each.name === table)
  const names = [player.shortName, player.name].filter(Boolean)
  const found = section?.players.find((each) => names.includes(each.name))
  if (!section || !found?.values.length) return null
  return (column) => {
    const value = found.values[section.columns.indexOf(column)]
    return value?.trim() ? value.trim() : null
  }
}

/** A batter's hits of at-bats ("1-3"), as ESPN's board writes them. */
const hitsOfAtBats = (row: Row) => (row('H') !== null && row('AB') !== null ? `${row('H')}-${row('AB')}` : null)

/** The feed's summary up to its first comma: a batter's "1-3" of "1-3, HR". */
const firstPart = (summary: string | null) => summary?.split(',')[0].trim() || null

const present = (stats: [string, string | null | undefined][]): AtBatStat[] =>
  stats.filter((stat): stat is [string, string] => !!stat[1]).map(([label, value]) => ({ label, value }))
