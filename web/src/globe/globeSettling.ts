import type { LoadingStage } from './globeMap'

/** About a second of frames: longer than any card layout takes to settle. */
export const maxSettlingFrames = 60

/** What a card sync asks for (see GlobeSettling.cardsSynced). */
export type AfterCardSync = 'askForFrame' | 'nothing' | 'giveUp'

/** The stages the globe's settling tells (see LoadingStage): construction errors are Globe's. */
export type SettlingStage = Exclude<LoadingStage, 'constructionError'>

/**
 * A change from outside the score cards, which the globe's settling schedules the cards' syncs and the
 * map's frames for (see GlobeSettling.changed, and changeScheduling for what each kind triggers).
 */
export type ChangeFromOutside =
  /** The games shown (see GlobeMap.show). */
  | 'games'
  /** The selected event. */
  | 'selection'
  /** The card count. */
  | 'cardCount'
  /** Which events may have a score card (see ScoreCardDisplaySettings.cardEvents). */
  | 'cardEvents'
  /** The viewer's pinned events. */
  | 'pinnedEvents'
  /** Events the viewer asked to reveal, from a card cluster or small pin (see ScoreCardScene.reveal). */
  | 'reveal'
  /** The cards restyled: the hot indicator, score card detail or Past events. */
  | 'restyle'
  /** Card placement priority, in Settings' Display section: it applies the next time the cards are laid out. */
  | 'cardPositionPriority'
  /** The camera has moved: a pan, a zoom or a resize. */
  | 'cameraMoved'
  /** The camera has stopped. */
  | 'cameraStopped'
  /** The map's size on screen. */
  | 'resized'
  /** The city list has arrived, its names for the cards to be laid out around. */
  | 'cityList'
  /** What the city labels are chosen by. */
  | 'cityLabels'

/** What a change from outside the score cards triggers (see changeScheduling). */
export interface ChangeScheduling {
  /** Whether the cards stop holding their layout and get the full count of frames to settle again (see GlobeSettling.holdsLayout). */
  settleAfresh: boolean
  /** Whether the globe is no longer settled, until the map has drawn a frame and gone idle. */
  unsettle: boolean
  /** When the cards sync for it: now and again on the map's next frame, or on the map's next frame only. */
  sync: 'nowAndNextFrame' | 'nextFrame'
  /** Whether the map is asked for a frame, though nothing else on it changed. */
  askForFrame: boolean
}

/**
 * What each change from outside the score cards triggers: the one place that says so.
 *
 * A change the cards are laid out from settles afresh. One the viewer makes (and the games shown)
 * syncs the cards now, so the page shows it at once, and again on the map's next frame, as each
 * frame's layout starts from the last. A change to the map alone (the city list, city labels) waits for the map's next frame, which it asks for. The camera moving comes with frames of its
 * own; stopping asks for one more, laid out as for a still camera. Card placement priority applies the
 * next time the cards are laid out, so it asks for no frame.
 */
export const changeScheduling: Readonly<Record<ChangeFromOutside, ChangeScheduling>> = {
  games: { settleAfresh: true, unsettle: true, sync: 'nowAndNextFrame', askForFrame: true },
  selection: { settleAfresh: true, unsettle: true, sync: 'nowAndNextFrame', askForFrame: true },
  cardCount: { settleAfresh: true, unsettle: true, sync: 'nowAndNextFrame', askForFrame: true },
  cardEvents: { settleAfresh: true, unsettle: true, sync: 'nowAndNextFrame', askForFrame: true },
  restyle: { settleAfresh: true, unsettle: true, sync: 'nowAndNextFrame', askForFrame: true },
  pinnedEvents: { settleAfresh: true, unsettle: false, sync: 'nowAndNextFrame', askForFrame: false },
  reveal: { settleAfresh: true, unsettle: false, sync: 'nowAndNextFrame', askForFrame: false },
  cardPositionPriority: { settleAfresh: false, unsettle: false, sync: 'nextFrame', askForFrame: false },
  cameraMoved: { settleAfresh: true, unsettle: false, sync: 'nextFrame', askForFrame: false },
  cameraStopped: { settleAfresh: true, unsettle: false, sync: 'nextFrame', askForFrame: true },
  resized: { settleAfresh: false, unsettle: false, sync: 'nextFrame', askForFrame: false },
  cityList: { settleAfresh: true, unsettle: true, sync: 'nextFrame', askForFrame: true },
  cityLabels: { settleAfresh: false, unsettle: true, sync: 'nextFrame', askForFrame: true },
}

/** Combines the scheduling of several changes from outside the score cards, taking the union of what each needs. */
function combineScheduling(changes: readonly ChangeFromOutside[]): ChangeScheduling {
  let settleAfresh = false
  let unsettle = false
  let sync: ChangeScheduling['sync'] = 'nextFrame'
  let askForFrame = false
  for (const change of changes) {
    const scheduling = changeScheduling[change]
    if (scheduling.settleAfresh) settleAfresh = true
    if (scheduling.unsettle) unsettle = true
    if (scheduling.sync === 'nowAndNextFrame') sync = 'nowAndNextFrame'
    if (scheduling.askForFrame) askForFrame = true
  }
  return { settleAfresh, unsettle, sync, askForFrame }
}

/**
 * The globe's settling: when the score cards sync, when the map is asked for a frame, when the globe
 * is still right now (settled), and when it first becomes Ready (see GLOSSARY.md). A plain object,
 * told what happens on the map and what changes from outside the score cards (see changed), it never
 * touches MapLibre or the page itself: it syncs the cards and asks for frames through what it's given
 * (see globeSettling). GlobeMap, the score cards and their scene all report to the one object, each
 * only naming what happened.
 *
 * Whether the card layout source has loaded (see cardLayoutSource) is asked each time going idle or
 * being settled needs it, after that idle's card sync. A card sync doesn't wait on it: the cards give it
 * new data on most frames while they move, so it is loading on most of them.
 *
 * The cards sync on a frame only when they're due: something they're synced from has changed since the
 * last frame's sync, or that sync asked for another frame. A frame drawn only for an animation (a hot
 * indicator's, say) leaves them as they are. Each frame and idle syncs the cards if they're due before
 * the settling hears of it, so Ready is checked on going idle after that idle's card sync (see wentIdle).
 */
export interface GlobeSettling {
  /**
   * One or more changes from outside the score cards: settles, syncs and asks for frames as
   * changeScheduling says. Given several changes at once, combines what each needs so the cards sync
   * at most once now and the map is asked for at most one frame.
   */
  changed(...changes: readonly ChangeFromOutside[]): void
  /**
   * A score card sync's result: whether it changed any card (placed, redrawn, moved or removed).
   * Asks the map for another frame, and has the cards sync on it, while the cards are still moving:
   * each frame's layout starts from the last, and the map draws a frame only when something on it
   * changes. Up to maxSettlingFrames in a row: on the next changing sync they give up, and ask for
   * nothing more until they settle afresh (see holdsLayout). Gives back what it asked for.
   */
  cardsSynced(sync: { changed: boolean }): AfterCardSync
  /**
   * Whether a card sync should hold the card layout as the map last drew it, cards and trails alike
   * so the two match, and tell nothing of the sync (see cardsSynced): so once given up, until a
   * change from outside. A card not yet laid out has the cards settle afresh instead.
   */
  holdsLayout(cards: { everyCardLaidOut: boolean }): boolean
  /** The map has drawn a frame: syncs the cards if they're due, and the globe is not settled until the map goes idle again. */
  frameDrawn(): void
  /**
   * The map has gone idle: nothing loading, moving or left to place. Syncs the cards first if they're
   * due: one more step towards settling. Ready the first time this comes with games, the card layout
   * loaded, and the score cards steady or given up: a layout that never steadies mustn't keep the
   * loading screen up. Only on going idle can the globe become settled: every other change to the
   * cards comes with a frame drawn or the globe unsettled. Having given up, the cards ask for no frames
   * and give the map nothing new to draw, so it goes idle after them.
   */
  wentIdle(): void
  /** The server's first snapshot of games has arrived (or a later one). */
  gamesArrived(): void
  /**
   * Whether the globe is still right now: the map idle with the card layout loaded, and the score cards
   * steady. False again after any change or frame drawn. Not a synonym for Ready (see stage).
   */
  settled(): boolean
  /**
   * How far the initial load has got: waiting for games until they first arrive, drawing until first
   * Ready, then ready for good.
   */
  stage(): SettlingStage
  /**
   * Whether the score cards have stopped moving: their last sync changed nothing. Unlike settled, this holds while the camera moves.
   */
  cardsSteady(): boolean
}

export interface GlobeSettlingOptions {
  /** Told each change of stage, once. */
  onStage: (stage: SettlingStage) => void
  /** Told the once the globe becomes Ready, just before onStage is. */
  onReady: () => void
  /**
   * Syncs the score cards (see ScoreCardMarkers.sync), which tell the settling the sync's result (see
   * cardsSynced). False when they can't be synced yet, before the card layout source is on the map:
   * they're still due, so the first frame after it syncs them.
   */
  syncCards: () => boolean
  /** Asks the map to draw a frame, though nothing else on it changed. */
  askForFrame: () => void
  /**
   * Whether the card layout source has loaded the layout last given it, and whatever else the cards
   * are laid out around has arrived (see GlobeMap.layoutLoaded).
   */
  layoutLoaded: () => boolean
}

/** The globe's settling (see GlobeSettling). */
export function globeSettling({ onStage, onReady, syncCards, askForFrame, layoutLoaded }: GlobeSettlingOptions): GlobeSettling {
  /** Whether the last card sync changed any card, or there has been none yet (see cardsSteady). */
  let cardsChanged = true
  /** How many card syncs in a row have changed something, to stop asking for frames that never settle. */
  let changingSyncs = 0
  /** Whether the cards have given up settling (see holdsLayout). */
  let gaveUp = false
  /** Whether the map's next frame (or idle) syncs the cards: none has yet. */
  let syncDue = true
  /** Whether the map has gone idle since it last drew a frame or the globe was given anything to show. */
  let idle = false
  let hasGames = false
  /** Whether the globe has been Ready: once true, it stays true. */
  let wasReady = false
  let toldStage: SettlingStage = 'waitingForGames'

  const settleAfresh = () => {
    gaveUp = false
    changingSyncs = 0
  }
  /** Syncs the cards now, still due if they can't be synced yet. */
  const sync = () => {
    if (!syncCards()) syncDue = true
  }
  const syncIfDue = () => {
    if (!syncDue) return
    // Before the sync, which may ask for another frame and have the cards due again (see cardsSynced).
    syncDue = false
    sync()
  }
  const stage = (): SettlingStage => {
    if (wasReady) return 'ready'
    return hasGames ? 'drawing' : 'waitingForGames'
  }
  const tellStage = () => {
    const now = stage()
    if (now === toldStage) return
    toldStage = now
    onStage(now)
  }
  const still = () => idle && layoutLoaded()

  return {
    changed(...changes) {
      if (changes.length === 0) return
      const scheduling = combineScheduling(changes)
      if (scheduling.settleAfresh) settleAfresh()
      if (scheduling.unsettle) idle = false
      syncDue = true
      if (scheduling.sync === 'nowAndNextFrame') sync()
      if (scheduling.askForFrame) askForFrame()
    },
    cardsSynced({ changed }) {
      cardsChanged = changed
      changingSyncs = changed ? changingSyncs + 1 : 0
      if (!changed) return 'nothing'
      if (changingSyncs > maxSettlingFrames) {
        gaveUp = true
        return 'giveUp'
      }
      syncDue = true
      askForFrame()
      return 'askForFrame'
    },
    holdsLayout({ everyCardLaidOut }) {
      if (!gaveUp) return false
      if (everyCardLaidOut) return true
      settleAfresh()
      return false
    },
    frameDrawn() {
      syncIfDue()
      idle = false
    },
    wentIdle() {
      syncIfDue()
      idle = true
      if (wasReady || !hasGames) return
      if (!still() || !(!cardsChanged || gaveUp)) return
      wasReady = true
      onReady()
      tellStage()
    },
    gamesArrived() {
      hasGames = true
      tellStage()
    },
    settled: () => still() && !cardsChanged,
    stage,
    cardsSteady: () => !cardsChanged,
  }
}
