import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { EventsList } from './eventsList/EventsList'
import { Legend } from './eventsList/Legend'
import { ViewToggle } from './eventsList/ViewToggle'
import { gameColor } from './settings/gameColor'
import { noListFilters, screenModel, type ListFilters } from './settings/screenModel'
import { useLeagues } from './settings/leagues'
import { settingsStore, unsavedSettingsStore, type SettingsStore } from './settings/settingsStore'
import { noPinsMessage } from './settings/visibleGames'
import { useGamesOnGlobe } from './settings/useGamesOnGlobe'
import { noneJustHappened, scorerOf } from './games/justHappened'
import type { Game } from './games/game'
import { eventLinkId, fetchLinkedEvent, openingEvent, rememberEventPanel, replaceEventInAddress, type LinkedEvent } from './games/eventLink'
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
import { useRailClearance } from './panel/useRailClearance'
import { celebratedPanelLeaveDuration, usePanelCelebration } from './panel/usePanelCelebration'
import { useLeaving } from './motion/useLeaving'
import { dayIn, noPastEventsMessage, shownPastEvents } from './pastEvents/pastEvents'
import { PastEventsBar } from './pastEvents/PastEventsBar'
import { usePastEvents } from './pastEvents/usePastEvents'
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
import { theme } from './theme/tokens'
import { WelcomeTourScreen } from './welcomeTour/WelcomeTourScreen'
import { useWelcomeTour } from './welcomeTour/welcomeTourLifecycle'

// The width below which the page takes its phone layout, as base.css has it.
const phoneLayout = '(max-width: 640px)'

function subscribePhoneLayout(onChange: () => void): () => void {
  const query = window.matchMedia(phoneLayout)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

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

interface LinkedSelection {
  game: Game
  day: string | null
  tab?: string
  /** An event found outside the board can open immediately, even without a board entry. */
  fallback: boolean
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
  // What the events list is narrowed to: kept for the visit, not saved.
  const [listFilters, setListFilters] = useState<ListFilters>(noListFilters)
  // Whether a event panel's details were left open: the next panel opens them the same way, after a
  // reload too; collapsed until the viewer first opens them. During the welcome tour, its panels start
  // collapsed whatever was left, and what's done to them there isn't kept.
  const [opening] = useState(openingEvent)
  const [detailsOpen, setDetailsOpen] = useState(() => opening.detailsOpen ?? store.loadDetailsOpen())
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
  // Past events (see usePastEvents): a picked day's Final events in place of the running game board's,
  // in the viewer's leagues and conferences, with no celebration or pulse.
  const [pendingEvent, setPendingEvent] = useState(opening.id)
  const [linked, setLinked] = useState<LinkedSelection | null>(null)
  const [centering, setCentering] = useState(false)
  const [linkMessage, setLinkMessage] = useState('')
  const [lookup, setLookup] = useState<{ game: LinkedEvent | null; failed: boolean } | null>(null)
  const past = usePastEvents(demo, games, boardClock, viewerSettings, opening.reload || opening.id === null)
  const pastShown = useMemo(() => past.games && shownPastEvents(past.games, viewerSettings), [past.games, viewerSettings])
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
  // Past events on their way: nothing before the globe is ready (it waits for its first games), and an
  // empty globe after.
  const pastOnGlobe = pastShown ?? (stage === 'waitingForGames' && !past.failed ? null : noGames)
  const linkedMode = linked !== null && (linked.day === null ? !past.showing : linked.day === past.day)
  const linkedSource = past.showing ? past.games : boardGames
  const linkedCurrent = linkedMode ? linkedSource?.find((game) => eventLinkId(game) === eventLinkId(linked.game)) : undefined
  if (linkedCurrent && linked?.fallback && linked.day === null) setLinked({ ...linked, fallback: false })
  const forcedGame = linkedCurrent ?? (linkedMode && linked.fallback ? linked.game : null)
  const normalGames = past.showing ? pastOnGlobe : boardGames && onGlobe
  const gamesWithLink = useMemo(() => {
    if (!forcedGame) return normalGames
    return normalGames?.some((game) => game.id === forcedGame.id) ? normalGames : [...(normalGames ?? noGames), forcedGame]
  }, [normalGames, forcedGame])
  const tour = useWelcomeTour(store, {
    games: gamesWithLink,
    justHappened: past.showing ? noneJustHappened : liveChanges,
    detailsOpen,
    onDetailsOpenChange: setDetailsOpen,
  }, revealed)
  const { step: tourStep, games: shownGames, justHappened } = tour
  const touring = tourStep !== null
  const visible = shownGames ?? noGames
  const [camera] = useState(() => tour.camera ?? openingCamera(store, zoom))
  const [cameraNow, setCameraNow] = useState<Camera>(camera)
  // Globe view during the welcome tour, whose steps point at score cards on the globe.
  const view = touring ? 'globe' : viewerSettings.view
  // What the globe, the events list and the legend show, so they always agree (see screenModel).
  const screen = useMemo(() => screenModel({ games: visible, pinned, view, filters: listFilters }), [visible, pinned, view, listFilters])
  const splitCards = forcedGame && !touring && !screen.cardEvents.games.includes(forcedGame.id) ? [...screen.cardEvents.games, forcedGame.id] : screen.cardEvents.games
  const cardEventsKey = screen.cardEvents.onlyThese ? splitCards.join('\u0001') : null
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
  // Not before the reveal, nor during the welcome tour.
  const message = !revealed || touring || forcedGame
    ? null
    : past.showing
      ? noPastEventsMessage(past.games, pastShown ?? noGames, past.day ?? past.today, past.failed)
      : noPinsMessage(boardGames, onGlobe, viewerSettings)

  // Looked up among the visible games on every change, so the panel stays current; it closes if
  // the game's pin goes, whether the game left the pin window or the viewer's settings now hide it.
  const { selectedGame, panel, selectGame, closeGame, opener: panelOpener } = useGameSelection(visible, tour.selection)
  const reloadingPast = opening.reload && past.showing
  const openingSource = reloadingPast ? past.games : games
  const openingGame = openingSource?.find((game) => eventLinkId(game) === pendingEvent)
  const openingSourceReady = openingSource !== null || (reloadingPast && past.failed)
  const needsLookup = pendingEvent !== null && openingSourceReady && !openingGame
  useEffect(() => {
    if (!needsLookup || pendingEvent === null || lookup !== null) return
    const controller = new AbortController()
    void fetchLinkedEvent(pendingEvent, demo, controller.signal).then(
      (game) => { if (!controller.signal.aborted) setLookup({ game, failed: false }) },
      () => { if (!controller.signal.aborted) setLookup({ game: null, failed: true }) },
    )
    return () => controller.abort()
  }, [demo, lookup, needsLookup, pendingEvent])

  if (pendingEvent !== null && revealed && !tour.selection
    && openingSourceReady && (!needsLookup || lookup !== null)) {
    const game = openingGame ?? lookup?.game
    const turnedFinalSinceOpening = opening.reload && !past.showing && game?.status === 'Final'
      && opening.status !== 'Final' && (!openingGame || opening.status !== undefined)
    const outsidePastDay = reloadingPast && !openingGame && (game?.status !== 'Final'
      || dayIn(Date.parse(game.startTime), past.timeZone) !== past.day)
    setPendingEvent(null)
    if (!game || game.status === 'Disrupted' || turnedFinalSinceOpening || outsidePastDay) {
      if (!opening.reload) {
        if (lookup?.failed) setLinkMessage("We couldn't load that event")
        else setLinkMessage(game?.status === 'Disrupted'
          ? 'This event was postponed or canceled' : "We couldn't find that event")
      }
    } else {
      const day = past.showing ? past.day : !opening.reload && game.status === 'Final' && !openingGame
        ? dayIn(Date.parse(game.startTime), past.timeZone) : null
      setLinked({ game, day, tab: opening.tab, fallback: openingGame === undefined })
      setCentering(true)
    }
  }

  if (linked && !centering && !tour.selection && selectedGame?.id !== linked.game.id) setLinked(null)

  useEffect(() => {
    if (centering && linked?.day && linked.day !== past.day) {
      past.pick(linked.day)
      return
    }
    if (centering && forcedGame) {
      // The globe has received the linked event and can now open its panel and turn to it.
      if (!opening.reload) replaceEventInAddress(eventLinkId(forcedGame), { status: forcedGame.status, detailsOpen }, true)
      globe.current?.pickGame(forcedGame.id)
      return
    }
    if (pendingEvent === null && !tour.selection) {
      if (selectedGame) replaceEventInAddress(eventLinkId(selectedGame), { status: selectedGame.status, detailsOpen })
      else replaceEventInAddress(null)
    }
  }, [centering, detailsOpen, forcedGame, linked, opening.reload, past, pendingEvent, selectedGame, tour.selection])

  const onSelectGame = (id: string) => {
    if (!tour.selection) {
      setPendingEvent(null)
      setCentering(false)
      setLinkMessage('')
      if (linked && id !== linked.game.id) setLinked(null)
    }
    selectGame(id)
  }

  function clearEventLink() {
    setPendingEvent(null)
    setCentering(false)
    setLinked(null)
  }

  function changePastEvents(change: () => void) {
    clearEventLink()
    closeGame({ restoreFocus: false })
    change()
  }

  const tourOpener = useRef<HTMLElement | null>(null)
  // A game finishing while its panel is open celebrates there, then the panel closes itself and the game
  // leaves the globe with it (see usePanelCelebration).
  const celebrate = useCallback((gameId: string) => setCelebrated((before) => withCelebrated(before, gameId, games ?? [])), [games])
  usePanelCelebration(past.showing ? null : selectedGame, panel, selectedGame && gameColor(selectedGame), celebrate)
  // A closed panel stays a moment as it goes (see .event-panel--leaving), out of reach: longer when it
  // closed itself after its game's celebration, as it slides away slower.
  const panelLeave = useCallback((game: Game) => (celebrated.has(game.id) ? celebratedPanelLeaveDuration : panelLeaveDuration), [celebrated])
  const { shown: panelGame, leaving: panelLeaving, key: panelKey } = useLeaving(selectedGame, panelLeave)
  // The event panel, in its own box (see .event-panel-host): across the foot of the globe in globe view,
  // and over the events list in split view, but for a phone's, where it opens from the globe as in globe
  // view, over the whole screen, so it's the same size in both views. Its UI uses the theme's consistent
  // accent color rather than the event's sport color, keeping sport colors on map pins and card borders.
  const phone = useSyncExternalStore(subscribePhoneLayout, () => window.matchMedia(phoneLayout).matches)
  const panelOverGlobe = view === 'globe' || phone
  const eventPanel = panelGame && (
    <div className="event-panel-host">
          <EventPanel
            key={panelKey}
            ref={panelLeaving ? undefined : panel}
            game={panelGame}
            scorer={scorerOf(justHappened, panelGame.id)}
            color={theme.palette.secondary.main}
            textOnColor={theme.palette.secondary.contrastText}
            venuePhotos={viewerSettings.venuePhotos}
            detailsOpen={tour.detailsOpen}
            onDetailsOpenChange={(open) => {
              if (!touring) rememberEventPanel(eventLinkId(panelGame), { detailsOpen: open })
              tour.onDetailsOpenChange(open)
            }}
            initialTab={linked?.game.id === panelGame.id ? linked.tab : undefined}
            onTabChange={touring ? undefined : (tab) => rememberEventPanel(eventLinkId(panelGame), { tab })}
            tabsLocked={tour.tabsLocked}
            inTour={touring}
            opener={panelOpener}
            linkedOutsideBoard={linked?.game.id === panelGame.id && linked.fallback && !linkedCurrent}
            demo={demo}
            pastDay={past.showing && past.day ? { day: past.day, timeZone: past.timeZone } : undefined}
            onZoomToVenue={venueZoomPrototype && !touring && !panelLeaving ? () => globe.current?.zoomToVenue(panelGame.id) : undefined}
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
          touring && 'globe-area--touring',
          tour.railHidden && 'globe-area--rail-hidden',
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
        {loadingScreenGone && !past.showing && <CutOffNote cutOffSince={cutOffSince} waking={waking} />}
        {/* The no-pins message. Before the rail, so an open popover lies over it on a phone. */}
        <div className="bottom-stack">
          {!touring && linkMessage && (
            <div className="no-pins event-link-note">
              <span role="status">{linkMessage}</span>
              <button type="button" aria-label="Dismiss message" onClick={() => setLinkMessage('')}>×</button>
            </div>
          )}
          {message && !linkMessage && (
            <p className="no-pins" role="status">
              {message}
            </p>
          )}
        </div>
        {/* Not during the welcome tour, whose own panels show its games off (ADR-0027). */}
        {demo && !touring && <DemoLabel />}
        {/* Over the top of the globe, under the demo's label in a demo. Not during the welcome tour. */}
        {past.showing && revealed && !touring && (
          <PastEventsBar day={past.day} today={past.today} onPick={(day) => changePastEvents(() => past.pick(day))} onBackToLive={() => changePastEvents(past.close)} demo={demo} />
        )}
        {/* Shown once ready and not touring or viewing an event panel, until the viewer answers (ADR-0036). */}
        {revealed && !touring && !panelGame && !linkMessage && telemetryConsent === null && (
          <ConsentBanner onChoose={chooseTelemetryConsent} />
        )}
        {/* Over the bottom of the globe in globe view. Before the rail, so an open popover lies over it on a phone. */}
        {panelOverGlobe && eventPanel}
        {/* The globe's own: the legend in globe view, and the button between the views. */}
        {revealed && !touring && (
          <>
            <Legend sports={screen.legend} colorOf={colorOf} />
            <ViewToggle view={view} onChange={(next) => setViewerSettings((settings) => ({ ...settings, view: next }))} />
          </>
        )}
        <Rail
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
          touring={touring}
          tourControls={tourStep === 'controls'}
          gamesReady={revealed}
          pastEvents={{ showing: past.showing, toggle: () => changePastEvents(past.showing ? past.close : past.open) }}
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
            tourOpener.current = globeArea.current?.querySelector<HTMLElement>('[data-popover-button="more"], [data-popover-button="menu"]') ?? null
            globe.current?.stopOrbit()
            clearEventLink()
            replaceEventInAddress(null)
            const target = tour.restart()
            globe.current?.flyTo(target)
          }}
          onInstall={install}
          telemetryConsent={telemetryConsent}
          onTelemetryConsentChange={chooseTelemetryConsent}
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
            canInstall={Boolean(install)}
            opener={() => tourOpener.current}
          />
        )}
      </div>
      {/* Kept while hidden in globe view, so Show list brings it back where it was. */}
      <EventsList
        screen={screen}
        filters={listFilters}
        onFiltersChange={setListFilters}
        colorOf={colorOf}
        selectedGameId={selectedGame?.id ?? null}
        clock={boardClock}
        onSelect={(gameId) => globe.current?.pickGame(gameId)}
        onPin={scoreCardPins.toggle}
        hidden={view !== 'split'}
        reveal={reveal}
      >
        {!panelOverGlobe && eventPanel}
      </EventsList>
    </div>
  )
}
