import { useState, type ReactNode } from 'react'
import type { Game, GameSides, GameTeam } from '../games/game'
import { sidesTopFirst } from '../games/sides'
import { TeamLogoImage } from '../games/TeamLogoImage'
import { atBat } from './atBat'
import { CurrentDrive } from './CurrentDrive'
import type { DetailTab } from './detailTabs'
import type { GameDetails, GameDrive, GamePlayGroup, GameStatSection, GameTeamStat } from './gameDetails'
import { TeamSelector } from './TeamSelector'
import './eventTabs.css'

/**
 * The content of one of ESPN's tabs (see detailTabs) for a game of two sides in football, basketball,
 * hockey, baseball, soccer or rugby, from its details: `message` stands in for what isn't there, saying why
 * (still loading, or the details unavailable).
 */
export function EventTab({ tab, game, contest, details, message }: {
  tab: Exclude<DetailTab, 'Score' | 'Scoring' | 'Stats' | 'Watch'>
  game: Game
  contest: GameSides
  details: GameDetails
  message: (text: string) => ReactNode
}) {
  const sides = sidesTopFirst(game.sport, contest)
  const shared = { game, contest, sides, details, message }
  switch (tab) {
    case 'Gamecast': return <Gamecast {...shared} />
    case 'Summary': return <RugbySummary {...shared} />
    case 'Box Score':
    case 'Player Stats':
      return <BoxScore {...shared} />
    case 'Play-by-Play':
      return game.sport === 'Football' ? <Drives {...shared} />
        : game.sport === 'Baseball' ? <HalfInnings {...shared} />
          : <PeriodPlays {...shared} />
    case 'Team Stats':
    case 'Match Stats':
      return <TeamStats {...shared} />
    case 'Commentary': return <Commentary {...shared} />
    case 'Lineups': return <Lineups {...shared} />
    case 'Table': return <Standings {...shared} />
  }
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
const sideOf = (sides: GameTeam[], abbreviation: string | null) => sides.find((team) => team.abbreviation === abbreviation)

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

function Table({ head, rows, total, label, firstHead = '', rowClass }: {
  head: string[]
  rows: ReactNode[][]
  total?: ReactNode[] | null
  label: string
  firstHead?: string
  rowClass?: (index: number) => string | undefined
}) {
  return (
    <div className="game-details-table-scroll">
      <table className="game-details-table event-tabs-table" aria-label={label}>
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
    <>
      <ScoreBoard {...shared} />
      <LastPlay {...shared} />
      <AtBat {...shared} />
      {game.sport === 'Hockey' && <Goalies {...shared} />}
      <ScoringSummary {...shared} />
      <CurrentDrive game={game} details={details} />
      {game.sport !== 'Baseball' && <Leaders {...shared} />}
      {game.sport === 'Soccer' && <Timeline {...shared} />}
    </>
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

/** A Live baseball game's last play, as the feed describes it ("Judge singled to left, Soto scored."). */
function LastPlay({ game }: Shared) {
  const text = game.status === 'Live' && game.sport === 'Baseball' ? game.situation?.lastPlay : null
  if (!text) return null
  return (
    <p className="event-tabs-last-play">
      <span className="event-tabs-card-role">Last play</span>
      <span>{text}</span>
    </p>
  )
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

/** How many periods a board shows before any are played: a game's regulation (halves where the labels say so). */
function regulationOf(sport: string, labels: string[]) {
  if (sport === 'Baseball') return 9
  if (sport === 'Hockey') return 3
  if (sport === 'Basketball' && labels.some((label) => label.startsWith('H'))) return 2
  return ['Football', 'Basketball'].includes(sport) ? 4 : 0
}

/** A period's heading on the board: its number ("Q3" as "3"), "OT" and the rest as they are. */
const boardLabel = (label: string) => /^[QPH](\d)$/.exec(label)?.[1] ?? label

/**
 * The score by quarter, period or inning, as ESPN's board has it: each team by its logo and nickname, the
 * periods quiet and the total bold, the period being played lit while Live, and hockey's shots on goal
 * after the total. None in soccer and rugby.
 */
function ScoreBoard({ game, contest, sides, details }: Shared) {
  if (!['Football', 'Basketball', 'Hockey', 'Baseball'].includes(game.sport)) return null
  const periods = details.periodScores
  const count = Math.max(regulationOf(game.sport, periods.map((period) => period.label)), periods.length)
  const label = (i: number) => (periods[i] ? boardLabel(periods[i].label) : String(i + 1))
  const current = game.status === 'Live' ? periods.findLastIndex((period) => period.home != null || period.away != null) : -1
  const score = (team: GameTeam, i: number) => (team === contest.home ? periods[i]?.home : periods[i]?.away) ?? ''
  const total = (team: GameTeam) => (team === contest.home ? details.homeTotal : details.awayTotal) ?? team.score ?? ''
  // Hockey's shots on goal, from Team Stats, after the total as on an arena's board.
  const shots = game.sport === 'Hockey' ? details.teamStats.find((stat) => stat.label === 'Shots') : undefined
  return (
    <div className="game-details-table-scroll event-tabs-board">
      <table aria-label="Score by period">
        <thead><tr><th scope="col" aria-label="Team" />
          {Array.from({ length: count }, (_, i) => <th key={i} scope="col" data-current={i === current || undefined}>{label(i)}</th>)}
          <th scope="col">{game.sport === 'Baseball' ? 'R' : 'T'}</th>
          {shots && <th scope="col" aria-label="Shots on goal">SOG</th>}
        </tr></thead>
        <tbody>
          {sides.map((team) => (
            <tr key={team.abbreviation}>
              <th scope="row"><span className="event-tabs-board-team"><Logo team={team} />{nameOf(team)}</span></th>
              {Array.from({ length: count }, (_, i) => <td key={i}>{score(team, i)}</td>)}
              <td className="event-tabs-board-total">{total(team)}</td>
              {shots && <td>{(team === contest.home ? shots.home : shots.away) ?? ''}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Game Leaders (Match Leaders in soccer and rugby): a category a row, each side's leader in it. */
function Leaders({ game, contest, sides, details }: Shared) {
  if (!details.leaders.length) return null
  return (
    <Section title={['Soccer', 'Rugby'].includes(game.sport) ? 'Match Leaders' : 'Game Leaders'}>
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
                    <div className="event-tabs-subhead"><Logo team={team} />{nameOf(team)}</div>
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
      <Leaders {...shared} />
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
              <div className="event-tabs-subhead"><Logo team={team} />{nameOf(team)}</div>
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
