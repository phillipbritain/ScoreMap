import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Game } from '../games/game'
import { boardTime, type BoardClock } from '../live/boardClock'
import type { RevealPhase } from '../loading/revealPhase'
import { statusFilters, type ListFilters, type Screen } from '../settings/screenModel'
import { useSlidingThumb } from '../motion/useSlidingThumb'
import { ListCard } from './ListCard'
import './eventsList.css'

interface EventsListProps {
  /** The sections and sport chips to show (see screenModel). */
  screen: Pick<Screen, 'sections' | 'sports'>
  filters: ListFilters
  onFiltersChange: (filters: ListFilters) => void
  /** An event's color (see gameColor), for its card's glow and its sport's chip. */
  colorOf: (game: Pick<Game, 'sport'>) => string
  selectedGameId: string | null
  /** The running game board's clock, whose day an Upcoming event's start is told against (see statusLine). */
  clock: BoardClock | null
  onSelect: (gameId: string) => void
  onPin: (gameId: string) => void
  /** In globe view the list is kept, hidden, so Show list brings it back where it was. */
  hidden: boolean
  /** How far ScoreMap has got in showing itself (see revealPhase): the list comes in with the globe. */
  reveal: RevealPhase
  /** The event panel, over the list, in split view. */
  children?: ReactNode
}

/**
 * The events list, in split view: sport chips and the All / Live / Upcoming toggle above the events on
 * the globe, Pinned first and then Live, Upcoming and Final, each by league (see screenModel). The
 * event panel opens over it, the list kept where it was beneath.
 */
export function EventsList({ screen, filters, onFiltersChange, colorOf, selectedGameId, clock, onSelect, onPin, hidden, reveal, children }: EventsListProps) {
  // Looked at again each minute, as Upcoming events' days are told against it.
  const [realNow, setRealNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setRealNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const now = boardTime(clock, realNow)
  const list = useRef<HTMLDivElement>(null)
  const statuses = useRef<HTMLDivElement>(null)
  const thumb = useSlidingThumb(statuses, 'button[aria-pressed="true"]', filters.status)
  // A pin pressed from the keyboard moves its card to or from Pinned: focus follows it there.
  const movingPin = useRef<string | null>(null)
  useLayoutEffect(() => {
    const moved = movingPin.current
    movingPin.current = null
    if (!moved || document.activeElement !== document.body) return
    list.current?.querySelector<HTMLElement>(`[data-pin-game-id="${CSS.escape(moved)}"]`)?.focus()
  })
  // The latest handlers behind ones that stay the same, so a list card renders again only when its own
  // event changes, not each time the page does (ListCard is memoized).
  const handlers = useRef({ onSelect, onPin })
  useLayoutEffect(() => {
    handlers.current = { onSelect, onPin }
  })
  const select = useCallback((gameId: string) => handlers.current.onSelect(gameId), [])
  const pin = useCallback((gameId: string) => {
    if (document.activeElement instanceof HTMLElement && document.activeElement.matches(':focus-visible')) movingPin.current = gameId
    handlers.current.onPin(gameId)
  }, [])
  const empty = screen.sections.length === 0
  return (
    <section className={`events-list events-list--${reveal}`} hidden={hidden} aria-label="Events">
      <div className="events-list__head">
        <div ref={statuses} className="events-list__statuses" role="group" aria-label="Status"
          data-thumb={thumb ? '' : undefined}>
          {thumb && (
            <span className="events-list__status-thumb" aria-hidden="true"
              style={{ '--thumb-left': `${thumb.left}px`, '--thumb-width': `${thumb.width}px` } as CSSProperties} />
          )}
          {statusFilters.map((status) => (
            <button key={status} type="button" aria-pressed={filters.status === status} onClick={() => onFiltersChange({ ...filters, status })}>
              {status === 'Live' && <span className="live-chip__dot" aria-hidden="true" />}
              {status}
            </button>
          ))}
        </div>
        <div className="events-list__sports" role="group" aria-label="Sport">
          <button type="button" className="events-list__sport" aria-pressed={filters.sport === null} onClick={() => onFiltersChange({ ...filters, sport: null })}>
            All Sports
          </button>
          {screen.sports.map((sport) => (
            <button
              key={sport}
              type="button"
              className="events-list__sport"
              aria-pressed={filters.sport === sport}
              style={{ '--sport': colorOf({ sport }) } as CSSProperties}
              onClick={() => onFiltersChange({ ...filters, sport: filters.sport === sport ? null : sport })}
            >
              <span className="sport-dot" aria-hidden="true" />
              {sport}
            </button>
          ))}
        </div>
      </div>
      {/* Where keyboard focus goes when the event it was on leaves (see focusGameNavigation). */}
      <div ref={list} className="events-list__scroll" tabIndex={-1} data-game-navigation>
        {screen.sections.map(({ name, groups }) => (
          <section key={name} className={`events-list__section events-list__section--${name.toLowerCase()}`} aria-label={name}>
            {/* Live cards each carry their own LIVE chip, so only Pinned, Upcoming and Final need a section heading. */}
            {name !== 'Live' && (
              <h2 className="events-list__section-title">
                {name}
                <span className="events-list__count">{groups.reduce((count, group) => count + group.games.length, 0)}</span>
              </h2>
            )}
            {groups.map(({ league, games }) => (
              <div key={league ?? 'pinned'} className="events-list__league">
                {league && <h3 className="events-list__league-title">{league}</h3>}
                <div className="events-list__cards">
                  {games.map((game) => (
                    <ListCard
                      key={game.id}
                      game={game}
                      color={colorOf(game)}
                      pinned={name === 'Pinned'}
                      selected={game.id === selectedGameId}
                      now={now}
                      onSelect={select}
                      onPin={pin}
                    />
                  ))}
                </div>
              </div>
            ))}
          </section>
        ))}
        {empty && <p className="events-list__empty">No events match.</p>}
      </div>
      {children}
    </section>
  )
}

