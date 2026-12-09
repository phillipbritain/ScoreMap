import type { Game } from '../games/game'
import { pickedLeagueGames } from '../settings/visibleGames'
import type { ViewerSettings } from '../settings/viewerSettings'

/** The link's query parameter holding the day Past events show, as "2026-11-28" (see linkedPastDay). */
export const pastQuery = 'past'

/** The calendar day a time (ms since the epoch) falls on in a time zone (the browser's unless given), as "2026-11-28". */
export function dayIn(time: number, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(time)
}

/** The day `days` after `day` (before, for a negative number), both as "2026-11-28". */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Whether `text` is a real calendar day written as "2026-11-28". */
export function isDay(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && addDays(text, 0) === text
}

/**
 * The day a page opened at the query `search` (as `location.search` has it) shows Past events for, or
 * null for the running game board: its `past` day, or today for a day still to come. A plain link, or one
 * whose day can't be read, opens the running game board.
 */
export function linkedPastDay(search: string, today: string): string | null {
  const day = new URLSearchParams(search).get(pastQuery)
  if (day === null || !isDay(day)) return null
  return day > today ? today : day
}

/** The page's address `href` with Past events' `day` in it, or with none for the running game board, the rest of it kept. */
export function addressWithPastDay(href: string, day: string | null): string {
  const url = new URL(href)
  if (day === null) url.searchParams.delete(pastQuery)
  else url.searchParams.set(pastQuery, day)
  return url.toString()
}

/**
 * Today's Past events: those fetched, joined by each of the running game board's events that started
 * on `day` (in `timeZone`, the browser's unless given) as it turns Final, as the board has it.
 */
export function withBoardFinals(fetched: readonly Game[], board: readonly Game[], day: string, timeZone?: string): Game[] {
  const finals = board.filter((game) => game.status === 'Final' && dayIn(Date.parse(game.startTime), timeZone) === day)
  if (finals.length === 0) return [...fetched]
  const key = (game: Game) => `${game.league}/${game.id}`
  const joined = new Set(finals.map(key))
  return [...fetched.filter((game) => !joined.has(key(game))), ...finals]
}

/**
 * The Past events the globe shows under the viewer's settings: those in their leagues and conferences,
 * the same picks as on the running game board. Top Events and "Show upcoming and recently finished events" are about the running game board, so
 * they don't apply.
 */
export function shownPastEvents(games: readonly Game[], settings: ViewerSettings): Game[] {
  return pickedLeagueGames(games, settings)
}

/** A day as the viewer reads it, in their language: "Sat, Nov 28". */
export function dayName(day: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(Date.parse(`${day}T12:00:00Z`))
}

/** How many days the When choices list to pick at once, today among them; earlier ones are picked from a calendar. */
export const recentDays = 7

/**
 * A day of Past events as it's named: one of the When choices' own days by name ("Sat, Nov 28"), and
 * an earlier one, picked from the calendar, by its date ("10/12/2026").
 */
export function pastDayName(day: string, today: string, locale?: string): string {
  if (day >= addDays(today, -(recentDays - 1))) return dayName(day, locale)
  const [year, month, date] = day.split('-')
  return `${month}/${date}/${year}`
}

/**
 * The message over an empty globe in Past events, so the viewer knows it isn't broken. `games` is
 * null while the day's events are on their way.
 */
export function noPastEventsMessage(
  games: readonly Game[] | null,
  shown: readonly Game[],
  day: string,
  today: string,
  failed: boolean,
  locale?: string,
): string | null {
  if (failed) return "Past events couldn't be loaded. Trying again shortly."
  if (games === null || shown.length > 0) return null
  if (games.length === 0) return `No Final events on ${pastDayName(day, today, locale)}.`
  return 'No events match your settings.'
}

/** What the When choices and labels need of Past events (see usePastEvents): whether they show, which day, and today. */
export interface WhenPast {
  showing: boolean
  day: string | null
  today: string
}

/** What shows, in a few words: null live, or a day of Past events ("Today, Final", "Sun, Aug 2", "10/12/2026"). */
export function pastDayLabel(past: WhenPast): string | null {
  if (!past.showing) return null
  return past.day === past.today ? 'Today, Final' : pastDayName(past.day ?? past.today, past.today)
}
