import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Game, GameSides, GameTeam } from '../games/game'
import { possessionOf } from '../games/possession'
import { spotlightElapsed } from '../games/scorers'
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
export function MatchupTop({ game, contest, scoredAt, photo, venue }: {
  game: Game
  contest: GameSides
  /** When the side that last scored did (the clock's time), to light it up for a moment; none since the last snapshot. */
  scoredAt: { team: GameTeam; at: number } | null
  /** The venue's photo, behind it all; none without one. */
  photo: ReactNode
  /** The venue's name and place, under the teams. */
  venue: ReactNode
}) {
  const teams = sidesTopFirst(game.sport, contest)
  const ball = possessionOf(game)
  const situation = situationParts(game)
  const lit = (team: GameTeam) => (scoredAt?.team === team ? scoredAt.at : null)
  return (
    <div className="matchup">
      {photo}
      <div className="matchup-league" data-tooltip={game.note ? `${game.league} · ${game.note}` : game.league} data-tooltip-when-clipped>
        {game.league}{game.note && <span className="matchup-note"> · {game.note}</span>}
      </div>
      <div className="matchup-teams">
        <Side team={teams[0]} end="start" ball={teams[0].abbreviation === ball} scoredAt={lit(teams[0])} />
        <Score team={teams[0]} scoredAt={lit(teams[0])} />
        <div className="matchup-center">
          <Clock game={game} />
          {situation && <div className="matchup-situation">{situation.kind === 'football' ? <DownSpot situation={situation} /> : <Count situation={situation} />}</div>}
        </div>
        <Score team={teams[1]} scoredAt={lit(teams[1])} />
        <Side team={teams[1]} end="end" ball={teams[1].abbreviation === ball} scoredAt={lit(teams[1])} />
      </div>
      {venue}
    </div>
  )
}

/**
 * Lights an element up for a moment when its side scores (scoredAt, the clock's time), as its score card's
 * row is: set on the element rather than rendered, so each score starts the light afresh and a panel opened
 * partway through one carries on from there (see spotlightElapsed).
 */
function useScoredLight<T extends HTMLElement>(scoredAt: number | null) {
  const element = useRef<T>(null)
  useLayoutEffect(() => {
    const node = element.current
    if (!node) return
    node.classList.remove('matchup--scored')
    const elapsed = spotlightElapsed(scoredAt === null ? undefined : { side: 'home', at: scoredAt }, performance.now())
    if (elapsed === null) return
    // Reading layout between removing and adding the class restarts a light already playing.
    void node.offsetWidth
    node.style.setProperty('--scorer-spotlight-delay', `${-elapsed}ms`)
    node.classList.add('matchup--scored')
  }, [scoredAt])
  return element
}

/** A team: its logo, its poll ranking if it has one, its name, and its record; a dot after its name while it has the ball. */
function Side({ team, end, ball, scoredAt }: { team: GameTeam; end: 'start' | 'end'; ball: boolean; scoredAt: number | null }) {
  const element = useScoredLight<HTMLDivElement>(scoredAt)
  const name = team.nickname ?? team.fullName
  return (
    <div ref={element} className={`matchup-side matchup-side--${end}`}>
      <TeamLogoImage team={team} className="matchup-logo" markClassName="matchup-logo matchup-logo--mark" />
      <span className="matchup-name" data-tooltip={team.rank !== null ? `#${team.rank} ${team.fullName}` : team.fullName}
        data-tooltip-when-clipped=".matchup-name-text">
        <span className="matchup-name-text">
          {team.rank !== null && <span className="matchup-rank">#{team.rank} </span>}
          {name}
        </span>
        {ball && <span className="possession-dot" aria-hidden="true" />}
      </span>
      {team.record && <span className="matchup-record">{team.record}</span>}
    </div>
  )
}

function Score({ team, scoredAt }: { team: GameTeam; scoredAt: number | null }) {
  const element = useScoredLight<HTMLSpanElement>(scoredAt)
  return <span ref={element} className="matchup-score">{team.score ?? '–'}</span>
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
