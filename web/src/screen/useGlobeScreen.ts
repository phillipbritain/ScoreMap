import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Game } from '../games/game'
import type { JustHappened } from '../games/justHappened'
import type { PinnedEvents } from '../games/pinnedEvents'
import { boardTime, type BoardClock } from '../live/boardClock'
import { useOpenEvent, useOpenEventHold, type OpenEvent } from '../openEvent/useOpenEvent'
import { usePastEvents, type PastEvents } from '../pastEvents/usePastEvents'
import type { ViewerSettings } from '../settings/viewerSettings'
import { globeScreen, type GlobeScreen, type ListFilters, type ListSection, type ScreenSources, type TourOnScreen } from './globeScreen'

// How often, in real time, the screen is looked at again, as Upcoming events come within 30 minutes of
// their start or fill-in events' days end: each second, so a sped-up scenario keeps up.
const tickMs = 1000

const noGames: readonly Game[] = []

/** What the globe screen is worked out from, as App has it. */
export interface GlobeScreenInput {
  /** Whether this is a demo (ADR-0019), whose Past events and event links are its own. */
  demo: boolean
  /** The running game board as served; null until its first snapshot. */
  board: readonly Game[] | null
  /** What just happened on the running game board. */
  changes: JustHappened
  /** The running game board's clock (see boardClock); null until it's known. */
  clock: BoardClock | null
  /** The welcome tour (see useWelcomeTour), with its hold on the open event while it runs. */
  tour: TourOnScreen & { selection?: { gameId: string | null; onChange: (gameId: string | null) => void } }
  settings: ViewerSettings
  /** The pinned events: those that leave the globe are dropped (see GlobeScreen.dropsPins). */
  pins: PinnedEvents
  filters: ListFilters
  /** Whether the globe still waits for its first events (see LoadingStage). */
  waitingForGames: boolean
  /** Whether the globe has been revealed (see revealPhase). */
  revealed: boolean
  /** Picks an event on the globe, opening its panel and turning the globe to it. */
  center: (gameId: string) => void
}

/** The globe screen as it is now, with the Feed and the open event. */
export interface GlobeScreenNow extends GlobeScreen {
  /** The Feed's Past events: picking a day or going back to live closes the open event (see OpenEvent.changeFeed). */
  feed: PastEvents
  openEvent: OpenEvent
}

/**
 * What the globe and the events list show (see globeScreen), from the Feed (the running game board, or
 * a day of Past events), the welcome tour, the viewer's settings, pinned events and list filters, and
 * the open event's hold on the globe; with the open event (see useOpenEvent). Worked out again at the
 * board's time when what it's from changes, and each second between, its arrays the same while what's
 * in them is, so a quiet second renders nothing. Pinned events whose events have left the globe are
 * dropped.
 */
export function useGlobeScreen({ demo, board, changes, clock, tour, settings, pins, filters, waitingForGames, revealed, center }: GlobeScreenInput): GlobeScreenNow {
  const past = usePastEvents(demo, board, clock)
  const hold = useOpenEventHold(board, past, demo)
  const pinned = useSyncExternalStore(pins.subscribe, pins.games)
  const screen = useScreenAtBoardTime({
    board,
    changes,
    past: { showing: past.showing, games: past.games, failed: past.failed, day: past.day, today: past.today },
    tour: { step: tour.step, games: tour.games, justHappened: tour.justHappened },
    celebrated: hold.celebrated,
    forced: hold.forced,
    settings,
    pinned,
    filters,
    waitingForGames,
    revealed,
  }, clock)
  const openEvent = useOpenEvent(hold, {
    shown: screen.events ?? noGames, revealed, demo, tour: tour.selection, celebrates: screen.celebrates, pickDay: past.pick, center,
  })

  const { dropsPins, pinnedOnGlobe } = screen
  useEffect(() => {
    if (dropsPins) pins.retain(new Set(pinnedOnGlobe))
  }, [dropsPins, pinnedOnGlobe, pins])

  return {
    ...screen,
    feed: { ...past, pick: (day) => openEvent.changeFeed(() => past.pick(day)), close: () => openEvent.changeFeed(past.close) },
    openEvent,
  }
}

/** The screen, and what it was worked out from. */
interface Looked {
  sources: ScreenSources
  clock: BoardClock | null
  screen: GlobeScreen
}

/**
 * The globe screen at the board's time, read from its clock (see boardTime): at once when its sources
 * or the clock change, and each second between, the clock's ticks re-rendering only when they change it.
 */
function useScreenAtBoardTime(sources: ScreenSources, clock: BoardClock | null): GlobeScreen {
  const [looked, setLooked] = useState<Looked>(() => ({ sources, clock, screen: screenNow(sources, clock) }))
  let current = looked
  // Worked out again at the time now when what it's from changes, as React's pattern for state from earlier renders.
  if (clock !== looked.clock || !sameSources(sources, looked.sources)) {
    current = { sources, clock, screen: steadied(looked.screen, screenNow(sources, clock)) }
    setLooked(current)
  }
  // The ticks look at the latest, and set state only when the screen changes.
  const latest = useRef(current)
  useEffect(() => {
    latest.current = current
  })
  useEffect(() => {
    const timer = setInterval(() => {
      const { sources, clock, screen } = latest.current
      const next = steadied(screen, screenNow(sources, clock))
      if (next !== screen) setLooked({ sources, clock, screen: next })
    }, tickMs)
    return () => clearInterval(timer)
  }, [])
  return current.screen
}

function screenNow(sources: ScreenSources, clock: BoardClock | null): GlobeScreen {
  return globeScreen(sources, boardTime(clock, Date.now()))
}

function sameSources(a: ScreenSources, b: ScreenSources): boolean {
  const { past, tour, ...rest } = a
  return sameFields<Omit<ScreenSources, 'past' | 'tour'>>(rest, b) && sameFields(past, b.past) && sameFields(tour, b.tour)
}

/** Whether `b` has each of `a`'s fields the same. */
function sameFields<T extends object>(a: T, b: T): boolean {
  return (Object.keys(a) as (keyof T)[]).every((key) => a[key] === b[key])
}

/** The next screen, keeping the last one's arrays where what's in them is the same, and the last screen itself if all is. */
function steadied(before: GlobeScreen, next: GlobeScreen): GlobeScreen {
  const kept: GlobeScreen = {
    ...next,
    events: sameItems(before.events, next.events) ? before.events : next.events,
    sections: sameSections(before.sections, next.sections) ? before.sections : next.sections,
    cardEvents: sameItems(before.cardEvents, next.cardEvents) ? before.cardEvents : next.cardEvents,
    pinnedOnGlobe: sameItems(before.pinnedOnGlobe, next.pinnedOnGlobe) ? before.pinnedOnGlobe : next.pinnedOnGlobe,
  }
  return sameFields(kept, before) ? before : kept
}

function sameItems<T>(a: readonly T[] | null, b: readonly T[] | null): boolean {
  return a === b || (a !== null && b !== null && a.length === b.length && a.every((item, i) => item === b[i]))
}

function sameSections(a: readonly ListSection[], b: readonly ListSection[]): boolean {
  return a.length === b.length && a.every((section, i) => section.name === b[i].name && sameItems(section.games, b[i].games))
}
