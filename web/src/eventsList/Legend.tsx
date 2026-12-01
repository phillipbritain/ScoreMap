import type { CSSProperties } from 'react'
import type { Game } from '../games/game'

/** The legend, in globe view: each sport with events on the globe now, by its color (see screenModel). */
export function Legend({ sports, colorOf }: { sports: readonly string[]; colorOf: (game: Pick<Game, 'sport'>) => string }) {
  if (sports.length === 0) return null
  return (
    <ul className="legend" aria-label="Sport colors">
      {sports.map((sport) => (
        <li key={sport} style={{ '--sport': colorOf({ sport }) } as CSSProperties}>
          <span className="sport-dot" aria-hidden="true" />
          {sport}
        </li>
      ))}
    </ul>
  )
}
