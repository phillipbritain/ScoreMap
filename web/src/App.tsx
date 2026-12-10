import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { EventsList } from './eventsList/EventsList'
import { ViewToggle } from './eventsList/ViewToggle'
import { gameColor } from './settings/gameColor'
import { noListFilters, screenModel, type ListFilters } from './settings/screenModel'
import { useLeagues } from './settings/leagues'
import { settingsStore, unsavedSettingsStore, type SettingsStore } from './settings/settingsStore'
import { eventsOnGlobe, shownMessage } from './settings/eventsOnGlobe'
import { useGamesOnGlobe } from './settings/useGamesOnGlobe'
import { noneJustHappened, scorerOf } from './games/justHappened'
import type { Game } from './games/game'
import type { View } from './settings/viewerSettings'
import { serverEventLinks, sessionOpenEvents } from './games/eventLink'
import { useOpeningEvent, useOpeningEventRestoration } from './games/openingEventLifecycle'
import { noneCelebrated, withCelebrated, withoutCelebrated, type Celebrated } from './celebration/celebrated'
import { useGameSelection } from './games/useGameSelection'
import { pinnedEvents } from './games/pinnedEvents'
import type { Camera } from './globe/camera'
import { Globe, type GlobeHandle } from './globe/Globe'
import type { LoadingStage } from './globe/globeMap'
import { homeCamera, startCamera } from './globe/startCamera'
import { useFittedZoom } from './globe/useFittedZoom'
import { cityLabelSettings } from './globe/cityLabels'
import { zoomForMapType, zoomSettings, type ZoomSettings } from './globe/zoomLevels'
import { asleepSettings } from './live/asleep'
import { DemoLabel } from './demo/DemoLabel'
import { feedbackContext } from './feedback/feedbackForm'
import { CutOffNote } from './live/CutOffNote'
import { useLiveGames } from './live/useLiveGames'
import { useInstall } from './install/useInstall'
import { LoadingScreen } from './loading/LoadingScreen'
import { revealPhase } from './loading/revealPhase'
import { EventPanel, panelLeaveDuration } from './panel/EventPanel'
import { eventReference } from './panel/eventReference'
import { useRailClearance } from './panel/useRailClearance'
import { celebratedPanelLeaveDuration, usePanelCelebration } from './panel/usePanelCelebration'
import { useLeaving } from './motion/useLeaving'
import { usePastEvents } from './pastEvents/usePastEvents'
import { Rail } from './rail/Rail'
import { TopRail } from './rail/TopRail'
import { usePhoneRail } from './rail/usePhoneRail'
import { ScenarioClock } from './scenarios/ScenarioClock'
import { ScenarioPill } from './scenarios/ScenarioPill'
import { SpeedKeys } from './scenarios/SpeedKeys'
import { useScenarioControls } from './scenarios/useScenarioControls'
import { useBrowserTelemetry } from './telemetry/browserTelemetry'
import { Tooltips } from './tooltip/Tooltips'
import { theme } from './theme/tokens'
import { WelcomeTourScreen } from './welcomeTour/WelcomeTourScreen'
import { useWelcomeTour } from './welcomeTour/welcomeTourLifecycle'
import { WelcomeTourPrototype } from './welcomeTour/prototype/WelcomeTourPrototype'
import {
  readTourProtoParam,
  writeTourProtoParam,
  type TourProtoVariant,
} from './welcomeTour/prototype/tourPrototype'
import { useTourPrototypeGames } from './welcomeTour/prototype/useTourPrototypeGames'

// The width below which the page takes its phone layout, as base.css has it.
const phoneLayout = '(max-width: 640px)'


const savedStore = settingsStore(() => window.localStorage)
const demoStore = unsavedSettingsStore()
// Kept in a demo too: the hint is about this browser, not the viewer's settings.
// No games yet, kept as one array so it doesn't change from render to render.
const noGames: Game[] = []

/** What the browser says about where the viewer is (see ViewerPlace). */
function viewerPlace() {
  return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale: navigator.language }
}

/** Where the globe opens. Read once: the globe owns its camera after that. */
function openingCamera(store: SettingsStore, zoom: ZoomSettings) {
  return startCamera(store.loadCamera(), viewerPlace(), zoom)
}

interface AppProps {
  /**
   * Whether this is a demo (ADR-0019): the demo's made-up games, under a label saying so, with no
   * scenario controls, and nothing saved in the browser.
   */
  demo?: boolean
}

/** The ScoreMap app. */
export default function App({ demo = false }: AppProps) {
  // A demo opens on first-visit settings and saves none.
  const store = demo ? demoStore : savedStore
  // How far the globe's initial load has got, and whether the loading screen has gone since it was ready.
  const [stage, setStage] = useState<LoadingStage>('waitingForGames')
  const [globeAttempt, setGlobeAttempt] = useState(0)
  const [loadingScreenGone, setLoadingScreenGone] = useState(false)
  // The app's hold on the globe (its camera, and the score cards the welcome tour points at), and where the camera last settled, for the zoom buttons' limits.
  const globe = useRef<GlobeHandle>(null)
  const [orbiting, setOrbiting] = useState(false)
  const [viewerSettings, setViewerSettings] = useState(store.load)
  // Pinned events (see GLOSSARY.md), saved as they change, so they last across reloads.
  const [scoreCardPins] = useState(() => pinnedEvents(store.loadPinnedEvents(), (gameIds) => store.savePinnedEvents(gameIds)))
  const pinned = useSyncExternalStore(scoreCardPins.subscribe, scoreCardPins.games)
  // What the events list is narrowed to: its sport, remembered across reloads, and its search, for the visit.
  const [listFilters, setListFilters] = useState<ListFilters>(noListFilters)
  // The event panel open before a refresh, brought back with its tab (see openingEventLifecycle).
  const findEvent = useMemo(() => serverEventLinks(demo), [demo])
  const opening = useOpeningEvent(sessionOpenEvents, findEvent)
  useBrowserTelemetry()
  // How far the globe zooms out depends on the window's size, so it fits a phone as it fits a laptop.
  const fittedZoom = useFittedZoom(zoomSettings)
  // The satellite map zooms further in; switching back to the plain map zooms out to its limit (see GlobeMap.setZoomLimits).
  const zoom = useMemo(() => zoomForMapType(fittedZoom, viewerSettings.mapType), [fittedZoom, viewerSettings.mapType])
  const leagueList = useLeagues()
  const { leagues } = leagueList
  // The scenario pill, and where play can be controlled the media keys and clock (local runs only).
  const scenarios = useScenarioControls(demo)
  const { setListing: setScenarioListing } = scenarios

  // The games, connected to the server while awake (see GLOSSARY.md "Asleep"); scenario changes made in
  // any browser go to every pill and clock.
  const { games, justHappened: liveChanges, cutOffSince, waking, boardClock } = useLiveGames(
    asleepSettings.idleTimeoutMinutes * 60_000,
    demo,
    setScenarioListing,
  )
  // Past events (see usePastEvents): a picked day's Final events in place of the running game board's,
  // in the viewer's leagues and conferences, with no celebration or pulse.
  const past = usePastEvents(demo, games, boardClock, opening.restoreLinkedDay)
  useEffect(() => store.save(viewerSettings), [store, viewerSettings])
  // The rail as a phone's single Menu button: Globe view / List view stays on the globe then, not on the rail.
  const phoneRail = usePhoneRail()
  const changeView = (next: View) => setViewerSettings((settings) => ({ ...settings, view: next }))
  // Installing ScoreMap as an app: Install app in Settings' Extra, where the browser can be asked (ADR-0030).
  const install = useInstall()
  // Nothing but the loading screen until the globe is ready; then the globe, the controls and the
  // welcome tour come in together as it fades away (see revealPhase).
  const reveal = revealPhase(stage, loadingScreenGone)
  const revealed = reveal !== 'hidden'
  // Games whose celebration has closed their panel leave the globe with it, before the server drops them
  // (see celebration/celebrated.ts).
  const [celebrated, setCelebrated] = useState<Celebrated>(noneCelebrated)
  const boardGames = useMemo(() => games && withoutCelebrated(games, celebrated), [games, celebrated])
  // Upcoming games can fill a quiet globe at the running game board's time (ADR-0029).
  const onGlobe = useGamesOnGlobe(boardGames ?? noGames, viewerSettings, boardClock)
  const forcedGame = opening.forcedGame({ games, boardGames, past })
  // The events on the globe and the empty-globe message (see eventsOnGlobe), before the welcome tour,
  // which can show its own events in their place.
  const waitingForGames = stage === 'waitingForGames'
  const { showing: pastShowing, games: pastGames, failed: pastFailed, day: pastDay, today: pastToday } = past
  const globeEvents = useMemo(
    () => eventsOnGlobe({
      board: games,
      celebrated,
      onGlobe,
      past: { showing: pastShowing, games: pastGames, failed: pastFailed, day: pastDay, today: pastToday },
      waitingForGames,
      forced: forcedGame,
      settings: viewerSettings,
    }),
    [games, celebrated, onGlobe, pastShowing, pastGames, pastFailed, pastDay, pastToday, waitingForGames, forcedGame, viewerSettings],
  )
  const [tourProto, setTourProto] = useState<TourProtoVariant | null>(() => readTourProtoParam())
  const [protoView, setProtoView] = useState<View>('globe')
  const [protoSelectedGameId, setProtoSelectedGameId] = useState<string | null>(null)
  const [protoSpotlightRail, setProtoSpotlightRail] = useState(false)
  const [protoUnlocked, setProtoUnlocked] = useState(false)
  const protoActive = tourProto !== null
  const protoTour = useTourPrototypeGames(protoActive, protoSelectedGameId)
  const selectTourProto = useCallback((next: TourProtoVariant) => {
    writeTourProtoParam(next)
    setTourProto(next)
  }, [])
  const exitTourProto = useCallback(() => {
    writeTourProtoParam(null)
    setTourProto(null)
    setProtoSelectedGameId(null)
    setProtoView('globe')
    setProtoSpotlightRail(false)
    setProtoUnlocked(false)
  }, [])

  const tour = useWelcomeTour(store, {
    games: globeEvents.games,
    justHappened: past.showing ? noneJustHappened : liveChanges,
  }, revealed)
  const tourStep = protoActive ? null : tour.step
  const shownGames = protoActive ? protoTour.games : tour.games
  const justHappened = protoActive ? protoTour.justHappened : tour.justHappened
  const touring = protoActive || tourStep !== null
  const visible = shownGames ?? noGames
  const [camera] = useState(() => (protoActive ? protoTour.camera : tour.camera) ?? openingCamera(store, zoom))
  const [cameraNow, setCameraNow] = useState<Camera>(camera)
  // Globe view during the welcome tour, whose steps point at score cards on the globe.
  const view = protoActive ? protoView : touring ? 'globe' : viewerSettings.view
  // What the globe and the events list show, so they always agree (see screenModel).
  const screen = useMemo(() => screenModel({ games: visible, pinned, view, filters: listFilters }), [visible, pinned, view, listFilters])
  const cardEventsKey = screen.cardEvents.onlyThese ? screen.cardEvents.games.join('\u0001') : null
  // The same array while the same events, so the globe isn't told again for nothing.
  const cardEvents = useMemo(() => (cardEventsKey === null ? null : cardEventsKey.split('\u0001').filter(Boolean)), [cardEventsKey])
  // A pinned event drops once it leaves the globe: only on the running game board's own events, not the
  // welcome tour's or Past events', and not before they've arrived.
  const pinnedOnGlobe = screen.pinnedOnGlobe
  useEffect(() => {
    if (touring || past.showing || shownGames === null) return
    scoreCardPins.retain(new Set(pinnedOnGlobe))
  }, [touring, past.showing, shownGames, pinnedOnGlobe, scoreCardPins])
  const colorOf = useCallback((game: Pick<Game, 'sport'>) => gameColor(game), [])
  const message = shownMessage(globeEvents.message, revealed, touring)

  // Looked up among the visible games on every change, so the panel stays current; it closes if
  // the game's pin goes, whether the game left the pin window or the viewer's settings now hide it.
  const { selectedGame, panel, selectGame, closeGame, opener: panelOpener } = useGameSelection(
    visible,
    protoActive ? { gameId: protoSelectedGameId, onChange: setProtoSelectedGameId } : tour.selection,
  )
  const restored = useOpeningEventRestoration(
    opening,
    { games, boardGames, past, revealed, inTour: Boolean(tour.selection), selectedGame },
    { pickDay: past.pick, center: (gameId) => globe.current?.pickGame(gameId) },
  )

  const onSelectGame = (id: string) => {
    restored.selected(id)
    selectGame(id)
  }

  function changePastEvents(change: () => void) {
    restored.cancel()
    closeGame({ restoreFocus: false })
    change()
  }

  // Picking a day of Past events, or going back to live: from the rail's Feed, or the phone Menu's.
  const pickPastDay = (day: string) => changePastEvents(() => past.pick(day))
  const backToLive = () => changePastEvents(past.close)

  const tourOpener = useRef<HTMLElement | null>(null)
  // A game finishing while its panel is open celebrates there, then the panel closes itself and the game
  // leaves the globe with it (see usePanelCelebration).
  const celebrate = useCallback((gameId: string) => setCelebrated((before) => withCelebrated(before, gameId, games ?? [])), [games])
  usePanelCelebration(past.showing ? null : selectedGame, panel, selectedGame && gameColor(selectedGame), celebrate)
  // A closed panel stays a moment as it goes (see .event-panel--leaving), out of reach: longer when it
  // closed itself after its game's celebration, as it slides away slower.
  const panelLeave = useCallback((game: Game) => (celebrated.has(game.id) ? celebratedPanelLeaveDuration : panelLeaveDuration), [celebrated])
  const { shown: panelGame, leaving: panelLeaving, key: panelKey } = useLeaving(selectedGame, panelLeave)
  // The event panel, in its own box (see .event-panel-host): across the foot of the globe in either view,
  // so it opens the same way in both (a phone's reaching down over the list in split view, so it's the
  // same size too). Its UI uses the theme's consistent accent color rather than the event's sport color,
  // keeping sport colors on map pins and card borders.
  const eventPanel = panelGame && (
    <div className="event-panel-host">
          <EventPanel
            key={panelKey}
            ref={panelLeaving ? undefined : panel}
            game={panelGame}
            reference={eventReference(panelGame, {
              demo,
              pastDay: past.showing && past.day ? { day: past.day, timeZone: past.timeZone } : null,
              outsideBoard: restored.outsideBoard(panelGame.id),
            })}
            scorer={scorerOf(justHappened, panelGame.id)}
            color={theme.palette.secondary.main}
            textOnColor={theme.palette.secondary.contrastText}
            initialTab={restored.tabFor(panelGame.id)}
            onTabChange={touring ? undefined : (tab) => restored.rememberTab(panelGame, tab)}
            tabsLocked={protoActive ? false : tour.tabsLocked}
            inTour={touring}
            opener={panelOpener}
            onClose={closeGame}
            leaving={panelLeaving}
          />
    </div>
  )
  // Where the rail ends, so the event panel stops short of it.
  const globeArea = useRef<HTMLDivElement>(null)
  useRailClearance(globeArea)

  return (
    <div className={`app app--${view}`}>
      <Tooltips />
      <div
        ref={globeArea}
        className={[
          'globe-area',
          `globe-area--${reveal}`,
          touring && !protoUnlocked && 'globe-area--touring',
          !protoActive && tour.railHidden && 'globe-area--rail-hidden',
          past.showing && 'globe-area--past',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <Globe
          key={`globe-${globeAttempt}`}
          ref={globe}
          cityLabels={cityLabelSettings}
          zoomSettings={zoom}
          cardEvents={cardEvents}
          mapType={viewerSettings.mapType}
          cardCount={viewerSettings.cardCount}
          cardPositionPriority={viewerSettings.cardPositionPriority}
          scoreCardPins={scoreCardPins}
          hotIndicator={viewerSettings.hotEventIndicator}
          scoreCardDetail={viewerSettings.scoreCardDetail}
          pastEvents={past.showing}
          // Nothing until the first snapshot, so the globe can tell it apart from a snapshot of no games.
          games={shownGames}
          justHappened={justHappened}
          selectedGameId={selectedGame?.id ?? null}
          panel={panel}
          onSelectGame={onSelectGame}
          startCamera={camera}
          onCameraMove={(moved) => {
            store.saveCamera(moved)
            setCameraNow(moved)
          }}
          onStage={setStage}
          onOrbitChange={setOrbiting}
          inert={touring && !protoUnlocked}
        />
        {/* Over the globe until it's ready, hiding it. The bottom stack and the rail come after it, out
            of sight until the reveal (see .globe-area--hidden). */}
        {!loadingScreenGone && (
          <LoadingScreen
            key={`loading-${globeAttempt}`}
            stage={stage}
            onRetry={() => {
              setStage('waitingForGames')
              setGlobeAttempt((attempt) => attempt + 1)
            }}
            onGone={() => setLoadingScreenGone(true)}
          />
        )}
        {/* Not under the loading screen, which says so itself. Under the bottom stack, the event panel and
            the rail, which stay usable. */}
        {loadingScreenGone && !past.showing && <CutOffNote cutOffSince={cutOffSince} waking={waking} />}
        {/* The no-pins message. Before the rail, so an open popover lies over it on a phone. */}
        {/* In Past events, the message (no Final events on the day) at the middle of the globe instead. */}
        <div className={past.showing ? 'bottom-stack bottom-stack--centered' : 'bottom-stack'}>
          {message && (
            <p className={past.showing ? 'no-pins no-pins--past' : 'no-pins'} role="status">
              {message}
            </p>
          )}
        </div>
        {/* Not during the welcome tour, whose own panels show its games off (ADR-0027). */}
        {demo && !touring && <DemoLabel />}
        {/* Over the bottom of the globe. Before the rail, so an open popover lies over it on a phone. */}
        {eventPanel}
        {/* The button between the views, on the globe on a phone (on the rail otherwise, below). */}
        {revealed && (!touring || protoUnlocked) && phoneRail && (
          <ViewToggle view={view} onChange={protoActive ? setProtoView : changeView} />
        )}
        <Rail
          viewToggle={revealed && (!touring || protoUnlocked) ? { view, onChange: protoActive ? setProtoView : changeView } : undefined}
          leagues={leagues}
          settings={viewerSettings}
          onChange={setViewerSettings}
          // The camera can't move until the globe is ready, as on the globe itself.
          camera={revealed ? cameraNow : null}
          zoomSettings={zoom}
          onZoomIn={() => globe.current?.zoomIn()}
          onZoomOut={() => globe.current?.zoomOut()}
          onHome={() => globe.current?.flyTo(homeCamera(viewerPlace(), zoom))}
          orbit={{
            active: orbiting,
            toggle: () => {
              if (orbiting) globe.current?.stopOrbit()
              else {
                if (selectedGame) closeGame({ restoreFocus: false })
                globe.current?.startOrbit()
              }
            },
          }}
          touring={touring && !protoUnlocked}
          tourControls={protoActive ? protoSpotlightRail : tourStep === 'controls'}
          pastEvents={{ past, ready: revealed, onPick: pickPastDay, onLive: backToLive }}
          feedbackContext={() =>
            feedbackContext({
              screen: { width: window.innerWidth, height: window.innerHeight },
              phoneLayout: window.matchMedia(phoneLayout).matches,
              gameId: selectedGame?.id ?? null,
              leagues,
              settings: viewerSettings,
              demo,
            })
          }
          onTourAgain={() => {
            tourOpener.current = globeArea.current?.querySelector<HTMLElement>('[data-popover-button="settings"], [data-popover-button="menu"]') ?? null
            globe.current?.stopOrbit()
            restored.forget()
            const target = tour.restart()
            globe.current?.flyTo(target)
          }}
          onInstall={install}
        />
        {/* The local-run tools, at the top left. Not while the tour shows, which keeps to the live site. */}
        <TopRail
          scenarioControls={
            !touring &&
            scenarios.shown &&
            scenarios.listing && (
              <div className="scenario-pills">
                <ScenarioPill listing={scenarios.listing} setListing={setScenarioListing} refresh={scenarios.refresh} />
                {scenarios.listing.canControlPlay && (
                  <>
                    <SpeedKeys listing={scenarios.listing} setListing={setScenarioListing} />
                    <ScenarioClock listing={scenarios.listing} />
                  </>
                )}
              </div>
            )
          }
        />
        {/* Over the globe and the rail, which come before it. */}
        {tourStep && (
          <WelcomeTourScreen
            progress={tourStep}
            onEvent={tour.onEvent}
            leagueList={leagueList}
            settings={viewerSettings}
            onChange={setViewerSettings}
            scoreCards={() => globe.current?.shownScoreCards() ?? []}
            gameToTry={tour.gameToTry}
            opener={() => tourOpener.current}
          />
        )}
        {revealed && tourProto && (
          <WelcomeTourPrototype
            variant={tourProto}
            onSelectVariant={selectTourProto}
            onExit={exitTourProto}
            leagueList={leagueList}
            settings={viewerSettings}
            onChangeSettings={setViewerSettings}
            view={view}
            onChangeView={setProtoView}
            selectedGameId={selectedGame?.id ?? null}
            onSelectGame={setProtoSelectedGameId}
            onCloseGame={() => setProtoSelectedGameId(null)}
            pinnedIds={pinned}
            onTogglePin={scoreCardPins.toggle}
            scoreCards={() => globe.current?.shownScoreCards() ?? []}
            gameToTry={protoTour.gameToTry}
            onFlyTo={(target) => globe.current?.flyTo(target)}
            defaultCamera={protoTour.camera}
            onFinish={exitTourProto}
            onSpotlightRail={setProtoSpotlightRail}
            onUnlockGlobe={setProtoUnlocked}
          />
        )}
      </div>
      {/* Kept while hidden in globe view, so the view button brings it back where it was. */}
      <EventsList
        screen={screen}
        filters={listFilters}
        onFiltersChange={setListFilters}
        colorOf={colorOf}
        selectedGameId={selectedGame?.id ?? null}
        justHappened={justHappened}
        clock={boardClock}
        onSelect={(gameId) => globe.current?.pickGame(gameId)}
        onPin={scoreCardPins.toggle}
        hidden={view !== 'split'}
        reveal={reveal}
        past={past.showing}
      />
    </div>
  )
}
