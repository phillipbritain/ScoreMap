// PROTOTYPE, throwaway: the rail's Feed button (and the phone Menu's entry) with an icon, and in some
// variants a name, that follow what shows: live or a day of Past events. ?feedProto=A..E; A is today's.
// The variant lives in the URL alone. `[` and `]` cycle.
import { useSyncExternalStore, type ReactNode } from 'react'
import type { WhenPast } from '../../pastEvents/pastEvents'
import { Broadcast, CalendarClock, CalendarDay, History, Pulse, Tower } from './feedIcons'

export const feedVariants = [
  { key: 'A', name: 'Today: calendar-clock, "Feed"' },
  { key: 'B', name: 'Broadcast / History, "When"' },
  { key: 'C', name: 'Pulse / Calendar day, "Feed"' },
  { key: 'D', name: 'Words: LIVE / DEC 8, "Showing"' },
  { key: 'E', name: 'Tower / Calendar-clock, "Live" or "Past events"' },
] as const
export type FeedVariant = (typeof feedVariants)[number]['key']

const param = 'feedProto'
const listeners = new Set<() => void>()

function read(): FeedVariant | null {
  if (!import.meta.env.DEV) return null
  const value = new URLSearchParams(window.location.search).get(param)
  if (value === null) return null
  return feedVariants.some((variant) => variant.key === value) ? (value as FeedVariant) : 'A'
}

function write(variant: FeedVariant) {
  const url = new URL(window.location.href)
  url.searchParams.set(param, variant)
  window.history.replaceState(window.history.state, '', url)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The variant picked, or null without the param. */
export function useFeedVariant(): FeedVariant | null {
  return useSyncExternalStore(subscribe, read)
}

export function cycle(current: FeedVariant, by: number) {
  const index = feedVariants.findIndex((variant) => variant.key === current)
  write(feedVariants[(index + by + feedVariants.length) % feedVariants.length].key)
}

/** The day of Past events showing, as YYYY-MM-DD, or null live. */
function shownDay(past: WhenPast | undefined): string | null {
  if (!past?.showing) return null
  return past.day ?? past.today
}

function dayParts(day: string) {
  const date = new Date(`${day}T12:00:00Z`)
  return {
    month: new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' }).format(date).toUpperCase(),
    date: String(date.getUTCDate()),
  }
}

/** The button's name (tooltip, menu title), by variant and what shows. */
export function feedName(variant: FeedVariant | null, past: WhenPast | undefined): string {
  switch (variant) {
    case 'B':
      return 'When'
    case 'D':
      return 'Showing'
    case 'E':
      return shownDay(past) ? 'Past events' : 'Live'
    default:
      return 'Feed'
  }
}

/**
 * The icon's drawing for a stroked 24-unit RailIcon svg, or, for D, words in place of an icon (as HTML,
 * so not inside the svg: `words` true).
 */
export function feedIcon(variant: FeedVariant | null, past: WhenPast | undefined): { svg?: ReactNode; words?: ReactNode; liveDot?: boolean } {
  const day = shownDay(past)
  switch (variant) {
    case 'B':
      // The icon's own dot says live, so the phone Menu's "Live" goes without its dot.
      return { svg: day ? <History /> : <Broadcast />, liveDot: !day }
    case 'C':
      return { svg: day ? <CalendarDay date={dayParts(day).date} /> : <Pulse /> }
    case 'D': {
      if (!day) {
        return {
          words: (
            <span className="feed-proto__words feed-proto__words--live">
              <span className="live-dot" aria-hidden="true" />
              LIVE
            </span>
          ),
        }
      }
      const { month, date } = dayParts(day)
      return {
        words: (
          <span className="feed-proto__words feed-proto__words--day">
            <span className="feed-proto__month">{month}</span>
            <span className="feed-proto__day">{date}</span>
          </span>
        ),
      }
    }
    case 'E':
      return { svg: day ? <CalendarClock /> : <Tower />, liveDot: !day }
    default:
      return { svg: <CalendarClock /> }
  }
}
