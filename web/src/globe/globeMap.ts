import {
  LngLat,
  LngLatBounds,
  Map as MapLibreMap,
  MercatorCoordinate,
  setWorkerUrl,
  type MapGeoJSONFeature,
  type MapMouseEvent,
  type Point,
  type PointLike,
  type StyleSpecification,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Game } from '../games/game'
import { placedGames, type PlacedGame } from '../games/placedGames'
import { changeSince, lastNumber, noneJustHappened, type JustHappened } from '../games/justHappened'
import { gameColor } from '../settings/gameColor'
import type { CardCount, CardPositionPriority, MapType, ScoreCardDetail } from '../settings/viewerSettings'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { addBlankImage } from './blankImage'
import type { Camera } from './camera'
import { CameraMoves, type SelectionIntent } from './cameraMoves'
import { cityLabelSettings, loadCityList, type CityLabelSettings } from './cityLabels'
import { gameLayers } from './gameLayers'
import { addGlobeGlow, type GlobeGlow } from './globeGlow'
import { GlobeKeyboard } from './globeKeyboard'
import { globeStyle, satelliteLayer, showStateLines } from './globeStyle'
import { fadeNearHorizon, globeProjection } from './horizon'
import { traceLayouts } from './layoutTrace'
import { mapTypeFade } from './mapTypeFade'
import { globeSettling, type GlobeSettling } from './globeSettling'
import { clearCenter, type ScreenBox } from './panelClearance'
import { Orbit } from './orbit'
import { pinAnimation, type PinAnimation } from './pinAnimation'
import type { PinnedEvents } from '../games/pinnedEvents'
import { cardPinMenu } from './cardPinMenu'
import { drawHotIndicatorsOnDemand } from './hotIndicator'
import {
  cardClusterLayer,
  cardlessSelectedPinLayer,
  cardlessSmallPinLayer,
  cardFootprint,
  cardLayoutSource,
  cardLayoutSourceSpec,
  overTrails,
} from './cardLayoutLayers'
import { clusterFootprint, pinFootprint, selectedPin } from './pinLayers'
import { applyLayerChanges, layerChanges, type LayerChange } from './restyle'
import { addPlaceNames, cityNameSource, firstPlaceNameLayer, gameCityNameLayer, type PlaceNames } from './placeNames'
import { ScoreCardMarkers, type ShownScoreCard } from './scoreCardMarkers'
import { trailLayer, type TrailLayer } from './trailLayer'
import { splitZoom } from './clusterZoom'
import { mouseReach, nearestWithin, touchReach } from './markerReach'
import { fullBuildingHeightZoom, pitchAtZoom } from './streetZoom'
import { widenZoomRates, zoomOnDoubleGestures, zoomStep, type ZoomDirection } from './zoomGestures'
import { zoomSettings as appZoomSettings, type ZoomSettings } from './zoomLevels'

// MapLibre's default worker path doesn't survive Vite's bundling.
setWorkerUrl(workerUrl)

const venueFlightDuration = 700

/**
 * The map style the globe draws its pins over: a base style to load from a URL and make over in the
 * globe's theme as it loads (the app's, see globeStyle), or a finished style (the tests' plain one).
 */
export type GlobeMapStyle = StyleSpecification | { url: string }

export interface GlobeMapOptions {
  style: GlobeMapStyle
  /** Optional theme override for tests; defaults to the built-in static theme tokens. */
  theme?: Theme
  /** What decides which cities are labeled, to start with: the app's own unless given. It changes with setCityLabelSettings. */
  cityLabels?: CityLabelSettings
  /** Whether hot games show their indicator, to start with: on unless given. It changes with setHotIndicators. */
  hotIndicator?: boolean
  /** How much score cards show, to start with: Compact unless given. It changes with setScoreCardDetail. */
  scoreCardDetail?: ScoreCardDetail
  /**
   * The map type to start with (see globeStyle), when made over from a base style: the plain map
   * unless given. It changes with setMapType.
   */
  mapType?: MapType
  /** How many score cards show at once where it's busy, to start with (see mostCards): Default unless given. It changes with setCardCount. */
  cardCount?: CardCount
  cardPositionPriority?: CardPositionPriority
  scoreCardPins?: PinnedEvents
  /**
   * How far out and in the globe zooms to start with: the app's own for a laptop unless given. They
   * change with setZoomLimits.
   */
  zoomSettings?: ZoomSettings
  /** Where the globe opens. */
  startCamera: Camera
  /** Called with a game's id when the viewer selects its pin or score card. */
  onSelect: (gameId: string) => void
  /** Called when the camera settles somewhere new, so it can be saved for the next visit. */
  onCameraMove: (camera: Camera) => void
  onOrbitChange?: (active: boolean) => void
  /**
   * Called each time the stage moves on (see stage): to drawing, then to ready, or an initial style error. Until
   * ready, the globe takes no keyboard input (the loading screen's dim takes the pointer's and touch).
   */
  onStage: (stage: LoadingStage) => void
}

/**
 * How far the globe's initial load has got: waiting for the server's first snapshot of games, then
 * drawing them until it first settles (or would but for score cards that have given up settling), then
 * ready (see GLOSSARY.md) for as long as the globe exists. Initialization errors replace loading
 * with a retry action; a construction error is reported by Globe when no GlobeMap could be created.
 */
export type LoadingStage = 'waitingForGames' | 'drawing' | 'ready' | 'styleError' | 'constructionError'

/**
 * MapLibre globe with a pin at each game's venue. At every zoom, each game whose venue is on screen
 * on the side of the globe facing the viewer is a score card, as many as the card count allows (see
 * layOutCards); cards past it or with no room form card clusters, or show as small pins. Clicking a
 * card cluster or small pin gives its games priority in the current view.
 */
export class GlobeMap {
  private readonly map: MapLibreMap
  private readonly theme: Theme
  /** Whether hot games show their indicator (see hotIndicatorOf). */
  private hotIndicator: boolean
  /** The map type the globe's style is made in (see globeStyle). */
  private mapType: MapType
  /** The base style the globe's style was made over from, once it has loaded (none for a finished style). */
  private base: StyleSpecification | null = null
  private readonly cards: ScoreCardMarkers
  private readonly keyboard: GlobeKeyboard
  /** The moved cards' trails, drawn on the map (see trailLayer). */
  private readonly trails: TrailLayer
  private readonly names: PlaceNames
  /** What the city labels are chosen by (see setCityLabelSettings). */
  private cityLabels: CityLabelSettings
  private readonly glow: GlobeGlow
  private stopCardPinMenu?: () => void
  /** Stops fading place names and pins near the horizon (see fadeNearHorizon). */
  private readonly stopHorizonFade: () => void
  private readonly onSelect: (gameId: string) => void
  private readonly onCameraMove: (camera: Camera) => void
  /**
   * The games as the globe last showed them, which tells which of the next ones were shown both times:
   * only those whose venues are placed (see placedGames), so a game coming into place appears at its venue.
   */
  private shown = new Map<string, PlacedGame>()
  /** Which events may have a score card: only these in split view, any (null) in globe view (see setCardEvents). */
  private cardEvents: readonly string[] | null = null
  /** The number of the latest change from the server the globe has played (see show), so none plays twice. */
  private changesPlayed = 0
  private selectedGameId: string | null = null
  private readonly moves: CameraMoves
  private readonly orbit: Orbit
  /** The furthest in the globe zooms (see fittedZoomSettings), which changes with setZoomLimits. */
  private maxZoom: number
  private destroyed = false
  /** When the globe is still, and when it's Ready (see GlobeSettling): the score cards report to it too. */
  private readonly settling: GlobeSettling
  /** A change of map type under way, the new map fading in over the old (see setMapType). */
  private readonly mapTypeFade = mapTypeFade()
  private stopDoubleZooms?: () => void

  constructor(
    container: HTMLElement,
    { style, theme = defaultTheme, cityLabels = cityLabelSettings, hotIndicator = true, scoreCardDetail = 'compact', mapType = 'plain', cardCount = 'default', cardPositionPriority = 'venue', scoreCardPins, zoomSettings = appZoomSettings, startCamera, onSelect, onCameraMove, onOrbitChange, onStage }: GlobeMapOptions,
  ) {
    this.hotIndicator = hotIndicator
    this.mapType = mapType
    this.onSelect = onSelect
    this.onCameraMove = onCameraMove
    this.cityLabels = cityLabels
    this.maxZoom = zoomSettings.maxZoom
    const map = new MapLibreMap({
      container,
      center: [startCamera.longitude, startCamera.latitude],
      zoom: startCamera.zoom,
      minZoom: zoomSettings.minZoom,
      maxZoom: zoomSettings.maxZoom,
      attributionControl: false,
      // Place names are placed afresh every frame, not once each fade has played: between placements
      // they turn with the globe, so names gone over the horizon were still written at its edge.
      // They pop in and out (score cards fade).
      fadeDuration: 0,
      // North stays up, and zoom sets the tilt on the app's map.
      dragRotate: false,
      touchPitch: false,
      // The globe's own zoom gestures go a whole zoom step (see zoomOnDoubleGestures).
      doubleClickZoom: false,
      transformCameraUpdate: 'url' in style ? ({ zoom }) => ({ pitch: pitchAtZoom(zoom) }) : undefined,
    })
    this.map = map
    this.theme = theme
    // The map takes keys once the globe is ready (see GlobeSettling.wentIdle).
    this.settling = globeSettling({
      onStage,
      onReady: () => {
        map.keyboard.enable()
        showStateLines(map)
      },
      // The score cards are made below, before anything can change or the map draw a frame.
      syncCards: () => this.cards.sync(),
      askForFrame: () => map.triggerRepaint(),
      layoutLoaded: () => this.layoutLoaded(),
    })
    try {
      map.touchZoomRotate.disableRotation()
      map.keyboard.disableRotation()
      // The loading screen's dim takes pointer and touch input until the globe is ready, but not keys.
      map.keyboard.disable()
      traceLayouts(map, { stage: () => this.stage(), settled: () => this.settled() })
      // Made over in the map type as it is when the base style loads, which setMapType may have
      // changed by then.
      const transformStyle = (_previous: unknown, base: StyleSpecification) => {
        this.base = base
        return globeStyle(base, this.theme, this.mapType)
      }
      map.on('error', this.initialStyleError)
      if ('url' in style) map.setStyle(style.url, { transformStyle })
      else map.setStyle(style)
      this.glow = addGlobeGlow(map, this.theme)
      // The city list arrives after the globe's first frames on a cold load: its names then come
      // in, and the score cards, laid out around them, settle afresh.
      this.names = addPlaceNames(map, this.theme, cityLabels, loadCityList(), () => this.settling.changed('cityList'))
      // City names fade out as they near the horizon, which they'd crowd: all but the names of the
      // games' cities, which show with their games' cards.
      this.stopHorizonFade = fadeNearHorizon(map, [cityNameSource], (_source, id) => this.names.namesAGame(id))
      this.trails = trailLayer(this.theme)
      this.keyboard = new GlobeKeyboard({
        map,
        theme: this.theme,
        isReady: () => this.stage() === 'ready',
        onPan: (offset) => {
          this.stopOrbit()
          this.moves.cancel()
          this.map.panBy(offset, { duration: 300 })
        },
        onZoomIn: () => this.zoomIn(),
        onZoomOut: () => this.zoomOut(),
        onStopOrbit: this.stopOrbit,
        onReveal: (gameIds) => this.openMarker(gameIds),
      })
      this.cards = new ScoreCardMarkers(
        map,
        this.theme,
        this.colorOf,
        this.hotIndicatorOf,
        this.names,
        this.trails,
        (gameId) => {
          this.stopOrbit()
          this.onSelect(gameId)
        },
        this.settling,
        cardCount,
        cardPositionPriority,
        scoreCardPins,
        this.keyboard,
      )
      this.cards.setDetailed(scoreCardDetail === 'detailed')
      if (scoreCardPins) this.stopCardPinMenu = cardPinMenu(container, scoreCardPins, this.zoomToVenue)
      this.moves = new CameraMoves(map, {
        game: (gameId) => this.shown.get(gameId),
        cards: this.cards,
        onPick: (gameId) => this.onSelect(gameId),
        onSelection: (gameId) => {
          this.selectedGameId = gameId
          this.cards.setSelected(gameId)
          this.ringCardlessPin(gameId)
        },
      })
      this.orbit = new Orbit(
        map,
        () => Array.from(this.shown.values(), (game) => game.venue),
        (active) => onOrbitChange?.(active),
      )
      container.addEventListener('pointerdown', this.stopOrbit, true)
      container.addEventListener('wheel', this.stopOrbit, { capture: true, passive: true })
      container.addEventListener('dragstart', preventDrag, true)
      drawHotIndicatorsOnDemand(map)

      map.on('style.load', this.addGameLayers)
      // The settling syncs the cards on each frame and idle they're due, before it hears of it (see GlobeSettling).
      map.on('render', this.frameDrawn)
      map.on('idle', this.wentIdle)
      this.stopDoubleZooms = zoomOnDoubleGestures(map, this.zoomAround)
      widenZoomRates(map)
      map.on('click', this.clickMarker)
      map.on('mousemove', this.pointAtMarker)

      // Remember where the viewer leaves the globe.
      map.on('moveend', this.saveCamera)
      window.addEventListener('pagehide', this.saveCamera)
    } catch (error) {
      this.destroy()
      throw error
    }
  }

  /**
   * Shows these games, and animates the ones the server said changed (see pinAnimation), each change
   * once: a change already played doesn't play again when the games are shown again, say for the
   * viewer's settings. Only a game shown both times can animate. A game coming into view (a new game,
   * one newly placed, or one the viewer's settings showed again) appears without one. Given no changes
   * (games from a snapshot, after ScoreMap was asleep or cut off), nothing animates: what changed while
   * it was away didn't just happen.
   *
   * Given null (no games yet: the server's first snapshot hasn't arrived), it shows nothing and keeps
   * waiting for games (see stage). An empty list is a snapshot with no games in it.
   *
   * A game whose venue isn't placed (its lookup pending, or found nothing) is left off the globe
   * altogether: no pin, card, name or ring. Once placed, it comes into view at its venue.
   */
  show(games: readonly Game[] | null, justHappened: JustHappened = noneJustHappened): void {
    if (!games) return
    this.settling.gamesArrived()
    const placed = placedGames(games)
    const before = this.shown
    this.shown = new Map(placed.map((game) => [game.id, game]))
    // Names first: cards are laid out around them.
    this.names.showGames(placed)
    this.cards.setGames(placed, justHappened)
    const played = this.changesPlayed
    this.changesPlayed = Math.max(played, lastNumber(justHappened))
    for (const game of placed) {
      const kind = before.has(game.id) ? changeSince(justHappened, game.id, played) : null
      const animation = kind && pinAnimation(kind, game)
      if (animation) this.animate(game, animation)
      // A game finishing celebrates on its score card, where it has one on screen.
      if (kind === 'Finished') this.cards.celebrate(game.id)
    }
  }

  /** Highlights the selected game, leaving the camera where it is unless it was picked from the events list (see pickGame) or `intent` says to move it. */
  select(gameId: string | null, panel: ScreenBox | null = null, intent?: SelectionIntent): void {
    this.moves.select(gameId, panel, intent)
  }

  /** Picks a game from the events list, opening its panel before turning the globe to center it clear of the panel, at the zoom it has. */
  pickGame(gameId: string, panel: ScreenBox | null): void {
    this.stopOrbit()
    this.moves.pickGame(gameId, panel)
  }

  /**
   * Draws the globe as this map type from now on (see globeStyle), in place: the plain map's and
   * the satellite map's layers are shown or hidden. The change cross-fades (see mapTypeFade): the
   * new map's layers show alongside the old one's while its tiles load, then the satellite imagery
   * fades in or out over the plain map, and the old map's layers are hidden. Pins, score cards and
   * place names are left as they are.
   */
  setMapType(mapType: MapType): void {
    if (mapType === this.mapType) return
    const was = this.mapType
    this.mapType = mapType
    this.settling.changed('mapType')
    const changes = this.mapStyleChanges(was)
    const hiding = (change: LayerChange) => change.kind === 'layout' && change.property === 'visibility' && change.value === 'none'
    const map = this.map
    this.mapTypeFade.start(mapType, {
      showBoth: () => applyLayerChanges(map, changes.filter((change) => !hiding(change))),
      hideOld: () => {
        this.settling.changed('mapType')
        applyLayerChanges(map, changes.filter(hiding))
      },
      fadeImagery: (opacity, ms) => {
        map.setPaintProperty(satelliteLayer, 'raster-opacity-transition', { duration: ms, delay: 0 })
        map.setPaintProperty(satelliteLayer, 'raster-opacity', opacity)
      },
      onceLoaded: (then) => {
        map.once('idle', then)
        return () => map.off('idle', then)
      },
    })
  }

  /** What to set on the map style's layers to switch from `mapType` to the map type the globe has now. */
  private mapStyleChanges(mapType: MapType): LayerChange[] {
    if (!this.base) return []
    return layerChanges(globeStyle(this.base, this.theme, mapType).layers, globeStyle(this.base, this.theme, this.mapType).layers)
  }

  /** Shows as many score cards at once as this card count allows from now on (see mostCards). */
  setCardCount(count: CardCount): void {
    this.cards.setCardCount(count)
  }

  setCardPositionPriority(priority: CardPositionPriority): void {
    this.cards.setCardPositionPriority(priority)
  }

  /**
   * Which events may have a score card from now on: only these (in split view, the pinned events), or
   * any (null, in globe view), pinned events first (see ScoreCardScene.setCardEvents).
   */
  setCardEvents(gameIds: readonly string[] | null): void {
    this.cardEvents = gameIds
    this.cards.setCardEvents(gameIds)
  }

  /** A game's color, in the theme the globe has now (see gameColor). */
  private readonly colorOf = (game: Game): string => gameColor(game, this.theme)

  /**
   * Shows the hot indicator on hot games from now on, or no longer: on their score cards, small pins and the
   * clusters they're in. A game stays hot either way, still ranked first for a card (see cardRank).
   */
  setHotIndicators(on: boolean): void {
    if (on === this.hotIndicator) return
    this.hotIndicator = on
    this.cards.restyle()
  }

  /** Shows score cards Compact or Detailed from now on, each redrawn and measured afresh (see ScoreCardMarkers.setDetailed). */
  setScoreCardDetail(detail: ScoreCardDetail): void {
    this.cards.setDetailed(detail === 'detailed')
  }

  /** Whether a game shows the hot indicator now: a hot game, while they're on. */
  private readonly hotIndicatorOf = (game: Game): boolean => this.hotIndicator && game.hot

  /** Whether the games shown are Past events, all Final, so nothing on the globe dims by status (see ScoreCardMarkers.setPastEvents). */
  setPastEvents(on: boolean): void {
    this.cards.setPastEvents(on)
  }

  /** Labels cities by these settings from now on. */
  setCityLabelSettings(settings: CityLabelSettings): void {
    if (settings === this.cityLabels) return
    this.cityLabels = settings
    this.names.setSettings(settings)
    this.settling.changed('cityLabels')
  }

  /**
   * Zooms no further out or in than these from now on (as the window is resized, see
   * fittedZoomSettings, and as the map type changes).
   */
  setZoomLimits({ minZoom, maxZoom }: ZoomSettings): void {
    this.moves.cancel()
    this.map.setMinZoom(minZoom)
    this.maxZoom = maxZoom
    // Zoomed in past the new limit (on the satellite map, switching back to the plain map's): eases
    // out to it, then holds there. MapLibre would jump there at once.
    if (this.map.getZoom() > maxZoom) {
      // The ease first: it ends any move going, whose end isn't this ease's.
      this.map.easeTo({ zoom: maxZoom })
      this.map.once('moveend', () => this.map.setMaxZoom(this.maxZoom))
    } else this.map.setMaxZoom(maxZoom)
  }

  /**
   * Whether everything the globe was last given is on screen and still: the card layout source has
   * loaded the cards' last layout, the map has drawn them and gone idle (tiles loaded, the camera
   * still, every place name placed), the score cards have settled, and no change of map type is still fading in. Still right
   * now: false again after any change or move, so tests and scripts wait on it after one. For the
   * initial load, see stage.
   */
  settled(): boolean {
    return this.settling.settled() && !this.mapTypeFade.running()
  }

  /**
   * Whether the card layout source has loaded the layout last given it (not before the style loads),
   * laid out around the cities' names, the city list having arrived: so Ready and settled wait for
   * the cards' trails, card clusters and small pins to be drawable, and for the names cards keep clear of.
   */
  private layoutLoaded(): boolean {
    return this.names.hasCities() && !!this.map.getSource(cardLayoutSource) && this.map.isSourceLoaded(cardLayoutSource)
  }

  /**
   * How far the initial load has got: waiting for games until it's first given some (see show),
   * drawing until it first settles, or would but for score cards that have given up settling (see
   * GlobeSettling.wentIdle), then ready for good, through pans, changes of games, fresh snapshots and
   * reconnections. Everything that waits for the globe to load reads this; settled
   * says whether it's still right now. A failed initial style stays at styleError until destroyed.
   */
  stage(): LoadingStage {
    return this.settling.stage()
  }

  /** The score cards on the page now that a viewer can see, none while pins are small (see ScoreCardMarkers.shownCards). */
  shownScoreCards(): ShownScoreCard[] {
    return this.cards.shownCards()
  }

  /**
   * Whether the score cards have stopped moving: the last frame laid them out just as the frame
   * before did. Unlike settled, this holds while the camera moves, so tests can tell the frame a
   * pan stops on still had the cards settling.
   */
  cardsSteady(): boolean {
    return this.settling.cardsSteady()
  }

  /** Zooms in one zoom step (the rail's zoom in). */
  zoomIn(): void {
    this.stopOrbit()
    this.moves.cancel()
    this.map.zoomTo(this.map.getZoom() + zoomStep)
  }

  /** Zooms out one zoom step (the rail's zoom out). */
  zoomOut(): void {
    this.stopOrbit()
    this.moves.cancel()
    this.map.zoomTo(this.map.getZoom() - zoomStep)
  }

  /** Zooms a zoom step in or out, holding still the place at a point on the screen (a double-click, say). */
  private readonly zoomAround = (direction: ZoomDirection, point: Point): void => {
    this.stopOrbit()
    this.moves.cancel()
    const lngLat = this.map.unproject(point)
    // A point in the sky has no map location to hold still.
    const around = this.map.project(lngLat).dist(point) <= 1 ? lngLat : undefined
    this.map.easeTo({ zoom: this.map.getZoom() + direction * zoomStep, around, duration: 300 })
  }

  /**
   * Flies the camera there (the rail's Home). Only the camera moves: the selected game stays
   * selected.
   */
  flyTo(camera: Camera, { panel, duration }: { panel?: ScreenBox; duration?: number } = {}): void {
    this.stopOrbit()
    this.moves.cancel()
    const { longitude, latitude, zoom } = camera
    if (!panel) {
      this.map.flyTo({ center: [longitude, latitude], zoom, duration })
      return
    }
    const view = this.map.getCanvas().getBoundingClientRect()
    const { x, y } = clearCenter(view, panel)
    this.map.flyTo({
      center: [longitude, latitude],
      zoom,
      duration,
      offset: [x - (view.left + view.width / 2), y - (view.top + view.height / 2)],
      pitch: pitchAtZoom(zoom),
    })
  }

  readonly zoomToVenue = (gameId: string, panel?: ScreenBox): void => {
    const venue = this.shown.get(gameId)?.venue
    if (!venue) return
    const { latitude, longitude } = venue
    const zoom = panel ? this.map.getMaxZoom() : Math.max(this.map.getZoom(), fullBuildingHeightZoom)
    this.flyTo({ latitude, longitude, zoom }, { panel, duration: venueFlightDuration })
  }

  startOrbit(): void {
    this.moves.cancel()
    this.orbit.start()
  }

  readonly stopOrbit = (): void => this.orbit.stop()

  /** Removes the globe from the page, with everything it listens to. */
  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.stopCardPinMenu?.()
    this.stopDoubleZooms?.()
    this.moves?.destroy()
    this.orbit?.destroy()
    this.map.getContainer().removeEventListener('pointerdown', this.stopOrbit, true)
    this.map.getContainer().removeEventListener('wheel', this.stopOrbit, true)
    this.map.getContainer().removeEventListener('dragstart', preventDrag, true)
    this.mapTypeFade.destroy()
    this.map.off('error', this.initialStyleError)
    window.removeEventListener('pagehide', this.saveCamera)
    this.cards?.clear()
    this.keyboard?.destroy()
    this.glow?.remove()
    this.names?.remove()
    this.stopHorizonFade?.()
    this.map.remove()
  }

  // A style request/validation failure leaves no style. Tiles, glyphs and sprites fail after
  // the style exists, and must not replace a usable globe with the initialization error.
  private readonly initialStyleError = () => {
    if (this.destroyed || this.map.getStyle()) return
    this.settling.styleFailed()
  }

  /**
   * Adds the card layout to a map whose style has just loaded: its source, which the score cards give
   * each layout (see ScoreCardMarkers.drawLayout), the footprints' images, and the games' layers, the
   * selected game's small pin ringed.
   */
  private readonly addGameLayers = () => {
    const map = this.map
    map.setProjection(globeProjection)
    map.addSource(cardLayoutSource, cardLayoutSourceSpec)
    addBlankImage(map, cardFootprint.image, cardFootprint.width, cardFootprint.height)
    addBlankImage(map, clusterFootprint.image, clusterFootprint.size, clusterFootprint.size)
    const smallPin = pinFootprint(this.theme)
    addBlankImage(map, smallPin.image, smallPin.size, smallPin.size)
    const layers = gameLayers(this.theme, this.selectedGameId)
    const belowNames = firstPlaceNameLayer(map.getStyle())
    for (const layer of layers.belowNames) map.addLayer(layer, belowNames)
    // Beneath the venue clusters and card clusters, as their trails end at them.
    map.addLayer(this.trails, overTrails)
    for (const layer of layers.belowGameNames) map.addLayer(layer, gameCityNameLayer)
  }

  /** Rings this game's small pin, if it shows as one, or none (see cardlessPins). */
  private ringCardlessPin(gameId: string | null): void {
    if (this.map.getLayer(cardlessSelectedPinLayer)) this.map.setFilter(cardlessSelectedPinLayer, selectedPin(gameId))
  }

  /**
   * The map has drawn a frame: the cards follow the games' venues, which move on screen as the camera
   * moves. A frame drawn only for an animation, with nothing the cards are synced from changed, leaves
   * them as they are (see GlobeSettling).
   */
  private readonly frameDrawn = () => this.settling.frameDrawn()

  /**
   * The map has gone idle, with nothing loading, moving or left to place (see settled), just after
   * drawing a frame. The cards sync again first if that frame's sync asked for another, or anything
   * changed since: one more step towards settling. Only then is Ready checked (see GlobeSettling.wentIdle).
   */
  private readonly wentIdle = () => this.settling.wentIdle()

  /**
   * The small pin or card cluster nearest the point, if any is within reach of it (see markerReach), so
   * it needn't be hit exactly, a finger least of all.
   */
  private markerNear(point: PointLike & { x: number; y: number }, reach: number): MapGeoJSONFeature | undefined {
    const layers = [cardClusterLayer, cardlessSmallPinLayer].filter((layer) => this.map.getLayer(layer))
    if (layers.length === 0) return undefined
    const box: [PointLike, PointLike] = [[point.x - reach, point.y - reach], [point.x + reach, point.y + reach]]
    const markers = this.map.queryRenderedFeatures(box, { layers }).flatMap((feature) => {
      if (feature.geometry.type !== 'Point') return []
      const { x, y } = this.map.project(feature.geometry.coordinates as [number, number])
      return [{ x, y, feature }]
    })
    return nearestWithin(point, markers, reach)?.feature
  }

  /** A click or tap on the globe itself (not a score card over it) near a small pin or card cluster. */
  private readonly clickMarker = ({ originalEvent, point }: MapMouseEvent) => {
    if (originalEvent.target !== this.map.getCanvas()) return
    const touch = originalEvent instanceof PointerEvent && originalEvent.pointerType === 'touch'
    const marker = this.markerNear(point, touch ? touchReach : mouseReach)
    if (marker?.layer.id === cardlessSmallPinLayer) this.clickSmallPin(marker)
    else if (marker?.layer.id === cardClusterLayer) this.clickCardCluster(marker)
  }

  private clickSmallPin(pin: MapGeoJSONFeature): void {
    const gameId: unknown = pin.properties.gameId
    if (typeof gameId !== 'string') return
    this.openMarker([gameId])
  }

  private clickCardCluster(cluster: MapGeoJSONFeature): void {
    const firstGameId: unknown = cluster.properties.firstGameId
    const showing = typeof firstGameId === 'string' ? this.cards.shows(firstGameId) : undefined
    if (showing?.as !== 'inCardCluster') return
    this.openMarker(showing.cardCluster)
  }

  /** The pointer cursor wherever a click would pick a small pin or card cluster. */
  private readonly pointAtMarker = ({ originalEvent, point }: MapMouseEvent) => {
    const near = originalEvent.target === this.map.getCanvas() && this.markerNear(point, mouseReach) !== undefined
    this.map.getCanvas().style.cursor = near ? 'pointer' : ''
  }

  /**
   * A small pin or card cluster clicked, or picked from the keyboard. In globe view it brings their
   * score cards in where they fit (see ScoreCardScene.reveal). In split view, where only pinned events
   * have cards, a small pin opens its event panel, and a card cluster zooms in on its venues until it
   * splits in two, all of them still in view (see zoomIntoCluster).
   */
  private openMarker(gameIds: readonly string[]): void {
    this.stopOrbit()
    if (this.cardEvents === null) this.cards.reveal(gameIds)
    else if (gameIds.length === 1) this.onSelect(gameIds[0])
    else this.zoomIntoCluster(gameIds)
  }

  /**
   * Zooms in on a card cluster's venues until it splits (see splitZoom), with them all in view: fitted,
   * centered, inside a margin of the globe's size, at the tilt the camera takes at that zoom (see
   * pitchAtZoom), as MapLibre fits them. A cluster all at one venue zooms in on it all the way.
   */
  private zoomIntoCluster(gameIds: readonly string[]): void {
    const venues = gameIds.flatMap((gameId) => {
      const venue = this.shown.get(gameId)?.venue
      return venue ? [new LngLat(venue.longitude, venue.latitude)] : []
    })
    if (venues.length === 0) return
    const onMap = venues.map((venue) => {
      const { x, y } = MercatorCoordinate.fromLngLat(venue)
      return { x: x * 512, y: y * 512 }
    })
    const zoom = splitZoom(onMap, this.map.getZoom(), this.map.getMaxZoom())
    if (zoom === null) {
      this.flyTo({ longitude: venues[0].lng, latitude: venues[0].lat, zoom: this.map.getMaxZoom() }, { duration: venueFlightDuration })
      return
    }
    const bounds = venues.reduce((all, venue) => all.extend(venue), new LngLatBounds(venues[0], venues[0]))
    const { clientWidth: width, clientHeight: height } = this.map.getContainer()
    const padding = { top: 0.15 * height, bottom: 0.15 * height, left: 0.15 * width, right: 0.15 * width }
    const fit = (atZoom: number) =>
      this.map.cameraForBounds(bounds, { padding, pitch: pitchAtZoom(atZoom), bearing: this.map.getBearing(), maxZoom: atZoom })
    // Tilting less, a little further out, can fit more: fit again at the tilt of where the first fit lands.
    let camera = fit(zoom)
    if (camera?.zoom !== undefined && camera.zoom < zoom) camera = fit(camera.zoom) ?? camera
    if (camera?.zoom === undefined || !camera.center) return
    this.stopOrbit()
    this.moves.cancel()
    this.map.flyTo({ center: camera.center, zoom: camera.zoom, pitch: pitchAtZoom(camera.zoom), bearing: this.map.getBearing(), duration: venueFlightDuration })
  }

  /**
   * Plays an animation where a game shows on the globe: its score card, the card cluster it's in, or
   * its small pin. Games not on screen don't animate.
   */
  private animate(game: PlacedGame, animation: PinAnimation): void {
    this.cards.animate(game.id, animation)
  }

  private readonly saveCamera = () => {
    const { lng, lat } = this.map.getCenter().wrap()
    this.onCameraMove({ longitude: lng, latitude: lat, zoom: this.map.getZoom() })
  }
}

/** Stops the browser dragging a logo or a selection on the globe, which would take the press from a pan. */
function preventDrag(event: DragEvent): void {
  event.preventDefault()
}
