import { useEffect, useImperativeHandle, useRef, type Ref, type RefObject } from 'react'
import type { Game } from '../games/game'
import type { PinnedEvents } from '../games/pinnedEvents'
import { panelBox } from '../panel/panelBox'
import type { JustHappened } from '../games/justHappened'
import type { CardCount, CardPositionPriority, MapType, ScoreCardDetail } from '../settings/viewerSettings'
import type { Camera } from './camera'
import type { CityLabelSettings } from './cityLabels'
import { GlobeMap, type LoadingStage } from './globeMap'
import type { ShownScoreCard } from './scoreCardMarkers'
import type { ZoomSettings } from './zoomLevels'
import { baseStyleUrl } from './globeStyle'

interface GlobeProps {
  /** What decides which cities are labeled. A change relabels them in place (see GlobeMap.setCityLabelSettings). */
  cityLabels: CityLabelSettings
  /** How far out and in the globe zooms. A change applies at once (see GlobeMap.setZoomLimits). */
  zoomSettings: ZoomSettings
  /** What the globe is drawn as (see globeStyle). A change restyles it in place (see GlobeMap.setMapType). */
  mapType: MapType
  /** How many score cards show at once where it's busy (see mostCards). A change lays them out afresh (see GlobeMap.setCardCount). */
  cardCount: CardCount
  cardPositionPriority: CardPositionPriority
  scoreCardPins?: PinnedEvents
  /**
   * Which events may have a score card: only these (in split view, the pinned events; see screenModel),
   * or any (null, in globe view). A change lays the cards out afresh (see GlobeMap.setCardEvents).
   */
  cardEvents?: readonly string[] | null
  /** Whether hot games show their indicator. A change shows or clears them in place (see GlobeMap.setHotIndicators). */
  hotIndicator: boolean
  /** How much score cards show, Compact unless given. A change redraws them in place (see GlobeMap.setScoreCardDetail). */
  scoreCardDetail?: ScoreCardDetail
  /** Whether the games are Past events, so nothing dims by status. A change redraws in place (see GlobeMap.setPastEvents). */
  pastEvents?: boolean
  /** The games to show, or null until the server's first snapshot has arrived (see GlobeMap.stage). */
  games: readonly Game[] | null
  /**
   * What just happened in the games since the server's last snapshot: what it said changed, for the
   * globe to animate, each change once (see GlobeMap.show), and the side that last scored in each, lit
   * up on its score card for a moment.
   */
  justHappened: JustHappened
  /**
   * The game whose panel is open: its pin is highlighted. One picked from the events list is centered
   * clear of the panel (see GlobeMap.pickGame).
   */
  selectedGameId: string | null
  /** The event panel's element, there once the panel has opened. */
  panel: RefObject<HTMLElement | null>
  onSelectGame: (gameId: string) => void
  /** Where the globe opens. Only read when the globe is created. */
  startCamera: Camera
  /** Called when the camera settles somewhere new, so it can be saved for the next visit. */
  onCameraMove: (camera: Camera) => void
  onOrbitChange?: (active: boolean) => void
  /** Called each time the globe's initial load moves on a stage (see GlobeMap.stage). */
  onStage: (stage: LoadingStage) => void
  /**
   * Whether the globe can't be dragged, zoomed or have anything on it selected, by pointer or
   * keyboard, while the welcome tour shows.
   */
  inert?: boolean
  /** Takes how the rail steers the globe's camera, and how the welcome tour finds its score cards. */
  ref?: Ref<GlobeHandle>
}

/**
 * The app's hold on the globe (see GlobeMap): its camera, for the rail's zoom buttons and Home, and the score cards shown, for the welcome tour to point at.
 */
export interface GlobeHandle {
  zoomIn: () => void
  zoomOut: () => void
  flyTo: (camera: Camera) => void
  startOrbit: () => void
  stopOrbit: () => void
  /** Opens a game picked from the events list and turns the globe to center it clear of its panel (see GlobeMap.pickGame). */
  pickGame: (gameId: string) => void
  /** The score cards a viewer can see now, none before the globe is made (see GlobeMap.shownScoreCards). */
  shownScoreCards: () => ShownScoreCard[]
}

/** The globe with the games' pins on it (see GlobeMap), kept in step with the app's state. */
export function Globe({ cityLabels, zoomSettings, hotIndicator, scoreCardDetail = 'compact', mapType, cardCount, cardPositionPriority, scoreCardPins, cardEvents = null, pastEvents = false, games, justHappened, selectedGameId, panel, onSelectGame, startCamera, onCameraMove, onOrbitChange, onStage, inert = false, ref }: GlobeProps) {
  const container = useRef<HTMLDivElement>(null)
  const globe = useRef<GlobeMap | null>(null)
  const latest = useRef({ onSelectGame, onCameraMove, onOrbitChange, onStage, startCamera, cityLabels, zoomSettings, hotIndicator, scoreCardDetail, mapType, cardCount, cardPositionPriority, scoreCardPins })

  useEffect(() => {
    latest.current = { onSelectGame, onCameraMove, onOrbitChange, onStage, startCamera, cityLabels, zoomSettings, hotIndicator, scoreCardDetail, mapType, cardCount, cardPositionPriority, scoreCardPins }
  }, [onSelectGame, onCameraMove, onOrbitChange, onStage, startCamera, cityLabels, zoomSettings, hotIndicator, scoreCardDetail, mapType, cardCount, cardPositionPriority, scoreCardPins])

  useEffect(() => {
    if (!container.current) return
    let instance: GlobeMap
    try {
      instance = new GlobeMap(container.current, {
        style: { url: baseStyleUrl },
        cityLabels: latest.current.cityLabels,
        zoomSettings: latest.current.zoomSettings,
        mapType: latest.current.mapType,
        cardCount: latest.current.cardCount,
        cardPositionPriority: latest.current.cardPositionPriority,
        scoreCardPins: latest.current.scoreCardPins,
        hotIndicator: latest.current.hotIndicator,
        scoreCardDetail: latest.current.scoreCardDetail,
        startCamera: latest.current.startCamera,
        onSelect: (gameId) => latest.current.onSelectGame(gameId),
        onCameraMove: (camera) => latest.current.onCameraMove(camera),
        onOrbitChange: (active) => latest.current.onOrbitChange?.(active),
        onStage: (stage) => {
          if (stage === 'styleError') {
            globe.current?.destroy()
            globe.current = null
          }
          latest.current.onStage(stage)
        },
      })
    } catch {
      latest.current.onStage('constructionError')
      return
    }
    globe.current = instance
    return () => {
      instance.destroy()
      globe.current = null
    }
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => globe.current?.zoomIn(),
      zoomOut: () => globe.current?.zoomOut(),
      flyTo: (camera) => globe.current?.flyTo(camera),
      startOrbit: () => globe.current?.startOrbit(),
      stopOrbit: () => globe.current?.stopOrbit(),
      pickGame: (gameId) => globe.current?.pickGame(gameId, panel.current && panelBox(panel.current)),
      shownScoreCards: () => globe.current?.shownScoreCards() ?? [],
    }),
    [panel],
  )

  useEffect(() => globe.current?.setCityLabelSettings(cityLabels), [cityLabels])
  useEffect(() => globe.current?.setZoomLimits(zoomSettings), [zoomSettings])
  useEffect(() => globe.current?.setCardEvents(cardEvents), [cardEvents])
  useEffect(() => globe.current?.setMapType(mapType), [mapType])
  useEffect(() => globe.current?.setCardCount(cardCount), [cardCount])
  useEffect(() => globe.current?.setCardPositionPriority(cardPositionPriority), [cardPositionPriority])
  useEffect(() => globe.current?.setHotIndicators(hotIndicator), [hotIndicator])
  useEffect(() => globe.current?.setScoreCardDetail(scoreCardDetail), [scoreCardDetail])
  useEffect(() => globe.current?.setPastEvents(pastEvents), [pastEvents])
  // In this order, so a game picked from the events list is among the games shown when the globe centers
  // it clear of the panel. The panel opens in the same render, so it's on the page by now, though only
  // starting to slide in: it's measured where it comes to rest (see panelBox).
  useEffect(() => globe.current?.show(games, justHappened), [games, justHappened])
  useEffect(
    () => globe.current?.select(selectedGameId, panel.current && panelBox(panel.current)),
    [selectedGameId, panel],
  )

  return <div ref={container} className="globe" inert={inert} />
}
