import { useLayoutEffect, useRef, useState } from 'react'
import { DayCalendar } from './DayCalendar'
import { addDays, dayName, recentDays, type WhenPast } from './pastEvents'

interface WhenChoicesProps {
  past: WhenPast
  /** Shows Past events for a day, never later than today: from a day's row or Another day…'s calendar. */
  onPick: (day: string) => void
  /** Goes back to live: the running game board. */
  onLive: () => void
}

/**
 * The choices between live and a day of Past events: Live now, a heading, today and the days of the
 * week before it, and Another day…, opening the day calendar in their place (see DayCalendar), with
 * Back to them. In the rail's Feed menu (or the phone Menu's Feed panel), in Extra's rows.
 */
export function WhenChoices({ past, onPick, onLive }: WhenChoicesProps) {
  const [calendar, setCalendar] = useState(false)
  // Back from the calendar, focus goes back to Another day….
  const [backsFromCalendar, setBacksFromCalendar] = useState(0)
  const another = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (backsFromCalendar > 0) another.current?.focus({ preventScroll: true })
  }, [backsFromCalendar])
  const item = 'more__item when-choices__item'
  const pick = (day: string) => onPick(day > past.today ? past.today : day)
  if (calendar) {
    return (
      <DayCalendar
        day={past.day ?? past.today}
        today={past.today}
        onPick={pick}
        onBack={() => {
          setCalendar(false)
          setBacksFromCalendar((backs) => backs + 1)
        }}
      />
    )
  }
  return (
    <>
      <button type="button" role="menuitemradio" aria-checked={!past.showing} className={item} onClick={onLive}>
        <span className="live-dot" aria-hidden="true" />
        Live now
      </button>
      <div className="when-choices__heading" role="presentation">
        Past events
      </div>
      {Array.from({ length: recentDays }, (_, back) => addDays(past.today, -back)).map((day, back) => (
        <button
          key={day}
          type="button"
          role="menuitemradio"
          aria-checked={past.showing && past.day === day}
          className={item}
          onClick={() => pick(day)}
        >
          {back === 0 ? 'Today (Final so far)' : back === 1 ? 'Yesterday' : dayName(day)}
        </button>
      ))}
      <button
        ref={another}
        type="button"
        role="menuitem"
        className={`${item} when-choices__item--other`}
        onClick={() => setCalendar(true)}
      >
        <svg className="when-choices__glyph" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
        Another day…
      </button>
    </>
  )
}
