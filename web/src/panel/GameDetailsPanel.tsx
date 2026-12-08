import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import type { Game, GameScoreline, GameSides, GameTeam } from '../games/game'
import { sidesTopFirst } from '../games/sides'
import { TeamLogoImage } from '../games/TeamLogoImage'
import { useSlidingThumb } from '../motion/useSlidingThumb'
import { RailIcon } from '../rail/railIcons'
import { TeamSelector } from './TeamSelector'
import type { GameDetails, GameDrive, GameDrivePlay, GameScoringPlay, GameStatTeam } from './gameDetails'
import { GameVideos } from './GameVideos'
import { streamLinks } from './streamLinks'
import './gameDetailsPanel.css'

type DetailTab = 'Score' | 'Scoring' | 'Drives' | 'Stats' | 'Watch'

export function GameDetailsPanel({ game, details, failed, locked = false, onVideosVisibility, initialTab, onTabChange }: {
  game: Game
  initialTab?: string
  onTabChange?: (tab: string) => void
  details: GameDetails | null
  failed: boolean
  /** Whether its tabs can't be used yet, as in the welcome tour before Event details. */
  locked?: boolean
  /** Whether the Watch tab is showing, so its highlights can be refreshed. */
  onVideosVisibility?: (visible: boolean) => void
}) {
  const contest = game.contest.kind === 'sides' ? game.contest : null
  const periodSport = ['Football', 'Basketball', 'Baseball', 'Hockey'].includes(game.sport)
  const tabs: DetailTab[] = []
  const scoreline = game.sport === 'Tennis' ? game.scoreline : null
  if (contest && (periodSport || scoreline)) tabs.push('Score')
  if (contest && game.sport !== 'Tennis') tabs.push('Scoring')
  if (contest && game.sport === 'Football') tabs.push('Drives')
  tabs.push('Stats', 'Watch')

  const [selected, setSelected] = useState(() => tabs.find((tab) => tab === initialTab) ?? tabs[0])
  const tabList = useRef<HTMLDivElement>(null)
  const id = useId()
  const active = tabs.includes(selected) ? selected : tabs[0]
  // The open tab's line, sliding from tab to tab.
  const thumb = useSlidingThumb(tabList, 'button[aria-selected="true"]', `${active} ${tabs.join()}`)
  const showingWatch = active === 'Watch' && !locked
  useEffect(() => onVideosVisibility?.(showingWatch), [onVideosVisibility, showingWatch])

  function selectTab(tab: DetailTab) {
    setSelected(tab)
    onTabChange?.(tab)
  }

  function moveFocus(event: KeyboardEvent, index: number) {
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break
      case 'ArrowRight': next = (index + 1) % tabs.length; break
      case 'Home': next = 0; break
      case 'End': next = tabs.length - 1; break
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
    selectTab(tabs[next])
    tabList.current?.querySelectorAll('button')[next]?.focus()
  }

  return (
    <div className="game-details">
      <div className="game-details-tab-bar" inert={locked}>
        <div ref={tabList} className="game-details-tabs" role="tablist" aria-label="Event details"
          data-thumb={thumb ? '' : undefined}>
          {thumb && (
            <span className="game-details-tab-thumb" aria-hidden="true"
              style={{ '--thumb-left': `${thumb.left}px`, '--thumb-width': `${thumb.width}px` } as CSSProperties} />
          )}
          {tabs.map((tab, index) => (
            <button key={tab} id={`${id}-tab-${tab}`} type="button" role="tab"
              aria-selected={tab === active} aria-controls={`${id}-pane`} tabIndex={tab === active ? 0 : -1}
              onClick={() => selectTab(tab)} onKeyDown={(event) => moveFocus(event, index)}>
              {tab}
            </button>
          ))}
        </div>
      </div>
      <div className="game-details-reveal">
        <div className="game-details-reveal-inner">
          <div key={active} className="game-details-pane" data-panel-scroll data-tab={active} role="tabpanel"
            tabIndex={0}
            id={`${id}-pane`} aria-labelledby={`${id}-tab-${active}`}>
            {active === 'Score' && (contest && scoreline
              ? <SetScores game={game} contest={contest} scoreline={scoreline} />
              : contest && details?.periodScores.length
                ? <LineScoreCenter>
                  <LineScore game={game} contest={contest} periods={details.periodScores}
                    totals={{ home: details.homeTotal, away: details.awayTotal }}
                    label={game.sport === 'Football' ? 'Score by quarter' : 'Line score'} />
                </LineScoreCenter>
                : <DetailsMessage details={details} failed={failed}>No period scores available.</DetailsMessage>)}
            {active === 'Scoring' && <Scoring game={game} details={details} failed={failed} />}
            {active === 'Drives' && (details?.drives.length
              ? <Drives game={game} drives={details.drives} />
              : <DetailsMessage details={details} failed={failed}>No drives available.</DetailsMessage>)}
            {active === 'Stats' && (details?.stats.length
              ? <PlayerStats game={game} teams={details.stats} />
              : <DetailsMessage details={details} failed={failed}>No player stats available.</DetailsMessage>)}
            {active === 'Watch' && <Watch game={game} details={details} failed={failed} />}
          </div>
        </div>
      </div>
    </div>
  )
}

/** A period's column in a line score: its heading and each side's score in it, none yet shown as a dash. */
interface LinePeriod {
  label: string
  home: ReactNode
  away: ReactNode
}

/**
 * The score by period on its own card, in the middle of the pane: the period being played (the last with a
 * score, while Live) and the leading side's total picked out.
 */
function LineScore({ game, contest, periods, totals, label, totalLabel }: {
  game: Game
  contest: GameSides
  periods: LinePeriod[]
  totals: { home: string | null; away: string | null }
  /** What the chart is, for a screen reader. */
  label: string
  /** The total's heading: "T", or "Final" once the game is over. */
  totalLabel?: string
}) {
  const sides = sidesTopFirst(game.sport, contest)
  const total = (team: GameTeam) => (team === contest.home ? totals.home : totals.away)
  const [first, second] = sides.map((team) => Number(total(team) ?? NaN))
  const leading = first > second ? sides[0] : second > first ? sides[1] : null
  const current = game.status === 'Live' ? periods.findLastIndex((period) => period.home != null || period.away != null) : -1
  return (
    <div className="game-details-table-scroll game-details-line-score-card">
      {/* No caption on screen: the chart is plainly the score by period. Named for a screen reader. */}
      <table className="game-details-line-score-table" aria-label={label}>
        {/* The team column needs no heading on screen; it keeps its name for a screen reader. */}
        <thead><tr><th scope="col" aria-label="Team" />
          {periods.map((period, i) => <th key={period.label} scope="col" data-current={i === current || undefined}>{period.label}</th>)}
          <th scope="col">{totalLabel ?? (game.status === 'Final' ? 'Final' : 'T')}</th>
        </tr></thead>
        <tbody>
          {sides.map((team) => {
            const home = team === contest.home
            return <tr key={team.abbreviation} data-leading={team === leading || undefined}><th scope="row">{team.abbreviation}</th>
              {periods.map((period) => <td key={period.label}>{(home ? period.home : period.away) ?? '–'}</td>)}
              <td>{total(team) ?? '–'}</td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
  )
}

/** A line score's card in the middle of the pane both ways, with a note under it when there is one. */
function LineScoreCenter({ note, children }: { note?: string | null; children?: ReactNode }) {
  return (
    <div className="game-details-line-score">
      {children}
      {note && <p className="game-details-muted game-details-line-score-note">{note}</p>}
    </div>
  )
}

/**
 * A tennis match's line score: a column a set, each side's games in it, the losing side's tiebreak points
 * raised after its games (7–6⁵), and the sets each side won as the total. A match ended early says how,
 * and who advanced, under it; a walkover, with no sets, says just that.
 */
function SetScores({ game, contest, scoreline }: { game: Game; contest: GameSides; scoreline: GameScoreline }) {
  const games = (count: number, tiebreak: number | null) => (
    <>{count}{tiebreak !== null && <sup className="game-details-tiebreak">{tiebreak}</sup>}</>
  )
  const periods = scoreline.sets.map((set, i) => ({
    label: String(i + 1),
    home: games(set.home, set.homeTiebreak),
    away: games(set.away, set.awayTiebreak),
  }))
  const note = [scoreline.ending === 'ret.' ? 'Retired' : scoreline.ending === 'W/O' ? 'Walkover' : scoreline.ending,
    scoreline.advanced && `${scoreline.advanced} advances`].filter(Boolean).join(' · ')
  return (
    <LineScoreCenter note={note}>
      {periods.length > 0 && (
        <LineScore game={game} contest={contest} periods={periods} label="Score by set" totalLabel="Sets"
          totals={{ home: contest.home.score, away: contest.away.score }} />
      )}
    </LineScoreCenter>
  )
}

/** A team of the game by its abbreviation, for its logo; none for one the game doesn't have. */
function teamOf(game: Game, abbreviation: string): GameTeam | null {
  if (game.contest.kind !== 'sides') return null
  return [game.contest.away, game.contest.home].find((team) => team.abbreviation === abbreviation) ?? null
}

/** A team's abbreviation (or its full name, `full`) after its logo, when the game has the team. */
function TeamLabel({ game, abbreviation, full = false }: { game: Game; abbreviation: string; full?: boolean }) {
  const team = teamOf(game, abbreviation)
  return (
    <strong className="game-details-team">
      {team && <TeamLogoImage team={team} className="game-details-logo" markClassName="game-details-logo game-details-logo--mark" />}
      {full ? team?.fullName ?? abbreviation : abbreviation}
    </strong>
  )
}

function Scoring({ game, details, failed }: { game: Game; details: GameDetails | null; failed: boolean }) {
  const keyEvents: GameScoringPlay[] = game.keyEvents
    .filter(({ kind }) => kind !== 'YellowCard' && kind !== 'RedCard')
    .map(({ kind, clock, team, player }) => ({
      when: clock,
      team,
      text: [player, kind.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()].filter(Boolean).join(' · '),
      awayScore: null,
      homeScore: null,
    }))
  const plays = keyEvents.length ? keyEvents : details?.scoring ?? []
  if (!plays.length) return <DetailsMessage details={details} failed={failed}>No scoring plays available.</DetailsMessage>
  return (
    <ol className="game-details-list">
      {plays.map(({ when, team, text, homeScore, awayScore }, index) => (
        <li key={index} className="game-details-play">
          <span className="game-details-muted">{when}</span><TeamLabel game={game} abbreviation={team} /><span>{text}</span>
          {homeScore !== null && awayScore !== null && <strong className="game-details-running-score">{awayScore}–{homeScore}</strong>}
        </li>
      ))}
    </ol>
  )
}

/** The game's drives, each opened by a click to list its plays underneath, as many open at once as the viewer likes. */
function Drives({ game, drives }: { game: Game; drives: GameDrive[] }) {
  // By the drive's number, which stays as the drive under way is added to and new drives come after it.
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())
  const id = useId()
  const toggle = (index: number) => setOpen((was) => {
    const now = new Set(was)
    if (!now.delete(index)) now.add(index)
    return now
  })
  return (
    <ol className="game-details-list game-details-drive-list">
      {drives.map(({ team, outcome, scored, plays, yards, duration, start, end, playByPlay }, index) => {
        const summary = (
          <>
            <span className="game-details-drive-head">
              <TeamLabel game={game} abbreviation={team} /><span className="game-details-muted">· Drive {index + 1}</span>
              {playByPlay.length > 0 && <span className="game-details-drive-chevron" aria-hidden="true" />}
            </span>
            <span className="game-details-outcome" data-scored={scored}>{outcome ?? 'In progress'}</span>
            <span>{[plays === null ? null : `${plays} plays`, yards === null ? null : `${yards} yards`, duration].filter(Boolean).join(' · ')}</span>
            <span className="game-details-muted">{[start, end].filter(Boolean).join(' → ')}</span>
          </>
        )
        const isOpen = open.has(index) && playByPlay.length > 0
        return (
          <li key={index}>
            {playByPlay.length > 0
              ? (
                  <button type="button" className="game-details-drive-summary" aria-expanded={isOpen} aria-controls={`${id}-${index}`} onClick={() => toggle(index)}>
                    {summary}
                  </button>
                )
              : <div className="game-details-drive-summary">{summary}</div>}
            {isOpen && <DrivePlays id={`${id}-${index}`} plays={playByPlay} />}
          </li>
        )
      })}
    </ol>
  )
}

/** A drive's plays, first to last: each one's time and down and distance over what happened, a score in the game's color. */
function DrivePlays({ id, plays }: { id: string; plays: GameDrivePlay[] }) {
  return (
    <ol id={id} className="game-details-drive-plays">
      {plays.map(({ text, when, down, scored, turnover }, index) => (
        <li key={index} data-scored={scored}>
          <span className="game-details-muted">
            {[when, down].filter(Boolean).join(' · ')}
            {turnover && <span className="game-details-outcome"> · Turnover</span>}
          </span>
          <span>{text}</span>
        </li>
      ))}
    </ol>
  )
}

/**
 * Each category of player stats once, its teams side by side under their names (one over the other on a
 * narrow panel), in the order the game's sides show. In football, one team's at a time, picked in the
 * team selector above them (see TeamStats).
 */
function PlayerStats({ game, teams }: { game: Game; teams: GameStatTeam[] }) {
  const order = game.contest.kind === 'sides' ? sidesTopFirst(game.sport, game.contest).map((team) => team.abbreviation) : []
  const sorted = [...teams].sort((a, b) => order.indexOf(a.team) - order.indexOf(b.team))
  if (game.sport === 'Football' && sorted.length > 1) return <TeamStats game={game} teams={sorted} />
  const categories = [...new Set(sorted.flatMap((team) => team.sections.map((section) => section.name)))]
  return (
    <div className="game-details-stats">
      {categories.map((category) => (
        <section key={category} className="game-details-stats-category">
          <h3 className="game-details-section-title">{category}</h3>
          <div className="game-details-stats-teams">
            {sorted.map(({ team, sections }) => {
              const section = sections.find((entry) => entry.name === category)
              return (
                <div key={team}>
                  <div className="game-details-stats-team"><TeamLabel game={game} abbreviation={team} full /></div>
                  {section
                    ? <StatTable name={`${category}, ${teamOf(game, team)?.fullName ?? team}`} columns={section.columns} players={section.players} />
                    : <p className="game-details-muted">None</p>}
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

/**
 * One team's player stats, by category, under a team selector with a half for each team by its nickname
 * ("Texans"), the first team's showing first; each category headed with the team's logo and location
 * ("Houston Passing"). Without those, the team's full name stands in.
 */
function TeamStats({ game, teams }: { game: Game; teams: GameStatTeam[] }) {
  const [picked, setPicked] = useState(teams[0].team)
  const shown = teams.find(({ team }) => team === picked) ?? teams[0]
  const name = (team: string) => teamOf(game, team)?.fullName ?? team
  const shownTeam = teamOf(game, shown.team)
  return (
    <div className="game-details-stats">
      <TeamSelector picked={shown.team} label="Team">
        {teams.map(({ team }) => {
          const known = teamOf(game, team)
          return (
            <button key={team} type="button" aria-pressed={team === shown.team} onClick={() => setPicked(team)}>
              {known && <TeamLogoImage team={known} className="game-details-logo" markClassName="game-details-logo game-details-logo--mark" />}
              <span>{known?.nickname ?? name(team)}</span>
            </button>
          )
        })}
      </TeamSelector>
      {shown.sections.map(({ name: category, columns, players }) => (
        <section key={category} className="game-details-stats-category">
          <h3 className="game-details-stats-heading">
            {shownTeam && <TeamLogoImage team={shownTeam} className="game-details-logo" markClassName="game-details-logo game-details-logo--mark" />}
            {shownTeam?.location ?? name(shown.team)} {category}
          </h3>
          <StatTable name={`${category}, ${name(shown.team)}`} columns={columns} players={players} />
        </section>
      ))}
    </div>
  )
}

function StatTable({ name, columns, players }: { name: string; columns: string[]; players: { name: string; values: string[] }[] }) {
  return (
    <div className="game-details-table-scroll">
      <table className="game-details-table" aria-label={name}>
        <thead><tr><th scope="col">Player</th>{columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>
        <tbody>
          {players.map(({ name: player, values }, index) => (
            <tr key={index}><th scope="row">{player}</th>{values.map((value, at) => <td key={at}>{value}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Broadcast networks and ways to watch, then the ESPN highlights, scrolling together in the pane. */
function Watch({ game, details, failed }: { game: Game; details: GameDetails | null; failed: boolean }) {
  const networks = details?.broadcasts ?? []
  const links = streamLinks(game.streamLinks)
  return (
    <>
      {(networks.length > 0 || links.length > 0 || game.espnUrl) && (
        <div className="game-details-tiles">
          {networks.length > 0 && (
            <div className="game-details-tile game-details-tile--networks">
              <RailIcon className="game-details-tile-icon"><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8m-4-4v4" /></RailIcon>
              <ul className="game-details-networks" aria-label="Broadcast networks">
                {networks.map((network) => <li key={network}>{network}</li>)}
              </ul>
            </div>
          )}
          {links.map((link) => (
            <a key={link.url} className="game-details-tile game-details-tile--link" href={link.url} target="_blank"
              rel="noopener noreferrer nofollow" aria-label={`${link.site} (unofficial stream)`}>
              <img className="game-details-stream-logo" src="/streameast-logo.png" alt="" />
            </a>
          ))}
          {game.espnUrl && (
            <a className="game-details-tile game-details-tile--link" href={game.espnUrl} target="_blank"
              rel="noopener noreferrer" aria-label="The event on ESPN">
              <img className="game-details-espn-logo" src="https://a.espncdn.com/redesign/assets/img/logos/espn-404@2x.png" alt="" />
            </a>
          )}
        </div>
      )}
      <div className="game-details-highlights">
        {details?.videos.length
          ? <GameVideos videos={details.videos} />
          : details || failed
            ? <DetailsMessage details={details} failed={failed}>No highlights yet.</DetailsMessage>
            : <VideoRowsPlaceholder />}
      </div>
    </>
  )
}

function VideoRowsPlaceholder() {
  return (
    <div className="game-details-list" role="status" aria-label="Loading videos">
      {[0, 1].map((row) => (
        <div className="game-details-video game-details-video-placeholder" key={row} aria-hidden="true">
          <span className="game-details-video-thumb" />
          <span className="game-details-video-placeholder-title" />
          <span className="game-details-video-placeholder-source" />
        </div>
      ))}
    </div>
  )
}

/** What a pane shows with nothing to list: why, or a spinner while the event's details are still loading. */
function DetailsMessage({ details, failed, children }: { details: GameDetails | null; failed: boolean; children: string }) {
  if (!details && !failed) return <div className="game-details-loading" role="status" aria-label="Loading event details" />
  return <p className="game-details-muted" role="status">{details ? children : 'Event details are temporarily unavailable.'}</p>
}
