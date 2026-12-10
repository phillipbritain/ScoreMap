import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EventsList } from './eventsList/EventsList'
import { ViewToggle } from './eventsList/ViewToggle'
import { gameColor } from './settings/gameColor'
import { useLeagues } from './settings/leagues'
import { settingsStore, unsavedSettingsStore, type SettingsStore } from './settings/settingsStore'
import { noListFilters, type ListFilters } from './screen/globeScreen'
import { useGlobeScreen } from './screen/useGlobeScreen'
import { scorerOf } from './games/justHappened'
import type { Game } from './games/game'
import type { View } from './settings/viewerSettings'
import { pinnedEvents } from './games/pinnedEvents'
import type { Camera } from './globe/camera'
import { Globe, type GlobeHandle } from './globe/Globe'
import type { GlobeDisplaySettings } from './globe/globeDisplay'
import type { LoadingStage } from './globe/globeMap'
import { homeCamera, startCamera } from './globe/startCamera'
import { useFittedZoom } from './globe/useFittedZoom'
import { cityLabelSettings } from './globe/cityLabels'
import { zoomSettings, type ZoomSettings } from './globe/zoomLevels'
import { asleepSettings } from './live/asleep'
import { DemoLabel } from './demo/DemoLabel'
import { feedbackContext } from './feedback/feedbackForm'
import { CutOffNote } from './live/CutOffNote'
import { useLiveGames } from './live/useLiveGames'
import { useInstall } from './install/useInstall'
import { LoadingScreen } from './loading/LoadingScreen'
import { revealPhase } from './loading/revealPhase'
import { EventPanel } from './panel/EventPanel'
import { useRailClearance } from './panel/useRailClearance'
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

// The width below which the page takes its phone layout, as base.css has it.
const phoneLayout = '(max-width: 640px)'


const savedStore = settingsStore(() => window.localStorage)
const demoStore = unsavedSettingsStore()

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
  // What the events list is narrowed to: its sport, remembered across reloads, and its search, for the visit.
  const [listFilters, setListFilters] = useState<ListFilters>(noListFilters)
  useBrowserTelemetry()
  // How far the globe zooms out depends on the window's size, so it fits a phone as it fits a laptop.
  const zoom = useFittedZoom(zoomSettings)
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
  // The welcome tour, whose own events show in place of the Feed's while it runs (ADR-0027).
  const tour = useWelcomeTour(store, revealed)
  const { step: tourStep } = tour
  const touring = tourStep !== null
  // What the globe and the events list show, so they always agree, from the Feed (live or a day of Past
  // events) and the rest (see useGlobeScreen); and the open event, whose panel is open (see useOpenEvent).
  const screen = useGlobeScreen({
    demo,
    board: games,
    changes: liveChanges,
    clock: boardClock,
    tour,
    settings: viewerSettings,
    pins: scoreCardPins,
    filters: listFilters,
    waitingForGames: stage === 'waitingForGames',
    revealed,
    center: (gameId) => globe.current?.pickGame(gameId),
  })
  // `past` is the Feed's Past events, for the rail's Feed and the globe.
  const { view, message, openEvent, feed: past, cardEvents, events: shownGames, changes: justHappened } = screen
  const { game: selectedGame, element: panel, open: onSelectGame } = openEvent
  const [camera] = useState(() => tour.camera ?? openingCamera(store, zoom))
  const [cameraNow, setCameraNow] = useState<Camera>(camera)
  const colorOf = useCallback((game: Pick<Game, 'sport'>) => gameColor(game), [])

  const tourOpener = useRef<HTMLElement | null>(null)
  // The event panel, in its own box (see .event-panel-host): across the foot of the globe in either view,
  // so it opens the same way in both (a phone's reaching down over the list in split view, so it's the
  // same size too). Its UI uses the theme's consistent accent color rather than the event's sport color,
  // keeping sport colors on map pins and card borders.
  const shownPanel = openEvent.panel
  const eventPanel = shownPanel && (
    <div className="event-panel-host">
      <EventPanel
        key={shownPanel.key}
        {...shownPanel.props}
        scorer={scorerOf(justHappened, shownPanel.props.game.id)}
        color={theme.palette.secondary.main}
        textOnColor={theme.palette.secondary.contrastText}
        tabsLocked={tour.tabsLocked}
        inTour={touring}
      />
    </div>
  )
  // Where the rail ends, so the event panel stops short of it.
  const globeArea = useRef<HTMLDivElement>(null)
  useRailClearance(globeArea)
  const globeDisplay = useMemo<GlobeDisplaySettings>(
    () => ({
      cityLabels: cityLabelSettings,
      zoomSettings: zoom,
      cardEvents,
      cardCount: viewerSettings.cardCount,
      cardPositionPriority: viewerSettings.cardPositionPriority,
      hotIndicator: viewerSettings.hotEventIndicator,
      scoreCardDetail: viewerSettings.scoreCardDetail,
      pastEvents: past.showing,
    }),
    [
      zoom,
      cardEvents,
      viewerSettings.cardCount,
      viewerSettings.cardPositionPriority,
      viewerSettings.hotEventIndicator,
      viewerSettings.scoreCardDetail,
      past.showing,
    ],
  )

  return (
    <div className={`app app--${view}`}>
      <Tooltips />
      <div
        ref={globeArea}
        className={[
          'globe-area',
          `globe-area--${reveal}`,
          touring && 'globe-area--touring',
          tour.railHidden && 'globe-area--rail-hidden',
          screen.past && 'globe-area--past',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <Globe
          key={`globe-${globeAttempt}`}
          ref={globe}
          display={globeDisplay}
          scoreCardPins={scoreCardPins}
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
          inert={touring}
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
        {loadingScreenGone && !screen.past && <CutOffNote cutOffSince={cutOffSince} waking={waking} />}
        {/* The no-pins message. Before the rail, so an open popover lies over it on a phone. */}
        {/* In Past events, the message (no Final events on the day) at the middle of the globe instead. */}
        <div className={screen.past ? 'bottom-stack bottom-stack--centered' : 'bottom-stack'}>
          {message && (
            <p className={screen.past ? 'no-pins no-pins--past' : 'no-pins'} role="status">
              {message}
            </p>
          )}
        </div>
        {/* Not during the welcome tour, whose own panels show its games off (ADR-0027). */}
        {demo && !touring && <DemoLabel />}
        {/* Over the bottom of the globe. Before the rail, so an open popover lies over it on a phone. */}
        {eventPanel}
        {/* The button between the views, on the globe on a phone (on the rail otherwise, below). */}
        {revealed && !touring && phoneRail && <ViewToggle view={view} onChange={changeView} />}
        <Rail
          viewToggle={revealed && !touring ? { view, onChange: changeView } : undefined}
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
                if (selectedGame) openEvent.close({ restoreFocus: false })
                globe.current?.startOrbit()
              }
            },
          }}
          touring={touring}
          tourControls={tourStep === 'controls'}
          pastEvents={{ past, ready: revealed, onPick: past.pick, onLive: past.close }}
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
            openEvent.forget()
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
        past={screen.past}
      />
    </div>
  )
}
