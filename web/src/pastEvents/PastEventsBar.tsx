import { addDays, dayName, isDay } from './pastEvents'

interface PastEventsBarProps {
  /** The day shown, as "2026-11-28"; null while the day they open on is being found. */
  day: string | null
  /** The latest day that can be picked. */
  today: string
  onPick: (day: string) => void
  /** Goes back to the running game board. */
  onBackToLive: () => void
  /** Whether it's a demo's, so it sits under the demo's label. */
  demo?: boolean
}

/**
 * The bar over the top of the globe while it shows Past events: the day picker, today or any day before
 * it, with a day back and a day forward, and Back to live, to the running game board.
 */
export function PastEventsBar({ day, today, onPick, onBackToLive, demo = false }: PastEventsBarProps) {
  return (
    <div className={demo ? 'past-events-bar past-events-bar--demo' : 'past-events-bar'} role="group" aria-label="Past events">
      <span className="past-events-bar__title">Past events</span>
      <div className="past-events-bar__day">
        <button
          type="button"
          className="past-events-bar__step"
          aria-label={day ? `Day before, ${dayName(addDays(day, -1))}` : 'Day before'}
          data-tooltip="Day before"
          disabled={!day}
          onClick={() => day && onPick(addDays(day, -1))}
        >
          ‹
        </button>
        <input
          type="date"
          className="past-events-bar__date"
          aria-label="Day"
          value={day ?? ''}
          max={today}
          disabled={!day}
          onChange={(event) => {
            const picked = event.target.value
            if (isDay(picked)) onPick(picked > today ? today : picked)
          }}
        />
        <button
          type="button"
          className="past-events-bar__step"
          aria-label={day ? `Day after, ${dayName(addDays(day, 1))}` : 'Day after'}
          data-tooltip="Day after"
          disabled={!day || day >= today}
          onClick={() => day && onPick(addDays(day, 1))}
        >
          ›
        </button>
      </div>
      <button type="button" className="past-events-bar__live" onClick={onBackToLive}>
        Back to live
      </button>
    </div>
  )
}
