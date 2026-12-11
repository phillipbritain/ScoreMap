import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from 'react'
import { fireworksInPanel } from '../celebration/celebration'
import { teamColors } from '../celebration/teamColors'
import type { Game } from '../games/game'
import { focusGameNavigation } from '../games/gameFocus'
import { useLeaving } from '../motion/useLeaving'
import { EventPanel, panelLeaveDuration } from '../panel/EventPanel'
import { eventReference } from '../panel/eventReference'
import { gameColor } from '../settings/gameColor'
import {
  celebrationLength,
  noneCelebrated,
  sessionOpenEvents,
  startOpenEvent,
  type Celebrated,
  type FindEvent,
  type OpenEventLifecycle,
  type OpenEventPast,
  type OpenEventState,
} from './openEventLifecycle'

export { celebrationLength }

/**
 * How long a panel closing itself after its event's celebration takes to go, in milliseconds: it slides
 * down slower than a close does (see .event-panel--leaving[data-leave='celebrated']).
 */
export const celebratedPanelLeaveDuration = 550

/** Looks events up by their event link on the server: the running game board's, or a demo's. */
function serverEventLinks(demo: boolean): FindEvent {
  return async (id, signal) => {
    const query = new URLSearchParams({ id, ...(demo ? { demo: 'true' } : {}) })
    const response = await fetch(`/api/event-link?${query}`, { signal })
    if (response.status === 404) return null
    if (!response.ok) throw new Error('Event lookup failed')
    return response.json()
  }
}

const initialState: OpenEventState = {
  selectedGameId: null,
  celebrated: noneCelebrated,
  forcedFor: () => null,
  initialTab: () => undefined,
  outsideBoard: () => false,
}

/** Opaque handle shared between the open-event hold (before globeScreen) and the panel adapter (after globeScreen). */
export interface OpenEventSession {
  readonly celebrated: Celebrated
  readonly forced: Game | null
  readonly _internal: {
    state: OpenEventState
    lifecycle: RefObject<OpenEventLifecycle | null>
    setCallbacks: (next: SessionCallbacks) => void
    board: readonly Game[] | null
    past: OpenEventPast
  }
}

interface SessionCallbacks {
  pickDay: (day: string) => void
  center: (gameId: string) => void
  celebrateStart: (game: Game) => void
  celebratedLeave: (gameId: string) => void
}

const noop = () => {}

/**
 * Starts the open-event lifecycle and projects its hold (`celebrated` and `forced`) synchronously for
 * `globeScreen`. Pair with `useOpenEvent` once the events shown on the globe are known.
 */
export function useOpenEventSession(board: readonly Game[] | null, past: OpenEventPast, demo: boolean): OpenEventSession {
  const [state, setState] = useState<OpenEventState>(initialState)
  const lifecycle = useRef<OpenEventLifecycle | null>(null)
  const callbacks = useRef<SessionCallbacks>({
    pickDay: noop,
    center: noop,
    celebrateStart: noop,
    celebratedLeave: noop,
  })

  useEffect(() => {
    const started = startOpenEvent(
      {
        storage: sessionOpenEvents,
        findEvent: serverEventLinks(demo),
        onPickDay: (day) => callbacks.current.pickDay(day),
        onCenter: (gameId) => callbacks.current.center(gameId),
        onCelebrateStart: (game) => callbacks.current.celebrateStart(game),
        onCelebratedLeave: (gameId) => callbacks.current.celebratedLeave(gameId),
      },
      setState,
    )
    lifecycle.current = started
    setState(started.state)
    return () => {
      started.stop()
      lifecycle.current = null
    }
  }, [demo])

  const setCallbacks = useCallback((next: SessionCallbacks) => {
    callbacks.current = next
  }, [])

  return {
    celebrated: state.celebrated,
    forced: state.forcedFor({ board, past }),
    _internal: { state, lifecycle, setCallbacks, board, past },
  }
}

interface OpenEventOptions {
  /** The events on the globe and in the events list: the open event is one of them, its panel closing once it isn't. */
  shown: readonly Game[]
  revealed: boolean
  demo: boolean
  /** Whether the welcome tour deck is currently open: what was open before a reload comes back once it's done. */
  inTour: boolean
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
 * Thin React/DOM adapter over `openEventLifecycle.ts`: wires focus restoration, panel leaving
 * transitions, and panel fireworks to the open-event lifecycle.
 */
export function useOpenEvent(
  session: OpenEventSession,
  { shown, revealed, demo, inTour, celebrates, pickDay, center }: OpenEventOptions,
): OpenEvent {
  const { state, lifecycle, setCallbacks, board, past } = session._internal
  const game = inTour ? null : (shown.find((item) => item.id === state.selectedGameId) ?? null)

  const element = useRef<HTMLElement>(null)
  const origin = useRef<HTMLElement | null>(null)
  const focusPanel = useRef(false)
  const focused = useRef<HTMLElement | null>(null)
  const playedColor = useRef<string | null>(null)

  const currentColor = game ? gameColor(game) : null
  const currentStatus = game?.status ?? null
  useEffect(() => {
    if (currentStatus !== 'Final') playedColor.current = currentColor
  }, [currentColor, currentStatus])

  // Keep latest callbacks wired for the lifecycle's async effects and timers.
  useEffect(() => {
    setCallbacks({
      pickDay,
      center,
      celebrateStart(finished) {
        const panelEl = element.current
        if (!panelEl) return
        void teamColors(finished, playedColor.current ?? gameColor(finished) ?? '#ffffff').then((colors) => {
          if (panelEl.isConnected) fireworksInPanel(panelEl, colors)
        })
      },
      celebratedLeave() {
        if (element.current) element.current.dataset.leave = 'celebrated'
      },
    })
  })

  useEffect(() => {
    lifecycle.current?.sync({ board, past, shown, revealed, inTour, celebrates })
  }, [lifecycle, state, board, past, shown, revealed, inTour, celebrates])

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

  const open = useCallback((gameId: string) => {
    const active = document.activeElement
    const activeForGame = active instanceof HTMLElement && active.dataset.gameId === gameId ? active : null
    const keyboard = activeForGame !== null && activeForGame.matches(':focus-visible')
    origin.current = activeForGame ?? document.querySelector<HTMLElement>(`.score-card[data-game-id="${CSS.escape(gameId)}"]`)
    focusPanel.current = keyboard
    const alreadySelected = lifecycle.current?.state.selectedGameId === gameId
    lifecycle.current?.open(gameId)
    if (keyboard && alreadySelected) {
      element.current?.querySelector<HTMLElement>('.event-panel__close')?.focus({ preventScroll: true })
      focusPanel.current = false
    }
  }, [lifecycle])

  const close = useCallback(({ restoreFocus = true } = {}) => {
    lifecycle.current?.close()
    if (restoreFocus) returnFocus()
    else origin.current = null
  }, [lifecycle, returnFocus])

  const opener = useCallback(() => origin.current, [])
  const leaveDuration = useCallback(
    (left: Game) => (state.celebrated.has(left.id) ? celebratedPanelLeaveDuration : panelLeaveDuration),
    [state.celebrated],
  )
  const { shown: panelGame, leaving, key } = useLeaving(game, leaveDuration)

  return {
    game,
    open,
    close,
    forget() {
      lifecycle.current?.forget()
    },
    changeFeed(change) {
      origin.current = null
      lifecycle.current?.changeFeed(change)
    },
    element,
    panel: panelGame && {
      key,
      props: {
        ref: leaving ? undefined : element,
        game: panelGame,
        reference: eventReference(panelGame, {
          demo,
          pastDay: past.showing && past.day ? { day: past.day, timeZone: past.timeZone } : null,
          outsideBoard: state.outsideBoard(panelGame.id),
        }),
        initialTab: state.initialTab(panelGame.id),
        onTabChange: inTour ? undefined : (tab) => lifecycle.current?.rememberTab(panelGame, tab),
        opener,
        onClose: close,
        leaving,
      },
    },
  }
}
