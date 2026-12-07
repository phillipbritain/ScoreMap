import type { CSSProperties } from 'react'
import type { Game } from '../games/game'
import { moveByArrows } from '../menus/arrowKeys'
import { useDropMenu } from '../menus/useDropMenu'

interface SportFilterProps {
  /** The sports with events on the globe, in name order. */
  sports: readonly string[]
  /** The sport the list is narrowed to, or null for every sport. */
  sport: string | null
  onSport: (sport: string | null) => void
  colorOf: (game: Pick<Game, 'sport'>) => string
}

/**
 * The events list's sport filter: a button at the end of its head opening a menu of All Sports and each
 * sport on the globe, with its color, to narrow the list to one; lit, with a dot in the sport's color,
 * while it's narrowed.
 */
export function SportFilter({ sports, sport, onSport, colorOf }: SportFilterProps) {
  const { open, setOpen, close, box, button, menu } = useDropMenu()
  const pick = (picked: string | null) => {
    close()
    onSport(picked)
  }
  const name = sport ? `Sport: ${sport}` : 'Filter by sport'
  return (
    <div ref={box} className="sport-filter">
      <button
        ref={button}
        type="button"
        className={sport ? 'list-head-button list-head-button--on' : 'list-head-button'}
        aria-label={name}
        data-tooltip={name}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (open && menu.current && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) moveByArrows(event.nativeEvent, menu.current)
        }}
      >
        <svg className="list-head-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 5h18M6 12h12M10 19h4" />
        </svg>
        {sport && <span className="sport-filter__badge" style={{ '--sport': colorOf({ sport }) } as CSSProperties} aria-hidden="true" />}
      </button>
      {open && (
        <div ref={menu} className="drop-menu drop-menu--end" role="menu" aria-label="Sport" onKeyDown={(event) => moveByArrows(event.nativeEvent, event.currentTarget)}>
          <div className="drop-menu__heading" role="presentation">Sport</div>
          <button type="button" role="menuitemradio" aria-checked={sport === null} className="drop-menu__item" onClick={() => pick(null)}>
            <span className="sport-dot sport-dot--all" aria-hidden="true" />
            All Sports
          </button>
          {sports.map((name) => (
            <button key={name} type="button" role="menuitemradio" aria-checked={sport === name} className="drop-menu__item" onClick={() => pick(name)}>
              <span className="sport-dot" style={{ '--sport': colorOf({ sport: name }) } as CSSProperties} aria-hidden="true" />
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
