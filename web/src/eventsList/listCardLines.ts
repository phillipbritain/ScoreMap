import type { Game, GameTeam } from '../games/game'
import { progressLine, type Viewer } from '../games/progressLine'
import { sidesTopFirst } from '../games/sides'
import { scoreCard } from '../globe/scoreCard'

/**
 * A row of a list card: a team (drawn with its logo, or its mark without one), or a field's entrant or a
 * bout's side (its flag or logo by address), with its name, its poll place and its score. A losing side
 * of a Final event is faded, so the winner stands out.
 */
export interface ListCardRow {
  key: string
  name: string
  rank: string | null
  score: string
  team: GameTeam | null
  logoUrl: string | null
  lost: boolean
}

/**
 * A list card's rows, top first: two sides by their full names, or, as a score card has them, a field's
 * top three or a fight card's bout on now (see scoreCard).
 */
export function listCardRows(game: Game): ListCardRow[] {
  if (game.contest.kind !== 'sides') {
    return scoreCard(game).rows.map((row, i) => ({
      key: `${i}-${row.label}`,
      name: row.label,
      rank: row.rank ?? null,
      score: row.score,
      team: null,
      logoUrl: row.logoUrl,
      lost: false,
    }))
  }
  const sides = sidesTopFirst(game.sport, game.contest)
  const loser = game.status === 'Final' ? losingSide(sides) : null
  return sides.map((team, i) => ({
    key: team.abbreviation || String(i),
    name: team.fullName,
    rank: team.rank === null ? null : String(team.rank),
    score: team.score ?? '',
    team,
    logoUrl: team.logoUrl,
    lost: i === loser,
  }))
}

/** Which of two sides lost: the one with the lower score; none when level or either score isn't a number. */
function losingSide([top, bottom]: [GameTeam, GameTeam]): number | null {
  const [a, b] = [top, bottom].map((team) => Number.parseFloat(team.score ?? ''))
  if (Number.isNaN(a) || Number.isNaN(b) || a === b) return null
  return a < b ? 0 : 1
}

/**
 * Where a Live event stands right now, in one line: football's possession and down and distance, or
 * baseball's count, outs and runners on. Null for any other event, one not Live, or one with neither: the
 * last play the feed gives isn't shown.
 */
export function situationLine(game: Pick<Game, 'status' | 'situation'>): string | null {
  const s = game.situation
  if (game.status !== 'Live' || !s) return null
  if (s.downAndDistance) return s.possession ? `${s.possession} · ${s.downAndDistance}` : s.downAndDistance
  if (s.balls !== null && s.strikes !== null) {
    const outs = s.outs ?? 0
    const on = [s.onFirst && '1st', s.onSecond && '2nd', s.onThird && '3rd'].filter(Boolean)
    return `${s.balls}-${s.strikes}, ${outs} out${outs === 1 ? '' : 's'}${on.length ? ` · on ${on.join(', ')}` : ''}`
  }
  return null
}

/**
 * Where an event stands, as its list card's top line has it beside its league: a Live event's clock,
 * an Upcoming event's start time in the viewer's time (with its weekday when it isn't today, `now`'s
 * day), or a Final event's final line ("Final", "Final/OT").
 */
export function statusLine(game: Pick<Game, 'status' | 'delayed' | 'clock' | 'startTime'>, now: number, viewer: Viewer = {}): string | null {
  const line = progressLine(game, 'short', viewer)
  if (game.status !== 'Upcoming') return line
  const day = (time: number) => new Date(time).toLocaleDateString('en-CA', { timeZone: viewer.timeZone })
  const start = Date.parse(game.startTime)
  if (day(start) === day(now)) return line
  const weekday = new Date(start).toLocaleDateString(viewer.locale, { timeZone: viewer.timeZone, weekday: 'short' })
  return `${weekday} ${line}`
}
