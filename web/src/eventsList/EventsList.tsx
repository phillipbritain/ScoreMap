import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Game } from '../games/game'
import { boardTime, type BoardClock } from '../live/boardClock'
import type { RevealPhase } from '../loading/revealPhase'
import type { ListFilters, Screen, SectionName } from '../settings/screenModel'
import { ListCard } from './ListCard'
import { ListSearch } from './ListSearch'
import { SportFilter } from './SportFilter'
import './eventsList.css'

interface EventsListProps {
  /** The sections, and the sports for the sport filter (see screenModel). */
  screen: Pick<Screen, 'sections' | 'sports' | 'sport'>
  filters: ListFilters
  onFiltersChange: (filters: ListFilters) => void
  /** An event's color (see gameColor), for its card's glow and its sport's dot in the sport filter. */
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
  /** The When chip, first in the list's head (see WhenChip). */
  when: ReactNode
  /** Whether it shows Past events, whose Final section is the day's; on the running game board it's Recently finished. */
  past: boolean
}

/** A section's heading: Final is Recently finished on the running game board, whose Final events are minutes old. */
const sectionTitle = (name: SectionName, past: boolean) => (name === 'Final' && !past ? 'Recently finished' : name)

/**
 * The events list, in split view: its head with the When chip, search and the sport filter, above the
 * events on the globe, Pinned first and then Live, Upcoming and Final (see screenModel), each section's
 * title collapsing it for the visit.
 */
export function EventsList({ screen, filters, onFiltersChange, colorOf, selectedGameId, clock, onSelect, onPin, hidden, reveal, when, past }: EventsListProps) {
  // Looked at again each minute, as Upcoming events' days are told against it.
  const [realNow, setRealNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setRealNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const now = boardTime(clock, realNow)
  const list = useRef<HTMLDivElement>(null)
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
  // The sections collapsed, for the visit.
  const [collapsed, setCollapsed] = useState<ReadonlySet<SectionName>>(new Set())
  const toggleSection = (name: SectionName) =>
    setCollapsed((before) => {
      const next = new Set(before)
      if (!next.delete(name)) next.add(name)
      return next
    })
  return (
    <section className={`events-list events-list--${reveal}`} hidden={hidden} aria-label="Events">
      <div className="events-list__head">
        {when}
        <ListSearch search={filters.search} onSearch={(search) => onFiltersChange({ ...filters, search })} shown={!hidden} />
        <SportFilter sports={screen.sports} sport={screen.sport} onSport={(sport) => onFiltersChange({ ...filters, sport })} colorOf={colorOf} />
      </div>
      {/* Where keyboard focus goes when the event it was on leaves (see focusGameNavigation). */}
      <div ref={list} className="events-list__scroll" tabIndex={-1} data-game-navigation>
        {screen.sections.map(({ name, games }) => (
          <section key={name} className={`events-list__section events-list__section--${name.toLowerCase()}`} aria-label={sectionTitle(name, past)}>
            <h2 className="events-list__section-title">
              <button type="button" className="events-list__section-toggle" aria-expanded={!collapsed.has(name)} onClick={() => toggleSection(name)}>
                <span className="events-list__chevron" aria-hidden="true">›</span>
                {sectionTitle(name, past)}
                <span className="events-list__count">{games.length}</span>
              </button>
            </h2>
            {!collapsed.has(name) && (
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
            )}
          </section>
        ))}
        {empty && <p className="events-list__empty">No events match.</p>}
      </div>
    </section>
  )
}
