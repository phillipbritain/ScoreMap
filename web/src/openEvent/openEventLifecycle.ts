import type { Game, GameStatus } from '../games/game'
import { dayIn } from '../pastEvents/pastEvents'
import type { PastEventsState } from '../pastEvents/pastEventsLifecycle'

/** From the finish to the panel closing itself, in milliseconds: the fireworks show and a moment after. */
export const celebrationLength = 4200

/**
 * The open event panel, kept in the tab's session storage so a refresh opens it again: not in the
 * address, and gone with the tab.
 */
const openEventKey = 'scoremap.openEvent'

interface StoredOpenEvent {
  id: string
  tab?: string
  status: GameStatus
}

export type LinkedEvent = Game | { status: 'Disrupted' }

/** The id an event is known by across the running game board and Past events (see the server's event links). */
export function eventLinkId(game: Game): string {
  return game.eventLinkId ?? game.id
}

/** The event panel open when the tab was last refreshed or left, if any, with its tab and its status then. */
export interface SavedOpenEvent {
  /** Its event link (see GLOSSARY.md), or null when no event panel was open. */
  id: string | null
  /** Whether anything was saved: a refresh, rather than a fresh visit. */
  reload: boolean
  tab?: string
  /** Its status as its panel opened; missing from what an older ScoreMap saved. */
  status?: GameStatus
}

/** Where the open event panel is kept for a refresh: the browser tab's session storage, or memory. */
export interface OpenEventStorage {
  /** What was saved, read once as the page opens. */
  load(): SavedOpenEvent
  /**
   * Keeps which event panel is open, or none, with the event's status as it opened. The same event
   * again keeps what was saved with it, its tab too.
   */
  remember(id: string | null, status?: GameStatus): void
  /** Keeps the open event panel's tab. */
  rememberTab(id: string, tab: string): void
}

/** Finds an event by its event link outside what the page already has: null when there's no such event. */
export type FindEvent = (id: string, signal: AbortSignal) => Promise<LinkedEvent | null>

function savedInSession(): StoredOpenEvent | undefined {
  try {
    const saved = sessionStorage.getItem(openEventKey)
    return saved ? (JSON.parse(saved) as StoredOpenEvent) : undefined
  } catch {
    return undefined
  }
}

function saveInSession(event: StoredOpenEvent | null) {
  try {
    if (event) sessionStorage.setItem(openEventKey, JSON.stringify(event))
    else sessionStorage.removeItem(openEventKey)
  } catch {
    // A refresh will just open no event panel.
  }
}

/** The browser's own: the open event panel kept in the tab's session storage. */
export const sessionOpenEvents: OpenEventStorage = {
  load(): SavedOpenEvent {
    const saved = savedInSession()
    return { id: saved?.id ?? null, reload: saved !== undefined, tab: saved?.tab, status: saved?.status }
  },
  remember(id, status) {
    if (id === null || status === undefined) return saveInSession(null)
    if (savedInSession()?.id !== id) saveInSession({ id, status })
  },
  rememberTab(id, tab) {
    const saved = savedInSession()
    if (saved?.id === id) saveInSession({ ...saved, tab })
  },
}

/** Storage kept in memory, for a page that saves nothing or tests. */
export function memoryOpenEvents(saved: { id: string; tab?: string; status?: GameStatus } | null = null): OpenEventStorage {
  let kept = saved
  const reload = saved !== null
  return {
    load: () => ({ id: kept?.id ?? null, reload, tab: kept?.tab, status: kept?.status }),
    remember(id, status) {
      if (id === null || status === undefined) kept = null
      else if (kept?.id !== id) kept = { id, status }
    },
    rememberTab(id, tab) {
      if (kept?.id === id) kept = { ...kept, tab }
    },
  }
}

/**
 * The events whose celebration has run its course in the event panel, by id: the panel closed itself after
 * it, and the event left the globe with it, in this browser, before the server drops it (a few minutes
 * after it ends, ADR-0021). They stay off the globe until the server drops them too.
 */
export type Celebrated = ReadonlySet<string>

export const noneCelebrated: Celebrated = new Set()

/** The events without those celebrated: what the globe, the events list and the event panel go on. */
export function withoutCelebrated(games: readonly Game[], celebrated: Celebrated): readonly Game[] {
  return celebrated.size ? games.filter((game) => !celebrated.has(game.id)) : games
}

function withCelebrated(celebrated: Celebrated, gameId: string, games: readonly Game[]): Celebrated {
  const onBoard = new Set(games.map((game) => game.id))
  return new Set([...celebrated].filter((id) => onBoard.has(id))).add(gameId)
}

interface SeenGame {
  id: string
  status: GameStatus
}

function finishedWhileShown(before: SeenGame | null, game: SeenGame | null): boolean {
  return !!before && !!game && before.id === game.id && before.status !== 'Final' && game.status === 'Final'
}

/** The event being brought back, once found, until the viewer leaves its panel. */
interface Linked {
  game: Game
  /** The Past events day it was found on, or null for the running game board. */
  day: string | null
  tab?: string
  /** Found only by its event link: it opens before, or without, a place on the board. */
  fallback: boolean
}

export type OpenEventPast = Pick<PastEventsState, 'showing' | 'day' | 'timeZone' | 'games' | 'failed'>

/** What the globe can show: the running game board as served and Past events. */
export interface OpenEventSources {
  board: readonly Game[] | null
  past: OpenEventPast
}

/** What the open event holds on the globe: events leaving after celebration, and an event forced onto the globe. */
export interface OpenEventHold {
  celebrated: Celebrated
  forced: Game | null
}

/** Snapshot of the open event lifecycle's observable state. */
export interface OpenEventState {
  selectedGameId: string | null
  celebrated: Celebrated
  /** Projects the event forced onto the globe (if any) synchronously against the current board and Past events. */
  forcedFor: (sources: OpenEventSources) => Game | null
  /** The tab to open the restored event's panel on, if any. */
  initialTab: (gameId: string) => string | undefined
  /** Whether `gameId` is shown from its event link alone, with no place on the board. */
  outsideBoard: (gameId: string) => boolean
}

/** One synchronization frame from the page into the open-event lifecycle. */
export interface OpenEventSync extends OpenEventSources {
  shown: readonly Game[]
  revealed: boolean
  inTour: boolean
  celebrates: boolean
}

export interface OpenEventLifecycleOptions {
  storage: OpenEventStorage
  findEvent: FindEvent
  onPickDay: (day: string) => void
  onCenter: (gameId: string) => void
  onCelebrateStart?: (game: Game) => void
  onCelebratedLeave?: (gameId: string) => void
}

export interface OpenEventLifecycle {
  readonly state: OpenEventState
  /** The hold (`celebrated` and `forced`) projected synchronously against the current board and Past events. */
  holdFor(sources: OpenEventSources): OpenEventHold
  /** Reconciles the open event with the latest board, Past events, shown events, reveal, tour and celebration flags. */
  sync(update: OpenEventSync): void
  /** Opens an event's panel as the viewer picks it: what was open before a reload no longer comes back. */
  open(gameId: string): void
  /** Closes the open event panel. */
  close(): void
  /** Remembers the active tab of the open event panel, unless in the welcome tour. */
  rememberTab(game: Game, tab: string): void
  /** Stops bringing back what was open before a reload and forgets it (the welcome tour starting again). */
  forget(): void
  /** Cancels reload restoration, closes the panel, and runs `change` (picking a Past events day or going back to live). */
  changeFeed(change: () => void): void
  /** Aborts any in-flight event-link lookup and cancels any pending celebration timer. */
  stop(): void
}

/**
 * Starts the open-event lifecycle (see GLOSSARY.md "Event panel", "Event link", "Celebration"):
 * selection, bringing back what was open before a refresh on its tab (including Past events and
 * server event-link lookups with cancellation), remembering what's open for the next refresh, and
 * closing the panel after an event finishes and celebrates while open.
 */
export function startOpenEvent(
  options: OpenEventLifecycleOptions,
  onChange: (state: OpenEventState) => void,
): OpenEventLifecycle {
  const { storage, findEvent, onPickDay, onCenter, onCelebrateStart, onCelebratedLeave } = options
  const saved = storage.load()

  let selectedGameId: string | null = null
  let celebrated: Celebrated = noneCelebrated
  let pending: string | null = saved.id
  let lookup: { game: LinkedEvent | null; failed: boolean } | null = null
  let linked: Linked | null = null
  let centering = false

  let inFlight: { id: string; controller: AbortController } | null = null
  let seen: SeenGame | null = null
  let celebrationTimer: ReturnType<typeof setTimeout> | null = null
  let celebratingId: string | null = null
  let latestBoard: readonly Game[] | null = null
  let latestPast: OpenEventPast | null = null
  let latestInTour = false
  let lastRemembered: { id: string | null; status: GameStatus | undefined } | null = null
  let lastPickedDay: string | null = null
  let lastCenteredId: string | null = null
  let stopped = false

  function linkedNow(sources: OpenEventSources) {
    if (linked === null) return { shown: false, current: undefined as Game | undefined }
    const shown = linked.day === null ? !sources.past.showing : linked.day === sources.past.day
    const boardGames = sources.board && withoutCelebrated(sources.board, celebrated)
    const source = sources.past.showing ? sources.past.games : boardGames
    const current = shown ? source?.find((game) => eventLinkId(game) === eventLinkId(linked!.game)) : undefined
    return { shown, current }
  }

  function openingNow(sources: OpenEventSources) {
    const reloadingPast = saved.reload && sources.past.showing
    const source = reloadingPast ? sources.past.games : sources.board
    const game = source?.find((item) => eventLinkId(item) === pending)
    const ready = source !== null || (reloadingPast && sources.past.failed)
    return { reloadingPast, game, ready, needsLookup: pending !== null && ready && !game }
  }

  function canOpen(game: LinkedEvent | null | undefined, onBoard: boolean, past: OpenEventPast, reloadingPast: boolean): game is Game {
    if (!game || game.status === 'Disrupted') return false
    // An older save has no status: a Final event on the board may open, but not one only the lookup found.
    const turnedFinal = saved.reload && !past.showing && game.status === 'Final'
      && saved.status !== 'Final' && (!onBoard || saved.status !== undefined)
    const outsidePastDay = reloadingPast && !onBoard
      && (game.status !== 'Final' || dayIn(Date.parse(game.startTime), past.timeZone) !== past.day)
    return !turnedFinal && !outsidePastDay
  }

  function holdFor(sources: OpenEventSources): OpenEventHold {
    const { shown, current } = linkedNow(sources)
    const forced = current ?? (shown && linked?.fallback ? linked.game : null)
    return { celebrated, forced }
  }

  function computeState(): OpenEventState {
    const snapLinked = linked
    const snapCelebrated = celebrated
    const snapCurrent = latestBoard !== null || latestPast !== null
      ? linkedNow({ board: latestBoard, past: latestPast ?? { showing: false, day: null, timeZone: 'UTC', games: null, failed: false } }).current
      : undefined
    return {
      selectedGameId,
      celebrated: snapCelebrated,
      forcedFor(sources) {
        if (snapLinked === null) return null
        const shown = snapLinked.day === null ? !sources.past.showing : snapLinked.day === sources.past.day
        const boardGames = sources.board && withoutCelebrated(sources.board, snapCelebrated)
        const source = sources.past.showing ? sources.past.games : boardGames
        const current = shown ? source?.find((game) => eventLinkId(game) === eventLinkId(snapLinked.game)) : undefined
        return current ?? (shown && snapLinked.fallback ? snapLinked.game : null)
      },
      initialTab: (gameId) => (snapLinked?.game.id === gameId ? snapLinked.tab : undefined),
      outsideBoard: (gameId) => snapLinked?.game.id === gameId && snapLinked.fallback && !snapCurrent,
    }
  }

  let state = computeState()

  function emit() {
    if (stopped) return
    state = computeState()
    onChange(state)
  }

  function abortLookup() {
    if (inFlight) {
      inFlight.controller.abort()
      inFlight = null
    }
  }

  function cancelCelebration() {
    if (celebrationTimer !== null) {
      clearTimeout(celebrationTimer)
      celebrationTimer = null
    }
    celebratingId = null
  }

  function startLookup(id: string) {
    if (inFlight?.id === id) return
    abortLookup()
    const controller = new AbortController()
    inFlight = { id, controller }
    void findEvent(id, controller.signal).then(
      (found) => {
        if (stopped || controller.signal.aborted) return
        inFlight = null
        if (pending !== id || lookup !== null) return
        lookup = { game: found, failed: false }
        if (latestPast) settleFromLatest()
        emit()
      },
      () => {
        if (stopped || controller.signal.aborted) return
        inFlight = null
        if (pending !== id || lookup !== null) return
        lookup = { game: null, failed: true }
        if (latestPast) settleFromLatest()
        emit()
      },
    )
  }

  let latestUpdate: OpenEventSync | null = null

  function settleFromLatest() {
    if (latestUpdate) reconcile(latestUpdate, false)
  }

  function reconcile(update: OpenEventSync, emitOnChange: boolean) {
    latestUpdate = update
    latestBoard = update.board
    latestPast = update.past
    latestInTour = update.inTour

    let changed = false

    // Forget a hidden/removed selection so it cannot reopen if the event returns.
    const selectedGame = update.inTour ? null : (update.shown.find((item) => item.id === selectedGameId) ?? null)
    if (selectedGameId !== null && !selectedGame) {
      selectedGameId = null
      changed = true
    }

    // A fallback the running game board now has is current from here on, even once it leaves.
    const { current } = linkedNow(update)
    if (current && linked?.fallback && linked.day === null) {
      linked = { ...linked, fallback: false }
      changed = true
    }

    // Resolve pending reload restoration once revealed, out of the welcome tour, and source/lookup are ready.
    const opening = openingNow(update)
    let justResolved = false
    if (pending !== null && update.revealed && !update.inTour && opening.ready && (!opening.needsLookup || lookup !== null)) {
      const candidate = opening.game ?? lookup?.game
      const onBoard = opening.game !== undefined
      if (canOpen(candidate, onBoard, update.past, opening.reloadingPast)) {
        pending = null
        centering = true
        linked = { game: candidate, day: update.past.showing ? update.past.day : null, tab: saved.tab, fallback: !onBoard }
        justResolved = true
      } else {
        pending = null
      }
      changed = true
    }

    // Once centered, the linked event lasts while its panel is open.
    if (linked && !centering && !update.inTour && (selectedGame?.id ?? null) !== linked.game.id) {
      linked = null
      changed = true
    }

    // Start or cancel server event-link lookup as needed.
    const lookingUp = opening.needsLookup && lookup === null ? pending : null
    if (lookingUp !== null) startLookup(lookingUp)
    else abortLookup()

    // Drive side effects: pick Past events day, center once on globe, or remember open event.
    const { forced } = holdFor(update)
    const dayToPick = centering && linked?.day && linked.day !== update.past.day ? linked.day : null
    const gameToCenter = dayToPick === null && centering && forced ? forced.id : null
    const remembering = pending === null && !update.inTour

    if (dayToPick !== null) {
      if (!justResolved && lastPickedDay !== dayToPick) {
        lastPickedDay = dayToPick
        onPickDay(dayToPick)
      }
    } else {
      lastPickedDay = null
      if (gameToCenter !== null) {
        // Wait until the commit after resolving (and until the globe has the forced event) before centering.
        if (!justResolved && update.shown.some((item) => item.id === gameToCenter) && lastCenteredId !== gameToCenter) {
          lastCenteredId = gameToCenter
          onCenter(gameToCenter)
        }
      } else {
        lastCenteredId = null
        if (remembering) {
          const openId = selectedGame ? eventLinkId(selectedGame) : null
          const openStatus = selectedGame?.status
          if (!lastRemembered || lastRemembered.id !== openId || lastRemembered.status !== openStatus) {
            lastRemembered = { id: openId, status: openStatus }
            storage.remember(openId, openStatus)
          }
        }
      }
    }

    // Panel celebration: when an open event finishes while shown on a celebrating Feed, play fireworks then close.
    const watched = update.celebrates ? selectedGame : null
    const before = seen
    seen = watched ? { id: watched.id, status: watched.status } : null
    if (celebratingId !== null && watched?.id !== celebratingId) {
      cancelCelebration()
    }
    if (watched && finishedWhileShown(before, seen)) {
      cancelCelebration()
      const finishedId = watched.id
      celebratingId = finishedId
      onCelebrateStart?.(watched)
      celebrationTimer = setTimeout(() => {
        celebrationTimer = null
        celebratingId = null
        if (stopped) return
        onCelebratedLeave?.(finishedId)
        celebrated = withCelebrated(celebrated, finishedId, latestBoard ?? [])
        emit()
      }, celebrationLength)
    }

    if (changed && emitOnChange) emit()
  }

  return {
    get state() {
      return state
    },
    holdFor,
    sync(update) {
      if (stopped) return
      reconcile(update, true)
    },
    open(gameId) {
      if (stopped) return
      selectedGameId = gameId
      if (!latestInTour) {
        const keepLinked = linked && linked.game.id === gameId ? linked : null
        pending = null
        centering = false
        linked = keepLinked
        abortLookup()
      }
      emit()
    },
    close() {
      if (stopped) return
      selectedGameId = null
      cancelCelebration()
      emit()
    },
    rememberTab(game, tab) {
      if (stopped || latestInTour) return
      storage.rememberTab(eventLinkId(game), tab)
    },
    forget() {
      if (stopped) return
      pending = null
      centering = false
      linked = null
      abortLookup()
      lastRemembered = { id: null, status: undefined }
      storage.remember(null)
      emit()
    },
    changeFeed(change) {
      if (stopped) return
      pending = null
      centering = false
      linked = null
      selectedGameId = null
      abortLookup()
      cancelCelebration()
      emit()
      change()
    },
    stop() {
      stopped = true
      abortLookup()
      cancelCelebration()
    },
  }
}
