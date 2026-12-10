import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ComponentProps, type RefObject } from 'react'
import { finishedWhileShown, noneCelebrated, withCelebrated, withoutCelebrated, type Celebrated, type SeenGame } from '../celebration/celebrated'
import { fireworksInPanel } from '../celebration/celebration'
import { teamColors } from '../celebration/teamColors'
import { eventLinkId, serverEventLinks, sessionOpenEvents } from '../games/eventLink'
import type { Game } from '../games/game'
import { focusGameNavigation } from '../games/gameFocus'
import { openingEventAfter, readOpeningEvent, startOpeningEvent, type OpeningEventMoment, type OpeningEventSources } from '../games/openingEventLifecycle'
import { useLeaving } from '../motion/useLeaving'
import { EventPanel, panelLeaveDuration } from '../panel/EventPanel'
import { eventReference } from '../panel/eventReference'
import { gameColor } from '../settings/gameColor'

/** From the finish to the panel closing itself, in milliseconds: the fireworks show and a moment after. */
export const celebrationLength = 4200

/**
 * How long a panel closing itself after its event's celebration takes to go, in milliseconds: it slides
 * down slower than a close does (see .event-panel--leaving[data-leave='celebrated']).
 */
export const celebratedPanelLeaveDuration = 550

/** The welcome tour's hold on the open event while it runs (see useWelcomeTour). */
interface TourSelection {
  gameId: string | null
  onChange: (gameId: string | null) => void
}

/**
 * What the open event holds on the globe, kept from before the globe screen is worked out: the events
 * whose celebration has closed their panel, which leave the globe, and the event being brought back
 * after a reload, which the globe must have (see openingEventLifecycle). useOpenEvent does the rest
 * once the events on the globe are known.
 */
export function useOpenEventHold(board: readonly Game[] | null, past: OpeningEventSources['past'], demo: boolean) {
  const [opening, send] = useReducer(openingEventAfter, sessionOpenEvents, (storage) => startOpeningEvent(storage.load()))
  const [celebrated, setCelebrated] = useState<Celebrated>(noneCelebrated)
  const boardGames = useMemo(() => board && withoutCelebrated(board, celebrated), [board, celebrated])
  const findEvent = useMemo(() => serverEventLinks(demo), [demo])
  const sources: OpeningEventSources = { games: board, boardGames, past }
  return { opening, send, celebrated, setCelebrated, findEvent, sources, forced: readOpeningEvent(opening, sources).forcedGame }
}

export type OpenEventHold = ReturnType<typeof useOpenEventHold>

interface OpenEventOptions {
  /** The events on the globe and in the events list: the open event is one of them, its panel closing once it isn't. */
  shown: readonly Game[]
  revealed: boolean
  demo: boolean
  /** The welcome tour's hold on the open event while it runs: what was open before a reload comes back once it's done. */
  tour: TourSelection | undefined
  /** Whether an event finishing while its panel is open celebrates there (see GlobeScreen.celebrates). */
  celebrates: boolean
  /** Shows Past events for a day. */
  pickDay: (day: string) => void
  /** Picks an event on the globe, opening its panel and turning the globe to it. */
  center: (gameId: string) => void
}

/** What the event panel is given by its open event. */
export type OpenEventPanelProps = Pick<ComponentProps<typeof EventPanel>, 'ref' | 'game' | 'reference' | 'initialTab' | 'onTabChange' | 'opener' | 'onClose' | 'leaving'>

/** The open event (see GLOSSARY.md "Event panel"): the event whose panel is open, and its panel. */
export interface OpenEvent {
  /** The open event, among the events shown; null when no panel is open. */
  game: Game | null
  /** Opens an event's panel as the viewer picks it: what was open before a reload no longer comes back. */
  open(gameId: string): void
  /** Closes the panel, focus going back where it was opened from unless `restoreFocus` is false. */
  close(options?: { restoreFocus?: boolean }): void
  /** Stops bringing back what was open before a reload, and forgets it: the welcome tour starting again. */
  forget(): void
  /** Picks a day of Past events or goes back to live (`change`): the panel closes, focus left where it is, and what was open before a reload no longer comes back. */
  changeFeed(change: () => void): void
  /** The panel's element while it's open, for the globe to center events clear of it. */
  element: RefObject<HTMLElement | null>
  /**
   * The event panel as it shows, kept a moment as it leaves (longer after a celebration, as it slides
   * away slower): its key, new each time it opens afresh, and what it's given. Null when none shows.
   */
  panel: { key: number; props: OpenEventPanelProps } | null
}

/**
 * The open event, once the events shown are known: the selection (the welcome tour's while it runs),
 * the keyboard's journey into its panel and back, bringing back what was open before a reload with its
 * tab and keeping what's open saved for the next, its celebration closing its panel, and the panel's
 * leaving. The open event is looked up among the events shown on every change, so its panel stays
 * current; it closes when the event leaves them, whether it left the Feed or the viewer's settings now
 * hide it, and doesn't come back if the event does.
 */
export function useOpenEvent(hold: OpenEventHold, { shown, revealed, demo, tour, celebrates, pickDay, center }: OpenEventOptions): OpenEvent {
  const { opening, send, celebrated, setCelebrated, findEvent, sources } = hold
  const inTour = tour !== undefined
  const { game, element, selectGame, closeGame, opener } = useSelection(shown, tour)

  // Bringing back what was open before a reload, and keeping what's open saved for the next.
  const moment: OpeningEventMoment = { ...sources, revealed, inTour, selectedGameId: game?.id ?? null }
  const read = readOpeningEvent(opening, moment)
  const settles = openingEventAfter(opening, { kind: 'seen', moment }) !== opening
  useEffect(() => {
    if (settles) send({ kind: 'seen', moment })
  })

  const { lookingUp } = read
  useEffect(() => {
    if (lookingUp === null) return
    const controller = new AbortController()
    void findEvent(lookingUp, controller.signal).then(
      (found) => { if (!controller.signal.aborted) send({ kind: 'lookedUp', id: lookingUp, game: found, failed: false }) },
      () => { if (!controller.signal.aborted) send({ kind: 'lookedUp', id: lookingUp, game: null, failed: true }) },
    )
    return () => controller.abort()
  }, [findEvent, lookingUp, send])

  // New each render, as Past events' pick is: the effect below uses the latest.
  const globe = useRef({ pickDay, center })
  useEffect(() => { globe.current = { pickDay, center } })
  const { dayToPick, gameToCenter } = read
  const remembering = !read.restoring && !inTour
  const openId = game && eventLinkId(game)
  const openStatus = game?.status
  useEffect(() => {
    if (dayToPick !== null) globe.current.pickDay(dayToPick)
    // The globe has received the event and can now open its panel and turn to it.
    else if (gameToCenter !== null) globe.current.center(gameToCenter)
    else if (remembering) sessionOpenEvents.remember(openId, openStatus)
  }, [dayToPick, gameToCenter, remembering, openId, openStatus])

  // An event finishing while its panel is open celebrates there, then the panel closes itself and the
  // event leaves the globe with it.
  const celebrate = useCallback((gameId: string) => setCelebrated((before) => withCelebrated(before, gameId, sources.games ?? [])), [setCelebrated, sources.games])
  usePanelCelebration(celebrates ? game : null, element, game && gameColor(game), celebrate)

  const leaveDuration = useCallback((left: Game) => (celebrated.has(left.id) ? celebratedPanelLeaveDuration : panelLeaveDuration), [celebrated])
  const { shown: panelGame, leaving, key } = useLeaving(game, leaveDuration)

  return {
    game,
    open(gameId) {
      if (!inTour) send({ kind: 'selected', gameId })
      selectGame(gameId)
    },
    close: closeGame,
    forget() {
      send({ kind: 'cancelled' })
      sessionOpenEvents.remember(null)
    },
    changeFeed(change) {
      send({ kind: 'cancelled' })
      closeGame({ restoreFocus: false })
      change()
    },
    element,
    panel: panelGame && {
      key,
      props: {
        ref: leaving ? undefined : element,
        game: panelGame,
        reference: eventReference(panelGame, {
          demo,
          pastDay: sources.past.showing && sources.past.day ? { day: sources.past.day, timeZone: sources.past.timeZone } : null,
          outsideBoard: read.outsideBoard(panelGame.id),
        }),
        initialTab: read.tabFor(panelGame.id),
        onTabChange: inTour ? undefined : (tab) => sessionOpenEvents.rememberTab(eventLinkId(panelGame), tab),
        opener,
        onClose: closeGame,
        leaving,
      },
    },
  }
}

/** The selection, and the keyboard's journey into the event panel and back from it. */
function useSelection(games: readonly Game[], tour: TourSelection | undefined) {
  const [localGameId, setLocalGameId] = useState<string | null>(null)
  const selectedGameId = tour ? tour.gameId : localGameId
  const setSelectedGameId = tour?.onChange ?? setLocalGameId
  const element = useRef<HTMLElement>(null)
  const origin = useRef<HTMLElement | null>(null)
  const focusPanel = useRef(false)
  const focused = useRef<HTMLElement | null>(null)
  const game = games.find((shown) => shown.id === selectedGameId) ?? null
  // Forget a hidden/removed selection so it cannot reopen if the game returns.
  if (localGameId !== null && (tour || !game)) setLocalGameId(null)

  useEffect(() => {
    const remember = (event: FocusEvent) => {
      const target = event.target
      focused.current = target instanceof HTMLElement && (target.closest('[data-game-id]') || element.current?.contains(target))
        ? target : null
    }
    document.addEventListener('focusin', remember)
    return () => document.removeEventListener('focusin', remember)
  }, [])

  const returnFocus = useCallback(() => {
    const source = origin.current
    if (source?.isConnected && !source.closest('[inert]') && source.checkVisibility({ visibilityProperty: true })) source.focus({ preventScroll: true })
    else focusGameNavigation()
    origin.current = null
  }, [])

  useLayoutEffect(() => {
    if (game && focusPanel.current) {
      element.current?.querySelector<HTMLElement>('.event-panel__close')?.focus({ preventScroll: true })
      focusPanel.current = false
    } else if (focused.current && !focused.current.isConnected && document.activeElement === document.body) {
      // A filter or a feed removal detached the focused panel or control.
      returnFocus()
    }
  })

  const selectGame = useCallback((gameId: string) => {
    const active = document.activeElement
    const activeForGame = active instanceof HTMLElement && active.dataset.gameId === gameId ? active : null
    const keyboard = activeForGame !== null && activeForGame.matches(':focus-visible')
    origin.current = activeForGame ?? document.querySelector<HTMLElement>(`.score-card[data-game-id="${CSS.escape(gameId)}"]`)
    focusPanel.current = keyboard
    setSelectedGameId(gameId)
    if (keyboard && gameId === selectedGameId) {
      element.current?.querySelector<HTMLElement>('.event-panel__close')?.focus({ preventScroll: true })
      focusPanel.current = false
    }
  }, [selectedGameId, setSelectedGameId])

  const closeGame = useCallback(({ restoreFocus = true } = {}) => {
    setSelectedGameId(null)
    if (restoreFocus) returnFocus()
    else origin.current = null
  }, [returnFocus, setSelectedGameId])

  const opener = useCallback(() => origin.current, [])

  return { game, element, selectGame, closeGame, opener }
}

/**
 * The event panel's part in an event's celebration (see GLOSSARY.md "Celebration"): when its event
 * finishes while it's open, a fireworks show inside it in the teams' colors (`color` and white where
 * they can't be read), then, `celebrationLength` after the finish, it closes itself, sliding down its own
 * way (its data-leave), as `onCelebrated` takes the event off the globe. Closing the panel first, or
 * picking another event, stops it. With reduce motion there's no show, but it still closes itself.
 */
function usePanelCelebration(game: Game | null, panel: RefObject<HTMLElement | null>, color: string | null, onCelebrated: (gameId: string) => void): void {
  const seen = useRef<SeenGame | null>(null)
  // The latest, for the close to come: the callback changes as the events do.
  const celebrated = useRef(onCelebrated)
  useEffect(() => {
    celebrated.current = onCelebrated
  })
  const id = game?.id ?? null
  const status = game?.status ?? null
  // The event's color as it played: a Final event takes Final's.
  const played = useRef<string | null>(null)
  useEffect(() => {
    if (status !== 'Final') played.current = color
  }, [color, status])

  useEffect(() => {
    const before = seen.current
    seen.current = id && status ? { id, status } : null
    if (!game || !id || !finishedWhileShown(before, seen.current)) return
    const element = panel.current
    if (!element) return
    void teamColors(game, played.current ?? color ?? '#ffffff').then((colors) => {
      if (element.isConnected) fireworksInPanel(element, colors)
    })
    const timer = setTimeout(() => {
      element.dataset.leave = 'celebrated'
      celebrated.current(id)
    }, celebrationLength)
    return () => clearTimeout(timer)
    // Only the event and its status matter: a finish is a change of status.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, status])
}
