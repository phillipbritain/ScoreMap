// PROTOTYPE (throwaway, #519): the events list, its list cards, the sport legend, the top app bar and the
// globe's own buttons for ?lookProto= (see lookPrototype.ts). No tests, no polish beyond the look.
import { useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import type { Game, GameTeam } from '../games/game'
import type { PinnedCards } from '../games/pinnedCards'
import { progressLine } from '../games/progressLine'
import { sidesTopFirst } from '../games/sides'
import { TeamLogoImage } from '../games/TeamLogoImage'
import { scoreCard } from '../globe/scoreCard'
import { setView, sportColors, type View } from './lookPrototype'
import './lookPrototype.css'

const noPins: readonly string[] = []

function usePins(pins: PinnedCards | undefined): readonly string[] {
  return useSyncExternalStore(
    (listener) => pins?.subscribe(listener) ?? (() => {}),
    () => pins?.games() ?? noPins,
  )
}

const sportColor = (sport: string) => sportColors[sport] ?? '#c77dff'

/** The slim top app bar: the name and live count, then the rail's Leagues, Display Settings and More (passed in). */
export function LookTopBar({ games, children }: { games: readonly Game[]; children: ReactNode }) {
  const live = games.filter((game) => game.status === 'Live').length
  return (
    <header className="lp-topbar">
      <div className="lp-topbar__brand">
        <span className="lp-topbar__logo" aria-hidden="true" />
        <span className="lp-topbar__name">ScoreMap</span>
        <span className="lp-live-chip lp-live-chip--count">
          <span className="lp-live-chip__dot" />
          {live} live
        </span>
      </div>
      <div className="lp-topbar__controls">{children}</div>
    </header>
  )
}

/** The sports on the globe now, each with its color. */
export function LookLegend({ games }: { games: readonly Game[] }) {
  const sports = [...new Set(games.map((game) => game.sport))].sort()
  if (!sports.length) return null
  return (
    <ul className="lp-legend" aria-label="Sport colors">
      {sports.map((sport) => (
        <li key={sport} style={{ '--sport': sportColor(sport) } as CSSProperties}>
          <span className="lp-legend__dot" />
          {sport}
        </li>
      ))}
    </ul>
  )
}

/** The globe's own buttons, bottom right: Home (when the top bar has the controls) and the view toggle. */
export function LookGlobeButtons({ view, onHome }: { view: View; onHome?: () => void }) {
  return (
    <div className="lp-globe-buttons">
      {onHome && (
        <button type="button" className="lp-pill" onClick={onHome} aria-label="Home">
          ⌂
        </button>
      )}
      <button type="button" className="lp-pill lp-pill--strong" onClick={() => setView(view === 'split' ? 'globe' : 'split')}>
        {view === 'split' ? '⤢ Expand globe' : '☰ Show list'}
      </button>
    </div>
  )
}

type StatusFilter = 'All' | 'Live' | 'Upcoming'

interface ListPaneProps {
  games: readonly Game[]
  pins?: PinnedCards
  hidden: boolean
  onSelect: (gameId: string) => void
  selectedGameId: string | null
  /** The event panel, over the list, in split view. */
  children?: ReactNode
}

const statusOrder = ['Live', 'Upcoming', 'Final'] as const

/** The events list: sport chips and All / Live / Upcoming above Pinned, Live, Upcoming and Final, each by league. */
export function LookListPane({ games, pins, hidden, onSelect, selectedGameId, children }: ListPaneProps) {
  const pinned = usePins(pins)
  const [sport, setSport] = useState<string | null>(null)
  const [status, setStatus] = useState<StatusFilter>('All')
  const sports = useMemo(() => [...new Set(games.map((game) => game.sport))].sort(), [games])
  const shown = games.filter((game) => (!sport || game.sport === sport) && (status === 'All' || game.status === status))
  const sections: { name: string; games: Game[] }[] = [
    { name: 'Pinned', games: pinned.flatMap((id) => shown.filter((game) => game.id === id)) },
    ...statusOrder.map((name) => ({
      name,
      games: shown.filter((game) => game.status === name && !pinned.includes(game.id)).sort(byLeagueThenStart),
    })),
  ]
  return (
    <section className="lp-list-pane" hidden={hidden} aria-label="Events">
      <div className="lp-list__head">
        <div className="lp-segmented" role="group" aria-label="Status">
          {(['All', 'Live', 'Upcoming'] as const).map((name) => (
            <button key={name} type="button" aria-pressed={status === name} onClick={() => setStatus(name)}>
              {name === 'Live' && <span className="lp-live-chip__dot" />}
              {name}
            </button>
          ))}
        </div>
        <div className="lp-chips" role="group" aria-label="Sport">
          <button type="button" className="lp-chip" aria-pressed={!sport} onClick={() => setSport(null)}>
            All sports
          </button>
          {sports.map((name) => (
            <button
              key={name}
              type="button"
              className="lp-chip"
              aria-pressed={sport === name}
              style={{ '--sport': sportColor(name) } as CSSProperties}
              onClick={() => setSport(sport === name ? null : name)}
            >
              <span className="lp-legend__dot" />
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="lp-list__scroll">
        {sections.map(({ name, games: inSection }) =>
          inSection.length === 0 ? null : (
            <div key={name} className={`lp-section lp-section--${name.toLowerCase()}`}>
              <h3 className="lp-section__title">
                {name === 'Pinned' ? '📌 Pinned' : name}
                <span className="lp-section__count">{inSection.length}</span>
              </h3>
              {name === 'Pinned' ? (
                <div className="lp-grid">
                  {inSection.map((game) => (
                    <ListCard key={game.id} game={game} pinned onPin={() => pins?.toggle(game.id)} onSelect={onSelect} selected={game.id === selectedGameId} />
                  ))}
                </div>
              ) : (
                byLeague(inSection).map(([league, leagueGames]) => (
                  <div key={league} className="lp-league">
                    <h4 className="lp-league__title">{league}</h4>
                    <div className="lp-grid">
                      {leagueGames.map((game) => (
                        <ListCard key={game.id} game={game} pinned={false} onPin={() => pins?.toggle(game.id)} onSelect={onSelect} selected={game.id === selectedGameId} />
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          ),
        )}
        {shown.length === 0 && <p className="lp-empty">No events match.</p>}
      </div>
      {children}
    </section>
  )
}

function byLeagueThenStart(a: Game, b: Game) {
  return a.league.localeCompare(b.league) || a.startTime.localeCompare(b.startTime)
}

function byLeague(games: Game[]): [string, Game[]][] {
  const groups = new Map<string, Game[]>()
  for (const game of games) groups.set(game.league, [...(groups.get(game.league) ?? []), game])
  return [...groups]
}

/** A Live game's situation in one line: down and distance, or the count and outs; else the last play. */
function situationLine(game: Game): string | null {
  const s = game.situation
  if (game.status !== 'Live' || !s) return null
  if (s.downAndDistance) return s.possession ? `${s.possession} · ${s.downAndDistance}` : s.downAndDistance
  if (s.balls !== null && s.strikes !== null) {
    const bases = [s.onFirst && '1st', s.onSecond && '2nd', s.onThird && '3rd'].filter(Boolean)
    return `${s.balls}-${s.strikes}, ${s.outs ?? 0} out${s.outs === 1 ? '' : 's'}${bases.length ? ` · on ${bases.join(', ')}` : ''}`
  }
  return s.lastPlay
}

interface Row {
  key: string
  name: string
  logo: ReactNode
  score: string
  rank?: string
}

function rows(game: Game): Row[] {
  if (game.contest.kind === 'sides') {
    return sidesTopFirst(game.sport, game.contest).map((team: GameTeam) => ({
      key: team.abbreviation,
      name: team.fullName,
      logo: <TeamLogoImage team={team} className="lp-card__logo" markClassName="lp-card__logo--mark" />,
      score: team.score ?? '',
      rank: team.rank ? String(team.rank) : undefined,
    }))
  }
  return scoreCard(game).rows.map((row, i) => ({
    key: `${i}-${row.label}`,
    name: row.label,
    logo: row.logoUrl ? <img className="lp-card__logo" src={row.logoUrl} alt="" /> : <span className="lp-card__logo lp-card__logo--mark" />,
    score: row.score,
    rank: row.rank,
  }))
}

/** Which rows lost, once Final: the lower score of two sides (higher in golf). */
function losers(game: Game, shown: Row[]): Set<number> {
  if (game.status !== 'Final' || game.contest.kind !== 'sides' || shown.length !== 2) return new Set()
  const [a, b] = shown.map((row) => parseFloat(row.score))
  if (Number.isNaN(a) || Number.isNaN(b) || a === b) return new Set()
  return new Set([a < b ? 0 : 1])
}

function ListCard({ game, pinned, onPin, onSelect, selected }: { game: Game; pinned: boolean; onPin: () => void; onSelect: (gameId: string) => void; selected: boolean }) {
  const shown = rows(game)
  const lost = losers(game, shown)
  const situation = situationLine(game)
  const progress = progressLine(game, 'short')
  const place = [game.venue.city, game.venue.region ?? game.venue.country].filter(Boolean).join(', ')
  return (
    <article
      className={`lp-card lp-card--${game.status.toLowerCase()}${selected ? ' lp-card--selected' : ''}${game.hot ? ' lp-card--hot' : ''}`}
      style={{ '--sport': sportColor(game.sport) } as CSSProperties}
      data-game-id={game.id}
    >
      <button type="button" className="lp-card__main" onClick={() => onSelect(game.id)} aria-label={`Open ${game.league} event`}>
        <div className="lp-card__top">
          <span className="lp-card__league">
            <span className="lp-legend__dot" />
            {game.league}
          </span>
          {game.status === 'Live' ? (
            <span className="lp-card__status">
              <span className="lp-live-chip">
                <span className="lp-live-chip__dot" />
                LIVE
              </span>
              <span className="lp-card__clock">{progress}</span>
            </span>
          ) : (
            <span className={`lp-card__status lp-card__status--${game.status.toLowerCase()}`}>
              {game.status === 'Upcoming' ? `${dayOf(game.startTime)}${progress}` : (progress ?? 'Final')}
            </span>
          )}
        </div>
        {game.note && <div className="lp-card__note">{game.note}</div>}
        <ul className="lp-card__rows">
          {shown.map((row, i) => (
            <li key={row.key} className={lost.has(i) ? 'lp-card__row lp-card__row--lost' : 'lp-card__row'}>
              {row.logo}
              <span className="lp-card__name">
                {row.rank && <span className="lp-card__rank">{row.rank}</span>}
                {row.name}
              </span>
              <span className="lp-card__score">{row.score}</span>
            </li>
          ))}
        </ul>
        {situation && <div className="lp-card__situation">{situation}</div>}
      </button>
      <footer className="lp-card__foot">
        <span className="lp-card__place" title={game.venue.name ?? undefined}>
          📍 {place || 'Venue tbc'}
        </span>
        <span className="lp-card__tv" title="TV network: in ESPN's scoreboard (broadcasts), not yet read by ScoreMap">
          📺 —
        </span>
        {game.espnUrl ? (
          <a className="lp-card__details" href={game.espnUrl} target="_blank" rel="noreferrer">
            Details ↗
          </a>
        ) : (
          <span className="lp-card__details lp-card__details--none">Details</span>
        )}
        <button type="button" className="lp-card__pin" aria-pressed={pinned} aria-label={pinned ? 'Unpin event' : 'Pin event'} onClick={onPin}>
          📌
        </button>
      </footer>
    </article>
  )
}

/** "Sat " before an Upcoming game's start time when it's not today. */
function dayOf(startTime: string): string {
  const start = new Date(startTime)
  return start.toDateString() === new Date().toDateString() ? '' : `${start.toLocaleDateString(undefined, { weekday: 'short' })} `
}
