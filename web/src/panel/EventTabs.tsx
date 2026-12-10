import { useState, type ReactNode } from 'react'
import type { Game, GameScoreline, GameSides, GameTeam } from '../games/game'
import { sidesTopFirst } from '../games/sides'
import { TeamLogoImage } from '../games/TeamLogoImage'
import { RailIcon, TvIcon } from '../rail/railIcons'
import { atBat } from './atBat'
import { CurrentDrive } from './CurrentDrive'
import type { GameDetails, GameDetailTab, GameDrive, GamePlayGroup, GameScoringPlay, GameStatSection, GameStatTeam, GameTeamStat } from './gameDetails'
import { GameVideos } from './GameVideos'
import { LastPlay } from './LastPlay'
import { streamLinks } from './streamLinks'
import { TeamSelector } from './TeamSelector'
import { watchServices } from './watchServices'
import './eventTabs.css'

/**
 * The content of one tab of the event panel's details (see GLOSSARY.md, "Event details"), dispatched by the
 * tab kind the server sent.
 */
export function EventTab({ tab, game, details, failed }: {
  tab: GameDetailTab
  game: Game
  details: GameDetails | null
  failed: boolean
}) {
  const message = (text: string) => <DetailsMessage details={details} failed={failed}>{text}</DetailsMessage>
  switch (tab.kind) {
    case 'Watch': return <Watch game={game} details={details} failed={failed} />
    case 'Score':
      return game.contest.kind === 'sides' && game.scoreline
        ? <SetScores game={game} contest={game.contest} scoreline={game.scoreline} />
        : message('No set scores available.')
    case 'Scoring': return <Scoring game={game} details={details} failed={failed} />
    case 'Stats':
      return details?.stats.length
        ? <PlayerStats game={game} teams={details.stats} />
        : message('No player stats available.')
  }
  if (game.contest.kind !== 'sides' || !details) return message('No details available.')
  const shared: Shared = { game, contest: game.contest, sides: sidesTopFirst(game.sport, game.contest), details, message }
  switch (tab.kind) {
    case 'Gamecast': return <Gamecast {...shared} />
    case 'Summary': return <RugbySummary {...shared} />
    case 'BoxScore': return <BoxScore {...shared} />
    case 'Drives': return <Drives {...shared} />
    case 'PeriodPlays': return <PeriodPlays {...shared} />
    case 'HalfInnings': return <HalfInnings {...shared} />
    case 'TeamStats': return <TeamStats {...shared} />
    case 'Commentary': return <Commentary {...shared} />
    case 'Lineups': return <Lineups {...shared} />
    case 'Table': return <Standings {...shared} />
  }
}

/** What a pane shows with nothing to list: why, or a spinner while the event's details are still loading. */
export function DetailsMessage({ details, failed, children }: { details: GameDetails | null; failed: boolean; children: string }) {
  if (!details && !failed) return <div className="game-details-loading" role="status" aria-label="Loading event details" />
  return <p className="game-details-muted" role="status">{details ? children : 'Event details are temporarily unavailable.'}</p>
}

interface Shared {
  game: Game
  contest: GameSides
  /** The two sides in the order they're shown, as in the panel's top. */
  sides: [GameTeam, GameTeam]
  details: GameDetails
  message: (text: string) => ReactNode
}

/* ───────── Shared pieces ───────── */

function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="event-tabs-section">
      <h3 className="event-tabs-section-title">{title}</h3>
      {children}
    </section>
  )
}

/** A team's logo, 16, 20, 24 or 32 pixels square; an empty square of that size for a team the game doesn't have. */
function Logo({ team, size = 20 }: { team: GameTeam | undefined; size?: 16 | 20 | 24 | 32 }) {
  const className = `event-tabs-logo event-tabs-logo--${size}`
  if (!team) return <span className={className} />
  return <TeamLogoImage team={team} className={className} markClassName="event-tabs-logo--mark" />
}

/**
 * A player's headshot with their team's logo on its corner, so it's plain whose they are; their team's
 * logo alone when there's no headshot.
 */
function PlayerPhoto({ headshot, team }: { headshot: string | null | undefined; team: GameTeam | undefined }) {
  if (!headshot) return <Logo team={team} size={32} />
  return (
    <span className="event-tabs-photo">
      <img className="event-tabs-headshot" src={headshot} alt="" />
      {team && <span className="event-tabs-photo-team"><Logo team={team} size={16} /></span>}
    </span>
  )
}

const nameOf = (team: GameTeam) => team.nickname ?? team.fullName

/** A side by its abbreviation, as the details name it. */
const sideOf = (sides: readonly GameTeam[], abbreviation: string | null) =>
  sides.find((team) => team.abbreviation === abbreviation)

/** A team of the game by its abbreviation, for its logo and name; none for one the game doesn't have. */
const teamOf = (game: Game, abbreviation: string): GameTeam | undefined =>
  game.contest.kind === 'sides' ? sideOf([game.contest.away, game.contest.home], abbreviation) : undefined

/** A team's logo and name inline: nickname for game-page headers, abbreviation or full name elsewhere. */
function TeamLabel({ team, fallback, format = 'nickname', className = 'event-tabs-board-team', strong = false }: {
  team: GameTeam | undefined
  fallback?: string
  format?: 'nickname' | 'full' | 'abbreviation'
  className?: string
  strong?: boolean
}) {
  const text = !team ? fallback : format === 'full' ? team.fullName : format === 'abbreviation' ? team.abbreviation : nameOf(team)
  const content = (
    <>
      {team && <Logo team={team} />}
      {text}
    </>
  )
  return strong ? <strong className={className}>{content}</strong> : <span className={className}>{content}</span>
}

/**
 * A side's color, for its share of a Team Stats bar: the home side's is the game's
 * own color and the away side's a light gray, as ScoreMap has no team colors.
 */
const sideColor = (contest: GameSides, team: GameTeam) => (team === contest.home ? 'var(--game-color)' : '#c8ced6')

/** A row of team buttons, as ESPN's narrow pages switch one team's tables at a time. */
function TeamSwitch({ sides, picked, onPick }: { sides: GameTeam[]; picked: string; onPick: (team: string) => void }) {
  return (
    <TeamSelector picked={picked} label="Team" className="event-tabs-switch event-tabs-pill">
      {sides.map((team) => (
        <button key={team.abbreviation} type="button" aria-pressed={team.abbreviation === picked} onClick={() => onPick(team.abbreviation)}>
          <Logo team={team} /><span>{nameOf(team)}</span>
        </button>
      ))}
    </TeamSelector>
  )
}

/** A pill of play filters ("All Plays", "Scoring Plays"). */
function Filters<T extends string>({ options, value, onChange }: { options: T[]; value: T; onChange: (value: T) => void }) {
  return (
    <TeamSelector picked={value} label="Show" className="event-tabs-switch event-tabs-pill">
      {options.map((option) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}><span>{option}</span></button>
      ))}
    </TeamSelector>
  )
}

function Table({ head, rows, total, label, firstHead = '', className = 'game-details-table event-tabs-table', rowClass }: {
  head: string[]
  rows: ReactNode[][]
  total?: ReactNode[] | null
  label: string
  firstHead?: string
  className?: string
  rowClass?: (index: number) => string | undefined
}) {
  return (
    <div className="game-details-table-scroll">
      <table className={className} aria-label={label}>
        <thead><tr><th scope="col">{firstHead}</th>{head.map((heading, i) => <th key={i} scope="col">{heading}</th>)}</tr></thead>
        <tbody>
          {rows.map(([first, ...rest], i) => (
            <tr key={i} className={rowClass?.(i)}><th scope="row">{first}</th>{rest.map((cell, at) => <td key={at}>{cell}</td>)}</tr>
          ))}
          {total && <tr className="event-tabs-total"><th scope="row">{total[0]}</th>{total.slice(1).map((cell, at) => <td key={at}>{cell}</td>)}</tr>}
        </tbody>
      </table>
    </div>
  )
}

/** A score-by-period table shared by Gamecast's board and tennis's Score tab. */
function LineScore({ cardClass, tableClass, label, headings, current, totalLabel, totalCellClass, extraHead, rows }: {
  cardClass: string
  tableClass?: string
  label: string
  headings: string[]
  current: number
  totalLabel: string
  totalCellClass?: string
  extraHead?: ReactNode
  rows: { key: string; team: ReactNode; cells: ReactNode[]; total: ReactNode; extra?: ReactNode; leading?: boolean }[]
}) {
  return (
    <div className={`game-details-table-scroll ${cardClass}`}>
      <table className={tableClass} aria-label={label}>
        <thead><tr><th scope="col" aria-label="Team" />
          {headings.map((heading, i) => <th key={i} scope="col" data-current={i === current || undefined}>{heading}</th>)}
          <th scope="col">{totalLabel}</th>
          {extraHead}
        </tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-leading={row.leading || undefined}>
              <th scope="row">{row.team}</th>
              {row.cells.map((cell, i) => <td key={i}>{cell}</td>)}
              <td className={totalCellClass}>{row.total}</td>
              {row.extra}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ───────── Gamecast ───────── */

/**
 * Gamecast: before the game, the Matchup Predictor; after it starts, the score board (hockey's with shots on
 * goal), baseball's last play and its batter and pitcher, hockey's goalies and Scoring Summary, football's current
 * drive, the Game Leaders (not in baseball) and soccer's timeline. Nothing another tab shows as is.
 */
function Gamecast(shared: Shared) {
  const { game, details, message } = shared
  if (game.status === 'Upcoming') return details.predictor ? <Predictor {...shared} /> : message('No preview available yet.')
  return (
    <div className="event-tabs-gamecast">
      <ScoreBoard {...shared} />
      <BaseballLastPlay {...shared} />
      <AtBat {...shared} />
      <Goalies {...shared} />
      <ScoringSummary {...shared} />
      <CurrentDrive game={game} details={details} />
      <Leaders {...shared} title={details.regulation === null ? 'Match Leaders' : 'Game Leaders'} />
      <Timeline {...shared} />
    </div>
  )
}

/**
 * A player's card, as the batter's, the pitcher's and a goalie's: the headshot with their team's logo on it,
 * beside their role, name and position, and the figures a stadium's board shows, label over value.
 */
function PlayerCard({ role, name, position, headshot, team, stats }: {
  role: string
  name: string
  position?: string | null
  headshot: string | null
  team: GameTeam | undefined
  stats: { label: string; value: string | null }[]
}) {
  const shown = stats.filter((stat): stat is { label: string; value: string } => !!stat.value)
  return (
    <div className="event-tabs-card">
      <PlayerPhoto headshot={headshot} team={team} />
      <div className="event-tabs-card-text">
        <div className="event-tabs-card-role">{role}</div>
        <div className="event-tabs-leader-name">{name} {position && <span className="game-details-muted">{position}</span>}</div>
        {shown.length > 0 && (
          <dl className="event-tabs-card-stats">
            {shown.map((stat) => (
              <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>
            ))}
          </dl>
        )}
      </div>
    </div>
  )
}

/** A Live baseball game's batter and pitcher (see atBat), the batter first. None when the feed names neither. */
function AtBat({ game, sides, details }: Shared) {
  const lines = atBat(game, details)
  if (!lines.length) return null
  return (
    <section className="event-tabs-cards" aria-label="At bat">
      {lines.map(({ role, player, team, stats }) => (
        <PlayerCard key={role} role={role} name={player.name} position={player.position} headshot={player.headshot}
          team={sideOf(sides, team)} stats={stats} />
      ))}
    </section>
  )
}

/** A Live baseball game's last play, as the feed describes it ("Judge singled to left, Soto scored."), in football's box. */
function BaseballLastPlay({ game }: Shared) {
  const text = game.status === 'Live' && game.sport === 'Baseball' ? game.situation?.lastPlay : null
  return text ? <LastPlay text={text} /> : null
}

/** Hockey's goalies in net, each side's under it, with their saves, shots against and save percentage. */
function Goalies({ sides, details }: Shared) {
  if (!details.goalies.length) return null
  return (
    <section className="event-tabs-cards" aria-label="Goalies">
      {sides.map((team) => {
        const goalie = details.goalies.find((each) => each.team === team.abbreviation)
        return goalie
          ? <PlayerCard key={team.abbreviation} role="Goalie" name={goalie.name} headshot={goalie.headshot} team={team}
              stats={[{ label: 'SV', value: goalie.saves }, { label: 'SA', value: goalie.shotsAgainst }, { label: 'SV%', value: goalie.savePercentage }]} />
          : <div key={team.abbreviation} />
      })}
    </section>
  )
}

/**
 * Hockey's goals in order, as ESPN's Scoring Summary has them: when, the scorer (with their goals this
 * season) and who assisted, and the score after it, away's first. The feed's text where it names no scorer.
 */
function ScoringSummary({ game, sides, details }: Shared) {
  if (game.sport !== 'Hockey' || !details.scoring.length) return null
  return (
    <Section title="Scoring Summary">
      <ol className="event-tabs-goals">
        {details.scoring.map((goal, i) => {
          const { scorer } = goal
          const assists = scorer?.assists.map(({ name, seasonAssists }) => (seasonAssists === null ? name : `${name} (${seasonAssists})`))
          return (
            <li key={i} className="event-tabs-goal">
              <span className="event-tabs-goal-when game-details-muted">{goal.when}</span>
              <PlayerPhoto headshot={scorer?.headshot} team={sideOf(sides, goal.team)} />
              <div className="event-tabs-card-text">
                {scorer ? (
                  <>
                    <div className="event-tabs-leader-name">
                      {scorer.name}{scorer.seasonGoals !== null && <span className="game-details-muted"> ({scorer.seasonGoals})</span>}
                    </div>
                    <div className="game-details-muted event-tabs-leader-summary">{assists?.length ? `Assists: ${assists.join(', ')}` : 'Unassisted'}</div>
                  </>
                ) : <div>{goal.text}</div>}
              </div>
              {goal.awayScore !== null && goal.homeScore !== null && <strong className="event-tabs-goal-score">{goal.awayScore}–{goal.homeScore}</strong>}
            </li>
          )
        })}
      </ol>
    </Section>
  )
}

/** A period's heading on the board: its number ("Q3" as "3"), "OT" and the rest as they are. */
const boardLabel = (label: string) => /^[QPH](\d)$/.exec(label)?.[1] ?? label

/**
 * The score by quarter, period or inning, as ESPN's board has it: each team by its logo and nickname, the
 * periods quiet and the total bold, the period being played lit while Live, and hockey's shots on goal
 * after the total. Shown whenever the server supplies a line score's regulation or period scores.
 */
function ScoreBoard({ game, contest, sides, details }: Shared) {
  const periods = details.periodScores
  if (details.regulation === null && !periods.length) return null
  const count = Math.max(details.regulation ?? 0, periods.length)
  const label = (i: number) => (periods[i] ? boardLabel(periods[i].label) : String(i + 1))
  const current = game.status === 'Live' ? periods.findLastIndex((period) => period.home != null || period.away != null) : -1
  const score = (team: GameTeam, i: number) => (team === contest.home ? periods[i]?.home : periods[i]?.away) ?? ''
  const total = (team: GameTeam) => (team === contest.home ? details.homeTotal : details.awayTotal) ?? team.score ?? ''
  // Hockey's shots on goal, from Team Stats, after the total as on an arena's board.
  const shots = details.teamStats.find((stat) => stat.label === 'Shots')
  return (
    <LineScore
      cardClass="event-tabs-board"
      label="Score by period"
      headings={Array.from({ length: count }, (_, i) => label(i))}
      current={current}
      totalLabel={game.sport === 'Baseball' ? 'R' : 'T'}
      totalCellClass="event-tabs-board-total"
      extraHead={shots && <th scope="col" aria-label="Shots on goal">SOG</th>}
      rows={sides.map((team) => ({
        key: team.abbreviation,
        team: <TeamLabel team={team} />,
        cells: Array.from({ length: count }, (_, i) => score(team, i)),
        total: total(team),
        extra: shots && <td>{(team === contest.home ? shots.home : shots.away) ?? ''}</td>,
      }))}
    />
  )
}

/** Game Leaders (Match Leaders in soccer and rugby): a category a row, each side's leader in it. */
function Leaders({ contest, sides, details, title }: Shared & { title: string }) {
  if (!details.leaders.length) return null
  return (
    <Section title={title}>
      <div className="event-tabs-leaders">
        {details.leaders.map((category) => (
          <div key={category.name} className="event-tabs-leader-row">
            <div className="event-tabs-leader-category">{category.name}</div>
            {sides.map((team) => {
              const leader = team === contest.home ? category.home : category.away
              if (!leader) return <div key={team.abbreviation} className="event-tabs-leader event-tabs-leader--none">–</div>
              return (
                <div key={team.abbreviation} className="event-tabs-leader">
                  <PlayerPhoto headshot={leader.headshot} team={team} />
                  <div className="event-tabs-leader-text">
                    <div className="event-tabs-leader-name">{leader.name} <span className="game-details-muted">{leader.position}</span></div>
                    <div><strong className="event-tabs-leader-value">{leader.value}</strong> <span className="game-details-muted">{leader.label}</span></div>
                    {leader.summary && <div className="game-details-muted event-tabs-leader-summary">{leader.summary}</div>}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </Section>
  )
}

/** A stat compared: each side's value either side of its name, over a bar split between them by each side's share. */
function CompareRow({ label, contest, sides, values }: { label: string; contest: GameSides; sides: GameTeam[]; values: (string | null)[] }) {
  const [a, b] = values.map((value) => Number.parseFloat(value ?? ''))
  const total = (a || 0) + (b || 0)
  const share = total > 0 && Number.isFinite(a) && Number.isFinite(b) ? (a / total) * 100 : 50
  return (
    <div className="event-tabs-compare">
      <span>{values[0] ?? '–'}</span>
      <span className="event-tabs-compare-label">{label}</span>
      <span>{values[1] ?? '–'}</span>
      <span className="event-tabs-compare-bar" aria-hidden="true">
        <span style={{ width: `${share}%`, background: sideColor(contest, sides[0]) }} />
        <span style={{ width: `${100 - share}%`, background: sideColor(contest, sides[1]) }} />
      </span>
    </div>
  )
}

/** The Matchup Predictor: each side's chance of winning, before the game starts. */
function Predictor({ contest, sides, details }: Shared) {
  const predictor = details.predictor!
  const chance = (team: GameTeam) => (team === contest.home ? predictor.home : predictor.away)
  return (
    <Section title="Matchup Predictor">
      <CompareRow label="Win chance" contest={contest} sides={sides} values={sides.map((team) => `${chance(team)}%`)} />
      <p className="game-details-muted event-tabs-note">According to ESPN Analytics</p>
    </Section>
  )
}

const keyEventIcon: Record<string, string> = { Goal: '⚽', PenaltyGoal: '⚽', OwnGoal: '⚽', YellowCard: '🟨', RedCard: '🟥' }

/** Soccer's Match Timeline: its goals and cards, each on its side's half. */
function Timeline({ game, sides }: Shared) {
  if (!game.keyEvents.length) return null
  const words = (kind: string) => kind.replace(/([a-z])([A-Z])/g, '$1 $2')
  return (
    <Section title="Match Timeline">
      <ol className="event-tabs-timeline">
        {game.keyEvents.map((event, i) => (
          <li key={i} data-side={event.team === sides[0].abbreviation ? 'first' : 'second'} data-score={keyEventIcon[event.kind] === '⚽' || undefined}>
            <span className="event-tabs-minute">{event.clock}</span>
            <span className="event-tabs-event-icon" role="img" aria-label={words(event.kind)}>{keyEventIcon[event.kind] ?? '•'}</span>
            <span>{event.player ?? words(event.kind)}</span>
          </li>
        ))}
      </ol>
    </Section>
  )
}

/* ───────── Box Score and Player Stats ───────── */

/**
 * One team's box score at a time, picked in the team selector: a table a group ("Passing", "Starters"),
 * each player's position after their name, why one didn't play in place of their line, and the team's
 * totals at the foot.
 */
function BoxScore({ sides, details, message }: Shared) {
  const [picked, setPicked] = useState(sides[0].abbreviation)
  const stats = details.stats.find((team) => team.team === picked)
  const team = sideOf(sides, picked)
  return (
    <>
      <TeamSwitch sides={sides} picked={picked} onPick={setPicked} />
      {!stats?.sections.length ? message('No player stats available.') : stats.sections.map((section) => (
        <StatSection key={section.name} section={section} title={section.name === 'Bench' || !team ? section.name : `${nameOf(team)} ${section.name}`} />
      ))}
    </>
  )
}

function StatSection({ section, title }: { section: GameStatSection; title: string }) {
  const rows = section.players.map((player) => [
    <span key="name" className="event-tabs-player">{player.name}{player.position && <span className="game-details-muted"> {player.position}</span>}</span>,
    ...(player.note ? [<span key="note" className="game-details-muted event-tabs-dnp">{player.note}</span>] : player.values),
  ])
  return (
    <Section title={title}>
      {section.players.length
        ? <Table label={title} head={section.columns} rows={rows} total={section.totals ? ['TEAM', ...section.totals] : null} />
        : <p className="game-details-muted">None</p>}
    </Section>
  )
}

/* ───────── Play-by-Play ───────── */

/** A drive's quarter, from its first play's time ("Q2 4:31"); none where it can't be read. */
const quarterOf = (drive: GameDrive) => /^(Q\d|OT\d?)\b/.exec(drive.playByPlay[0]?.when ?? '')?.[1] ?? null

const quarterName = (quarter: string) => {
  const n = /^Q(\d)$/.exec(quarter)?.[1]
  return n ? `${n}${['', 'st', 'nd', 'rd'][Number(n)] ?? 'th'} Quarter` : quarter === 'OT' ? 'Overtime' : quarter
}

/** Football's Play-by-Play: its drives under their quarters, each opening to its plays, the latest open. */
function Drives({ game, sides, details, message }: Shared) {
  const drives = details.drives
  const [filter, setFilter] = useState<'All Plays' | 'Scoring Plays'>('All Plays')
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set([drives.length - 1]))
  if (!drives.length) return message('No plays yet.')
  const toggle = (i: number) => setOpen((was) => {
    const now = new Set(was)
    if (!now.delete(i)) now.add(i)
    return now
  })
  return (
    <>
      <Filters options={['All Plays', 'Scoring Plays']} value={filter} onChange={setFilter} />
      <ol className="event-tabs-drives">
        {drives.map((drive, i) => {
          if (filter === 'Scoring Plays' && !drive.scored) return null
          const quarter = quarterOf(drive)
          const heading = quarter && (i === 0 || quarter !== quarterOf(drives[i - 1]))
            ? <li key={`q${i}`} className="event-tabs-period">{quarterName(quarter)}</li>
            : null
          const isOpen = open.has(i) && drive.playByPlay.length > 0
          const summary = [drive.plays !== null && `${drive.plays} plays`, drive.yards !== null && `${drive.yards} yards`, drive.duration].filter(Boolean).join(', ')
          return [heading, (
            <li key={i} className="event-tabs-drive" data-score={drive.scored || undefined}>
              <button type="button" aria-expanded={isOpen} disabled={!drive.playByPlay.length} onClick={() => toggle(i)}>
                <Logo team={sideOf(sides, drive.team)} size={24} />
                <span className="event-tabs-drive-text">
                  <strong>{drive.outcome ?? (game.status === 'Live' && i === drives.length - 1 ? 'In progress' : '')}</strong>
                  <span className="game-details-muted">{summary}</span>
                </span>
                {drive.playByPlay.length > 0 && <span className="game-details-drive-chevron" aria-hidden="true" />}
              </button>
              {isOpen && (
                <ol className="event-tabs-plays">
                  {drive.playByPlay.map((play, at) => (
                    <li key={at} data-score={play.scored || undefined}>
                      <div className="event-tabs-play-head">
                        {play.down ? <span className="game-details-muted event-tabs-down">{play.down}</span> : <span />}
                        <span className="game-details-muted">{play.when}</span>
                      </div>
                      <div>{play.text}{play.turnover && <strong> · Turnover</strong>}</div>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          )]
        })}
      </ol>
    </>
  )
}

type PlayFilter = 'All Plays' | 'Scoring Plays' | 'All Events' | 'Goals' | 'Shots' | 'Penalties'

/** Whether a play is one a filter shows. */
const shows = (filter: PlayFilter, play: GamePlayGroup['plays'][number]) =>
  filter === 'Scoring Plays' || filter === 'Goals' ? play.scoring
    : filter === 'Shots' ? play.kind === 'Shot'
      : filter === 'Penalties' ? play.kind === 'Penalty'
        : true

/** Basketball's and hockey's Play-by-Play: a tab a period, a row a play with the score after it, newest first. */
function PeriodPlays({ game, contest, sides, details, message }: Shared) {
  const groups = details.playGroups
  const hockey = game.sport === 'Hockey'
  const [period, setPeriod] = useState(() => groups.at(-1)?.label ?? '')
  const [filter, setFilter] = useState<PlayFilter>(hockey ? 'All Events' : 'All Plays')
  if (!groups.length) return message('No plays yet.')
  const shown = (groups.find((group) => group.label === period) ?? groups.at(-1)!).plays.filter((play) => shows(filter, play))
  return (
    <>
      <Filters<PlayFilter> options={hockey ? ['All Events', 'Goals', 'Shots', 'Penalties'] : ['All Plays', 'Scoring Plays']} value={filter} onChange={setFilter} />
      <div className="event-tabs-period-tabs" role="group" aria-label="Period">
        {groups.map((group) => (
          <button key={group.label} type="button" aria-pressed={group.label === period} onClick={() => setPeriod(group.label)}>{group.label}</button>
        ))}
      </div>
      {shown.length === 0 ? message('No plays.') : (
        <table className="game-details-table event-tabs-table event-tabs-pbp" aria-label="Plays">
          <thead><tr>
            <th scope="col">Time</th><th scope="col" className="event-tabs-pbp-play-head">Play</th>
            <th scope="col" aria-label={contest.away.abbreviation}><Logo team={contest.away} size={16} /></th>
            <th scope="col" aria-label={contest.home.abbreviation}><Logo team={contest.home} size={16} /></th>
          </tr></thead>
          <tbody>
            {[...shown].reverse().map((play, i) => (
              <tr key={i} data-score={play.scoring || undefined}>
                <th scope="row" className="game-details-muted">{play.when}</th>
                <td className="event-tabs-pbp-play"><Logo team={sideOf(sides, play.team)} size={16} /><span>{play.text}</span></td>
                <td>{play.awayScore}</td>
                <td>{play.homeScore}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

/** Baseball's Play-by-Play: a group a half-inning, newest first, headed by the batting team, each at-bat's result. */
function HalfInnings({ contest, sides, details, message }: Shared) {
  const [filter, setFilter] = useState<'All Plays' | 'Scoring Plays'>('All Plays')
  if (!details.playGroups.length) return message('No plays yet.')
  const { away, home } = contest
  return (
    <>
      <Filters options={['All Plays', 'Scoring Plays']} value={filter} onChange={setFilter} />
      {[...details.playGroups].reverse().map((half, i) => {
        const plays = filter === 'Scoring Plays' ? half.plays.filter((play) => play.scoring) : half.plays
        if (!plays.length) return null
        const team = sideOf(sides, half.team)
        const title = team ? `${nameOf(team)} ${half.label}` : half.label
        const end = half.plays.at(-1)
        return (
          <Section key={i} title={title}>
            {half.note && filter === 'All Plays' && <p className="game-details-muted event-tabs-note">{half.note}</p>}
            <table className="game-details-table event-tabs-table event-tabs-pbp" aria-label={title}>
              <thead><tr><th scope="col" className="event-tabs-pbp-play-head">Play</th><th scope="col">{away.abbreviation}</th><th scope="col">{home.abbreviation}</th></tr></thead>
              <tbody>
                {plays.map((play, at) => (
                  <tr key={at} data-score={play.scoring || undefined}>
                    <th scope="row" className="event-tabs-pbp-play"><span>{play.text}</span></th><td>{play.awayScore}</td><td>{play.homeScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filter === 'All Plays' && end && (
              <p className="game-details-muted event-tabs-note">End of half: {away.abbreviation} {end.awayScore}, {home.abbreviation} {end.homeScore}</p>
            )}
          </Section>
        )
      })}
    </>
  )
}

/* ───────── Team Stats ───────── */

/** Team Stats (rugby's Match Stats, in its groups): a stat a row, each side's value either side of it. */
function TeamStats({ contest, sides, details, message }: Shared) {
  const stats = details.teamStats
  if (!stats.length) return message('No team stats available.')
  const values = (stat: GameTeamStat) => sides.map((team) => (team === contest.home ? stat.home : stat.away))
  const groups = [...new Set(stats.map((stat) => stat.group))]
  const rows = (group: string | null) => stats.filter((stat) => stat.group === group).map((stat, i) => (
    <div key={`${stat.label}${i}`} className={stat.indent ? 'event-tabs-indent' : undefined}>
      <CompareRow label={stat.label} contest={contest} sides={sides} values={values(stat)} />
    </div>
  ))
  return (
    <>
      {groups.map((group) => (
        <Section key={group ?? ''} title={group ?? 'Team Stats'}>
          <div className="event-tabs-compare-head">
            <Logo team={sides[0]} /><span>{sides[0].abbreviation}</span><span /><span>{sides[1].abbreviation}</span><Logo team={sides[1]} />
          </div>
          {rows(group)}
        </Section>
      ))}
    </>
  )
}

/* ───────── Soccer and rugby ───────── */

/** Soccer's commentary, newest first, or only its key events (goals, cards, substitutions). */
function Commentary({ details, message }: Shared) {
  const [filter, setFilter] = useState<'Commentary' | 'Key Events'>('Commentary')
  if (!details.commentary.length) return message('No commentary available.')
  const shown = filter === 'Key Events' ? details.commentary.filter((line) => line.kind) : details.commentary
  return (
    <>
      <Filters options={['Commentary', 'Key Events']} value={filter} onChange={setFilter} />
      <ol className="event-tabs-commentary">
        {[...shown].reverse().map((line, i) => (
          <li key={i} data-score={line.kind === 'Goal' || undefined}>
            <span className="event-tabs-minute">{line.when}</span><span>{line.text}</span>
          </li>
        ))}
      </ol>
    </>
  )
}

/** Rugby's Summary: each side's scorers, with the minute; before the game, the Matchup Predictor. */
function RugbySummary(shared: Shared) {
  const { game, sides, details, message } = shared
  if (game.status === 'Upcoming') return details.predictor ? <Predictor {...shared} /> : message('No preview available yet.')
  const scorers = (team: GameTeam) => game.keyEvents.filter((event) => event.team === team.abbreviation && !event.kind.endsWith('Card'))
  const words = (kind: string) => kind.replace(/([a-z])([A-Z])/g, '$1 $2')
  return (
    <>
      {sides.some((team) => scorers(team).length)
        ? (
            <Section title="Scorers">
              <div className="event-tabs-two-col">
                {sides.map((team) => (
                  <div key={team.abbreviation}>
                    <div className="event-tabs-subhead"><TeamLabel team={team} /></div>
                    <ul>
                      {scorers(team).map((event, i) => (
                        <li key={i}>{event.player ?? words(event.kind)} <span className="game-details-muted">{words(event.kind)} {event.clock}</span></li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Section>
          )
        : message('No scores yet.')}
      <Leaders {...shared} title="Match Leaders" />
    </>
  )
}

/** Rugby's lineups, side by side: each side's players by shirt number, a line before the replacements. */
function Lineups({ sides, details, message }: Shared) {
  if (!details.lineups.length) return message('No lineups available.')
  return (
    <Section title="Lineups">
      <div className="event-tabs-two-col">
        {sides.map((team) => {
          const players = details.lineups.find((lineup) => lineup.team === team.abbreviation)?.players ?? []
          const bench = players.findIndex((player) => !player.starter)
          return (
            <div key={team.abbreviation}>
              <div className="event-tabs-subhead"><TeamLabel team={team} /></div>
              <div className="event-tabs-lineup">
                <Table label={`${team.fullName} lineup`} firstHead="No." head={['Name', 'Pos']}
                  rowClass={(i) => (i === bench && bench > 0 ? 'event-tabs-replacements' : undefined)}
                  rows={players.map((player) => [player.jersey, player.name, player.position ?? ''])} />
              </div>
            </div>
          )
        })}
      </div>
    </Section>
  )
}

/** Rugby's table: each of its groups, a team a row. */
function Standings({ details, message }: Shared) {
  if (!details.standings.length) return message('No table available.')
  return (
    <>
      {details.standings.map((group, i) => (
        <Section key={i} title={group.title}>
          <Table label={group.title} firstHead="Team" head={group.columns} rows={group.rows.map((row) => [row.team, ...row.values])} />
        </Section>
      ))}
    </>
  )
}

/* ───────── Score (tennis), Scoring (cricket), Stats (other sports) and Watch ───────── */

/**
 * A tennis match's line score: a column a set, each side's games in it, the losing side's tiebreak points
 * raised after its games (7–6⁵), and the sets each side won as the total. A match ended early says how,
 * and who advanced, under it; a walkover, with no sets, says just that.
 */
function SetScores({ game, contest, scoreline }: { game: Game; contest: GameSides; scoreline: GameScoreline }) {
  const sides = sidesTopFirst(game.sport, contest)
  const games = (count: number, tiebreak: number | null) => (
    <>{count}{tiebreak !== null && <sup className="game-details-tiebreak">{tiebreak}</sup>}</>
  )
  const [first, second] = sides.map((team) => Number(team.score ?? NaN))
  const leading = first > second ? sides[0] : second > first ? sides[1] : null
  const current = game.status === 'Live' ? scoreline.sets.length - 1 : -1
  const note = [scoreline.ending === 'ret.' ? 'Retired' : scoreline.ending === 'W/O' ? 'Walkover' : scoreline.ending,
    scoreline.advanced && `${scoreline.advanced} advances`].filter(Boolean).join(' · ')
  return (
    <div className="game-details-line-score">
      {scoreline.sets.length > 0 && (
        <LineScore
          cardClass="game-details-line-score-card"
          tableClass="game-details-line-score-table"
          label="Score by set"
          headings={scoreline.sets.map((_, i) => String(i + 1))}
          current={current}
          totalLabel="Sets"
          rows={sides.map((team) => {
            const home = team === contest.home
            return {
              key: team.abbreviation,
              team: team.abbreviation,
              cells: scoreline.sets.map((set) => (home ? games(set.home, set.homeTiebreak) : games(set.away, set.awayTiebreak))),
              total: team.score ?? '–',
              leading: team === leading,
            }
          })}
        />
      )}
      {note && <p className="game-details-muted game-details-line-score-note">{note}</p>}
    </div>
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
          <span className="game-details-muted">{when}</span>
          <TeamLabel team={teamOf(game, team)} fallback={team} format="abbreviation" className="game-details-team" strong />
          <span>{text}</span>
          {homeScore !== null && awayScore !== null && <strong className="game-details-running-score">{awayScore}–{homeScore}</strong>}
        </li>
      ))}
    </ol>
  )
}

/**
 * Each category of player stats once, its teams side by side under their names (one over the other on a
 * narrow panel), in the order the game's sides show.
 */
function PlayerStats({ game, teams }: { game: Game; teams: GameStatTeam[] }) {
  const order = game.contest.kind === 'sides' ? sidesTopFirst(game.sport, game.contest).map((team) => team.abbreviation) : []
  const sorted = [...teams].sort((a, b) => order.indexOf(a.team) - order.indexOf(b.team))
  const categories = [...new Set(sorted.flatMap((team) => team.sections.map((section) => section.name)))]
  return (
    <div className="game-details-stats">
      {categories.map((category) => (
        <section key={category} className="game-details-stats-category">
          <h3 className="game-details-section-title">{category}</h3>
          <div className="game-details-stats-teams">
            {sorted.map(({ team, sections }) => {
              const section = sections.find((entry) => entry.name === category)
              const resolved = teamOf(game, team)
              return (
                <div key={team}>
                  <div className="game-details-stats-team">
                    <TeamLabel team={resolved} fallback={team} format="full" className="game-details-team" strong />
                  </div>
                  {section
                    ? <Table className="game-details-table" label={`${category}, ${resolved?.fullName ?? team}`} firstHead="Player"
                        head={section.columns} rows={section.players.map(({ name, values }) => [name, ...values])} />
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

/** One line of the broadcast networks, then a pill for each streaming service and other way to watch, then the ESPN highlights, scrolling together in the pane. */
function Watch({ game, details, failed }: { game: Game; details: GameDetails | null; failed: boolean }) {
  const networks = details?.broadcasts ?? []
  const services = watchServices(networks)
  const links = streamLinks(game.streamLinks)
  return (
    <>
      {(networks.length > 0 || services.length > 0 || links.length > 0 || game.espnUrl) && (
        <div className="game-details-watch">
          {networks.length > 0 && (
            <div className="game-details-on-air">
              <RailIcon className="game-details-on-air-icon"><TvIcon /></RailIcon>
              <ul className="game-details-networks" aria-label="Broadcast networks" data-tooltip={networks.join(', ')}
                data-tooltip-when-clipped>
                {networks.map((network) => <li key={network}>{network}</li>)}
              </ul>
            </div>
          )}
          <div className="game-details-watch-links">
            {services.map((service) => (
              <a key={service.name} className="game-details-watch-link" href={service.url} target="_blank"
                rel="noopener noreferrer" aria-label={`Watch on ${service.name}`}>
                <img src={service.logo} alt="" />
              </a>
            ))}
            {links.map((link) => (
              <a key={link.url} className="game-details-watch-link" href={link.url} target="_blank"
                rel="noopener noreferrer nofollow" aria-label={`${link.site} (unofficial stream)`}>
                <img className="game-details-stream-logo" src="/streameast-logo.png" alt="" />
              </a>
            ))}
            {game.espnUrl && (
              <a className="game-details-watch-link" href={game.espnUrl} target="_blank"
                rel="noopener noreferrer" aria-label="The event on ESPN">
                <img className="game-details-espn-logo" src="https://a.espncdn.com/redesign/assets/img/logos/espn-404@2x.png" alt="" />
              </a>
            )}
          </div>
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
