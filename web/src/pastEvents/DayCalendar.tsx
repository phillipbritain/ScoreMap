import { useLayoutEffect, useRef, useState } from 'react'
import { addMonths, dayAfterKey, fullDayName, monthGrid, monthName, monthOf, weekdayNames } from './calendarMonth'

interface DayCalendarProps {
  /** The day it opens on, lit as picked: the day of Past events showing, or today while live. */
  day: string
  /** Today, marked, and the last day it can pick. */
  today: string
  /** Picks a day, at once. */
  onPick: (day: string) => void
  /** Goes back to the When choices' days. */
  onBack: () => void
}

/**
 * Another day…'s calendar, in the When choices' place (see WhenChoices): Back to the days, a month's
 * days a week to a row from Sunday under its name, with arrows to the months either side but none after
 * today's. A tap or click on a day picks it at once. The day showing is lit in the on gradient and today
 * is ringed; days after today can't be picked. From the keyboard, focus starts on the day showing, and
 * moves by the arrow keys, Page Up and Page Down (see dayAfterKey), with Enter to pick.
 */
export function DayCalendar({ day, today, onPick, onBack }: DayCalendarProps) {
  const [month, setMonth] = useState(monthOf(day))
  // The day keyboard focus is on, the one day Tab reaches, or that the month opens on.
  const [focused, setFocused] = useState(day)
  const [movedByKey, setMovedByKey] = useState(false)
  const grid = useRef<HTMLDivElement>(null)
  const tabbable = monthOf(focused) === month ? focused : month === monthOf(today) ? today : `${month}-01`

  // Focus goes to the day showing as the calendar opens, and follows the keys after.
  useLayoutEffect(() => {
    grid.current?.querySelector<HTMLElement>(`[data-day="${focused}"]`)?.focus({ preventScroll: true })
  }, [focused, movedByKey])

  const turn = (months: number) => setMonth(addMonths(month, months))
  return (
    <div className="day-calendar">
      <div className="day-calendar__head">
        <button type="button" className="day-calendar__back" onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
          Back
        </button>
        <span className="day-calendar__month" aria-live="polite">
          {monthName(month)}
        </span>
        <button type="button" className="day-calendar__turn" aria-label="Month before" onClick={() => turn(-1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <button
          type="button"
          className="day-calendar__turn"
          aria-label="Month after"
          disabled={month >= monthOf(today)}
          onClick={() => turn(1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>
      <div className="day-calendar__weekdays" aria-hidden="true">
        {weekdayNames().map((name, i) => (
          <span key={i}>{name}</span>
        ))}
      </div>
      <div
        ref={grid}
        className="day-calendar__days"
        role="group"
        aria-label={monthName(month)}
        onKeyDown={(event) => {
          const next = dayAfterKey(tabbable, event.key, today)
          if (next === null) return
          // Its own: the menu's arrow keys (see moveByArrows) pass it by.
          event.preventDefault()
          setMonth(monthOf(next))
          setFocused(next)
          setMovedByKey((moved) => !moved)
        }}
      >
        {monthGrid(month).map((cell, i) =>
          cell === null ? (
            <span key={`gap-${i}`} />
          ) : (
            <button
              key={cell}
              type="button"
              className="day-calendar__day"
              data-day={cell}
              aria-label={fullDayName(cell)}
              aria-pressed={cell === day}
              aria-current={cell === today ? 'date' : undefined}
              disabled={cell > today}
              tabIndex={cell === tabbable ? 0 : -1}
              onClick={() => onPick(cell)}
            >
              {Number(cell.slice(8))}
            </button>
          ),
        )}
      </div>
    </div>
  )
}
