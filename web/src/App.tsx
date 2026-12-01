import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accentColor, gameColor, type PickedColors } from './settings/gameColor'
import { useLeagues } from './settings/leagues'
import { settingsStore, unsavedSettingsStore, type SettingsStore } from './settings/settingsStore'
import { noPinsMessage } from './settings/visibleGames'
import { useGamesOnGlobe } from './settings/useGamesOnGlobe'
import { scorerOf } from './games/justHappened'
import type { Game } from './games/game'
import { noneCelebrated, withCelebrated, withoutCelebrated, type Celebrated } from './celebration/celebrated'
import { useGameSelection } from './games/useGameSelection'
import { pinnedCards } from './games/pinnedCards'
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
import { useRailClearance } from './panel/useRailClearance'
import { celebratedPanelLeaveDuration, usePanelCelebration } from './panel/usePanelCelebration'
import { useLeaving } from './motion/useLeaving'
import { Rail } from './rail/Rail'
import { TopRail } from './rail/TopRail'
import { ScenarioClock } from './scenarios/ScenarioClock'
import { ScenarioPill } from './scenarios/ScenarioPill'
import { SpeedKeys } from './scenarios/SpeedKeys'
import { useScenarioControls } from './scenarios/useScenarioControls'
import { useBrowserTelemetry } from './telemetry/browserTelemetry'
import { ConsentBanner } from './telemetry/ConsentBanner'
import type { TelemetryConsent } from './telemetry/telemetryConsent'
import { Tooltips } from './tooltip/Tooltips'
import { textOn } from './theme/palette'
import type { Theme } from './theme/theme'
import { useTheme } from './theme/useTheme'
import { WelcomeTourScreen } from './welcomeTour/WelcomeTourScreen'
import { useWelcomeTour } from './welcomeTour/welcomeTourLifecycle'
// PROTOTYPE (throwaway, #519): ?lookProto= shows the new look (see lookPrototype/lookPrototype.ts).
import { sportColors as lookSportColors, useLookPrototype } from './lookPrototype/lookPrototype'
import { LookGlobeButtons, LookLegend, LookListPane, LookTopBar } from './lookPrototype/lookComponents'

// The width below which the page takes its phone layout, as index.css has it.
const phoneLayout = '(max-width: 640px)'

// Prototype: try a venue zoom button by opening the local app with ?venueZoomProto.
const venueZoomPrototype = import.meta.env.DEV && new URLSearchParams(window.location.search).has('venueZoomProto')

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
  /** The theme to start in. */
  theme: Theme
  /**
   * Whether this is a demo (ADR-0019): the demo's made-up games, under a label saying so, with no
   * scenario controls, in the built-in look, and nothing saved in the browser.
   */
  demo?: boolean
}

/**
 * The app, in a theme: the page's CSS reads it from the page's root (see applyTheme), the globe from
 * here (see useTheme).
 */
export default function App({ theme: startTheme, demo = false }: AppProps) {
  const [theme] = useTheme(startTheme)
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
  const [scoreCardPins] = useState(pinnedCards)
  // Whether a event panel's details were left open: the next panel opens them the same way, after a
  // reload too; collapsed until the viewer first opens them. During the welcome tour, its panels start
  // collapsed whatever was left, and what's done to them there isn't kept.
  const [detailsOpen, setDetailsOpen] = useState(store.loadDetailsOpen)
  // Telemetry cookie consent (ADR-0036): cookieless until Accept, remembered on this device and
  // changeable in Display Settings.
  const [telemetryConsent, setTelemetryConsent] = useState<TelemetryConsent | null>(store.loadTelemetryConsent)
  const chooseTelemetryConsent = useCallback(
    (consent: TelemetryConsent) => {
      setTelemetryConsent(consent)
      store.saveTelemetryConsent(consent)
    },
    [store],
  )
  useBrowserTelemetry(telemetryConsent)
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
  useEffect(() => {
    if (games && scoreCardPins.games().length) scoreCardPins.retain(new Set(games.map(game => game.id)))
  }, [games, scoreCardPins])
  useEffect(() => store.save(viewerSettings), [store, viewerSettings])
  useEffect(() => store.saveDetailsOpen(detailsOpen), [store, detailsOpen])
  // Installing ScoreMap as an app: More's Install app, where the browser can be asked (ADR-0030).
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
  const tour = useWelcomeTour(store, {
    games: boardGames && onGlobe,
    justHappened: liveChanges,
    detailsOpen,
    onDetailsOpenChange: setDetailsOpen,
  }, revealed)
  const { step: tourStep, games: shownGames, justHappened } = tour
  const touring = tourStep !== null
  const visible = shownGames ?? noGames
  const [camera] = useState(() => tour.camera ?? openingCamera(store, zoom))
  const [cameraNow, setCameraNow] = useState<Camera>(camera)
  // Changing only when a color does, so other settings don't recolor the globe.
  const { sportColors, leagueColors } = viewerSettings
  // PROTOTYPE (#519): the new look colors each event by its sport, fixed.
  const look = useLookPrototype()
  const lookOn = look !== null
  const colors = useMemo(
    (): PickedColors => (lookOn ? { sportColors: lookSportColors, leagueColors: {} } : { sportColors, leagueColors }),
    [sportColors, leagueColors, lookOn],
  )
  // Not before the reveal, nor during the welcome tour.
  const message = revealed && !touring ? noPinsMessage(boardGames, onGlobe, viewerSettings) : null

  // Looked up among the visible games on every change, so the panel stays current; it closes if
  // the game's pin goes, whether the game left the pin window or the viewer's settings now hide it.
  const { selectedGame, panel, selectGame, closeGame } = useGameSelection(visible, tour.selection)
  // A game finishing while its panel is open celebrates there, then the panel closes itself and the game
  // leaves the globe with it (see usePanelCelebration).
  const celebrate = useCallback((gameId: string) => setCelebrated((before) => withCelebrated(before, gameId, games ?? [])), [games])
  usePanelCelebration(selectedGame, panel, selectedGame && gameColor(colors, selectedGame, theme), celebrate)
  // A closed panel stays a moment as it goes (see .event-panel--leaving), out of reach: longer when it
  // closed itself after its game's celebration, as it slides away slower.
  const panelLeave = useCallback((game: Game) => (celebrated.has(game.id) ? celebratedPanelLeaveDuration : panelLeaveDuration), [celebrated])
  const { shown: panelGame, leaving: panelLeaving, key: panelKey } = useLeaving(selectedGame, panelLeave)
  const panelColor = panelGame && gameColor(colors, panelGame, theme)
  // Where the rail ends, so the event panel stops short of it.
  const globeArea = useRef<HTMLDivElement>(null)
  useRailClearance(globeArea)

  const rail = (
    <Rail
      leagues={leagues}
      settings={viewerSettings}
      onChange={setViewerSettings}
      accent={accentColor(theme)}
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
      touring={touring}
      tourControls={tourStep === 'controls'}
      games={visible}
      scoreCardPins={scoreCardPins}
      gamesReady={revealed}
      onSelectGame={(gameId) => globe.current?.pickGame(gameId)}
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
        globe.current?.stopOrbit()
        const target = tour.restart()
        globe.current?.flyTo(target)
      }}
      onInstall={install}
      telemetryConsent={telemetryConsent}
      onTelemetryConsentChange={chooseTelemetryConsent}
    />
  )
  const eventPanel = panelGame && panelColor && (
    <EventPanel
      key={panelKey}
      ref={panelLeaving ? undefined : panel}
      game={panelGame}
      scorer={scorerOf(justHappened, panelGame.id)}
      color={panelColor}
      textOnColor={textOn(panelColor, theme.palette.text.primary, theme.palette.background.paper)}
      venuePhotos={viewerSettings.venuePhotos}
      detailsOpen={tour.detailsOpen}
      onDetailsOpenChange={tour.onDetailsOpenChange}
      tabsLocked={tour.tabsLocked}
      demo={demo}
      onZoomToVenue={venueZoomPrototype && !touring && !panelLeaving ? () => globe.current?.zoomToVenue(panelGame.id) : undefined}
      onClose={closeGame}
      leaving={panelLeaving}
    />
  )
  // PROTOTYPE (#519): the event panel lies over the list's half in split view; in globe view, across
  // the bottom of the globe as today.
  const panelOverGlobe = !look || look.view === 'globe'
  const appClass = look
    ? ['app', 'look-proto', `lp-layout-${look.look.layout}`, `lp-controls-${look.look.controls}`, `lp-cards-${look.look.cards}`, `lp-earth-${look.look.earth}`, `lp-palette-${look.look.palette}`, `lp-view-${look.view}`].join(' ')
    : 'app'

  return (
    <div className={appClass}>
      {look && look.look.controls === 'bar' && <LookTopBar games={visible}>{rail}</LookTopBar>}
      <Tooltips />
      <div
        ref={globeArea}
        className={[
          'globe-area',
          `globe-area--${reveal}`,
          touring && 'globe-area--touring',
          tour.railHidden && 'globe-area--rail-hidden',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <Globe
          key={`globe-${globeAttempt}`}
          ref={globe}
          theme={theme}
          cityLabels={cityLabelSettings}
          zoomSettings={zoom}
          colors={colors}
          mapType={viewerSettings.mapType}
          cardCount={viewerSettings.cardCount}
          cardPositionPriority={viewerSettings.cardPositionPriority}
          scoreCardPins={scoreCardPins}
          hotIndicator={viewerSettings.hotEventIndicator}
          // Nothing until the first snapshot, so the globe can tell it apart from a snapshot of no games.
          games={shownGames}
          justHappened={justHappened}
          selectedGameId={selectedGame?.id ?? null}
          panel={panel}
          onSelectGame={selectGame}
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
        {loadingScreenGone && <CutOffNote cutOffSince={cutOffSince} waking={waking} />}
        {/* The no-pins message. Before the rail, so an open popover lies over it on a phone. */}
        <div className="bottom-stack">
          {message && (
            <p className="no-pins" role="status">
              {message}
            </p>
          )}
        </div>
        {/* Not during the welcome tour, whose own panels show its games off (ADR-0027). */}
        {demo && !touring && <DemoLabel />}
        {/* Shown once ready and not touring or viewing an event panel, until the viewer answers (ADR-0036). */}
        {revealed && !touring && !panelGame && telemetryConsent === null && (
          <ConsentBanner onChoose={chooseTelemetryConsent} />
        )}
        {/* Over the bottom of the globe. Before the rail, so an open popover lies over it on a phone. */}
        {(!look || panelOverGlobe) && eventPanel}
        {(!look || look.look.controls === 'rail') && rail}
        {look && !touring && revealed && (
          <>
            {/* Only in globe view: in split view the list's sport chips show the colors. */}
            {look.view === 'globe' && <LookLegend games={visible} />}
            <LookGlobeButtons
              view={look.view}
              onHome={look.look.controls === 'bar' ? () => globe.current?.flyTo(homeCamera(viewerPlace(), zoom)) : undefined}
            />
          </>
        )}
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
            canInstall={Boolean(install)}
          />
        )}
      </div>
      {look && (
        <LookListPane
          games={visible}
          pins={scoreCardPins}
          hidden={look.view === 'globe'}
          selectedGameId={selectedGame?.id ?? null}
          onSelect={(gameId) => globe.current?.pickGame(gameId)}
        >
          {!panelOverGlobe && eventPanel}
        </LookListPane>
      )}
    </div>
  )
}
