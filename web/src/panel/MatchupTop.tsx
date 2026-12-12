import type { ReactNode } from 'react'
import type { Game, GameSides, GameTeam } from '../games/game'
import { possessionOf } from '../games/possession'
import type { Scorer } from '../games/scorers'
import { ScorePlusTag } from '../games/ScorePlusTag'
import { sidesTopFirst } from '../games/sides'
import { TeamLogoImage } from '../games/TeamLogoImage'
import { panelClock } from './panelClock'
import { Diamond, Dots } from './Situation'
import { situationParts, type BaseballSituation, type FootballSituation } from './situationParts'
import './matchupTop.css'

/**
 * The event panel's top for a game of two sides: the league and the event's note, the teams face to face
 * (logo, rank, name and record), their scores either side of the clock, the Situation under the clock
 * while Live (football's down, distance and spot; baseball's bases, count and outs), so it's seen on every
 * tab, and the venue under it all, over the venue's photo.
 */
export function MatchupTop({ game, contest, scorer, photo, venue }: {
  game: Game
  contest: GameSides
  /** The game's last score, shown as +N over its side's score for a moment; none since the last snapshot. */
  scorer: Scorer | undefined
  /** The venue's photo, behind it all; none without one. */
  photo: ReactNode
  /** The venue's name and place, under the teams. */
  venue: ReactNode
}) {
  const teams = sidesTopFirst(game.sport, contest)
  const ball = possessionOf(game)
  const situation = situationParts(game)
  const scored = (team: GameTeam) => (scorer && contest[scorer.side] === team ? scorer : undefined)
  return (
    <div className="matchup">
      {photo}
      <div className="matchup-league" data-tooltip={game.note ? `${game.league} · ${game.note}` : game.league} data-tooltip-when-clipped>
        {game.league}{game.note && <span className="matchup-note"> · {game.note}</span>}
      </div>
      <div className="matchup-teams">
        <Side team={teams[0]} end="start" ball={teams[0].abbreviation === ball} />
        <Score team={teams[0]} scorer={scored(teams[0])} end="start" />
        <div className="matchup-center">
          <Clock game={game} />
          {situation && <div className="matchup-situation">{situation.kind === 'football' ? <DownSpot situation={situation} /> : <Count situation={situation} />}</div>}
        </div>
        <Score team={teams[1]} scorer={scored(teams[1])} end="end" />
        <Side team={teams[1]} end="end" ball={teams[1].abbreviation === ball} />
      </div>
      <CompactStrip game={game} teams={teams} ball={ball} scored={scored} />
      {venue}
    </div>
  )
}

/** Single-line collapsed ticker strip shown on mobile as the stacked top collapses on scroll. */
function CompactStrip({
  game,
  teams,
  ball,
  scored,
}: {
  game: Game
  teams: [GameTeam, GameTeam]
  ball: string | null
  scored: (team: GameTeam) => Scorer | undefined
}) {
  const { label, main, live } = panelClock(game)
  const firstScorer = scored(teams[0])
  const secondScorer = scored(teams[1])
  return (
    <div className="matchup-compact-strip" aria-hidden="true">
      <span className="matchup-compact-side matchup-compact-side--start">
        <TeamLogoImage team={teams[0]} className="matchup-compact-logo" markClassName="matchup-compact-logo matchup-logo--mark" />
        <span className="matchup-compact-abbrev">{teams[0].abbreviation}</span>
        {teams[0].abbreviation === ball && <span className="possession-dot" />}
        <span className="matchup-compact-score">
          {teams[0].score ?? '–'}
          {firstScorer && <ScorePlusTag key={firstScorer.at} scorer={firstScorer} />}
        </span>
      </span>
      <span className="matchup-compact-clock">
        {label && <span className="matchup-compact-clock-label">{live && <span className="event-panel__clock-dot" />}{label}</span>}
        <span className="matchup-compact-clock-time">{main}</span>
      </span>
      <span className="matchup-compact-side matchup-compact-side--end">
        <span className="matchup-compact-score">
          {teams[1].score ?? '–'}
          {secondScorer && <ScorePlusTag key={secondScorer.at} scorer={secondScorer} />}
        </span>
        {teams[1].abbreviation === ball && <span className="possession-dot" />}
        <span className="matchup-compact-abbrev">{teams[1].abbreviation}</span>
        <TeamLogoImage team={teams[1]} className="matchup-compact-logo" markClassName="matchup-compact-logo matchup-logo--mark" />
      </span>
    </div>
  )
}

/** A team: its logo, its poll ranking if it has one, its full name, and its record; a dot after its name while it has the ball. */
function Side({ team, end, ball }: { team: GameTeam; end: 'start' | 'end'; ball: boolean }) {
  return (
    <div className={`matchup-side matchup-side--${end}`}>
      <TeamLogoImage team={team} className="matchup-logo" markClassName="matchup-logo matchup-logo--mark" />
      <div className="matchup-identity">
        <span className="matchup-name" data-tooltip={team.rank !== null ? `#${team.rank} ${team.fullName}` : team.fullName}
          data-tooltip-when-clipped=".matchup-name-text">
          <span className="matchup-name-swap">
            <span className="matchup-name-text">
              {team.rank !== null && <span className="matchup-rank">#{team.rank} </span>}
              {team.fullName}
            </span>
            <span className="matchup-abbrev" aria-hidden="true">{team.abbreviation}</span>
          </span>
          {ball && <span className="possession-dot" aria-hidden="true" />}
        </span>
        {team.record && <span className="matchup-record">{team.record}</span>}
      </div>
    </div>
  )
}

/** A side's score, with the +N of its last score over it for a moment (see ScorePlusTag). */
function Score({ team, scorer, end }: { team: GameTeam; scorer: Scorer | undefined; end: 'start' | 'end' }) {
  return (
    <span className={`matchup-score matchup-score--${end}`}>
      {team.score ?? '–'}
      {scorer && <ScorePlusTag key={scorer.at} scorer={scorer} />}
    </span>
  )
}

/** The game clock (see panelClock): its label, lit by a dot while it runs, over its time. */
function Clock({ game }: { game: Game }) {
  const { label, main, live } = panelClock(game)
  return (
    <div className="matchup-clock" data-status={game.status}>
      {label && <span className="matchup-clock-label">{live && <span className="event-panel__clock-dot" aria-hidden="true" />}{label}</span>}
      <span className="matchup-clock-time">{main}</span>
    </div>
  )
}

/** Football's down and distance, then the spot, muted. */
function DownSpot({ situation }: { situation: FootballSituation }) {
  return <span className="matchup-down"><strong>{situation.down}</strong>{situation.spot && <span className="matchup-spot"> · {situation.spot}</span>}</span>
}

/** Baseball's bases, count and outs, in a line. */
function Count({ situation }: { situation: BaseballSituation }) {
  return (
    <span className="matchup-count">
      <Diamond bases={situation.bases} />
      <strong aria-label={`Count ${situation.balls}-${situation.strikes}`}>{situation.balls}-{situation.strikes}</strong>
      <Dots label="Outs" count={situation.outs} of={3} />
    </span>
  )
}
