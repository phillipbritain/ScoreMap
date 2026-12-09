import { addDays } from './pastEvents'

/**
 * The months and days of the day calendar (see DayCalendar), as plain text in the viewer's own days
 * ("2026-08" a month, "2026-08-02" a day), worked out in UTC so no time zone moves a day.
 */

/** The month a day is in: "2026-08" for "2026-08-02". */
export function monthOf(day: string): string {
  return day.slice(0, 7)
}

/** The month this many months on (back, for a negative count). */
export function addMonths(month: string, months: number): string {
  const [year, number] = month.split('-').map(Number)
  const index = year * 12 + (number - 1) + months
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`
}

/**
 * A month's days as its calendar lays them out, a week to a row from Sunday: a gap (null) for each
 * weekday before its first, then each of its days.
 */
export function monthGrid(month: string): (string | null)[] {
  const [year, number] = month.split('-').map(Number)
  const firstWeekday = new Date(Date.UTC(year, number - 1, 1)).getUTCDay()
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const days = Array.from({ length }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
  return [...Array<null>(firstWeekday).fill(null), ...days]
}

/** A month as the viewer reads it, in their language: "August 2026". */
export function monthName(month: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${month}-15T12:00:00Z`))
}

/** The weekdays' short names, from Sunday, in the viewer's language: "S", "M", … */
export function weekdayNames(locale?: string): string[] {
  // January 1, 2023 was a Sunday.
  const format = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' })
  return Array.from({ length: 7 }, (_, i) => format.format(Date.UTC(2023, 0, 1 + i)))
}

/** A day as a screen reader says it, in the viewer's language: "Sunday, August 2, 2026". */
export function fullDayName(day: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    .format(Date.parse(`${day}T12:00:00Z`))
}

/**
 * The day a key moves the calendar's focus to from this one, or null for a key it doesn't take: ← and
 * → a day, ↑ and ↓ a week, Page Up and Page Down a month (to the same date, or the month's last); never
 * past today.
 */
export function dayAfterKey(day: string, key: string, today: string): string | null {
  const moved = (() => {
    switch (key) {
      case 'ArrowLeft':
        return addDays(day, -1)
      case 'ArrowRight':
        return addDays(day, 1)
      case 'ArrowUp':
        return addDays(day, -7)
      case 'ArrowDown':
        return addDays(day, 7)
      case 'PageUp':
      case 'PageDown': {
        const month = addMonths(monthOf(day), key === 'PageUp' ? -1 : 1)
        const last = monthGrid(month).at(-1)!
        const same = `${month}-${day.slice(8)}`
        return same > last ? last : same
      }
      default:
        return null
    }
  })()
  if (moved === null) return null
  return moved > today ? today : moved
}
