import { act, createElement, useReducer, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import type { Game } from '../games/game'
import { noneJustHappened } from '../games/justHappened'
import { pinnedEvents } from '../games/pinnedEvents'
import { zoomSettings } from '../globe/zoomLevels'
import { emptyGameDetails, type GameDetails } from '../panel/gameDetails'
import { EventPanel } from '../panel/EventPanel'
import { eventReference } from '../panel/eventReference'
import { Rail } from '../rail/Rail'
import { TopRail } from '../rail/TopRail'
import { ScenarioPill } from '../scenarios/ScenarioPill'
import type { ScenarioListing } from '../scenarios/scenarioPicker'
import { noListFilters } from '../screen/globeScreen'
import { useGlobeScreen } from '../screen/useGlobeScreen'
import { firstVisitSettings } from '../settings/viewerSettings'
import { Tooltips } from '../tooltip/Tooltips'
import { WelcomeTourScreen } from '../welcomeTour/WelcomeTourScreen'
import { readWelcomeTour, startWelcomeTour, welcomeTourAfter } from '../welcomeTour/welcomeTourLifecycle'
import { siteEscapeStack } from './escapeStack'
import '../index.css'

const onBoard = { demo: false, pastDay: null, outsideBoard: false }

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root | undefined
let host: HTMLElement | undefined

afterEach(async () => {
  await act(() => root?.unmount())
  root = undefined
  host?.remove()
  host = undefined
  siteEscapeStack.clear()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

function sampleGame(id: string): Game {
  return {
    id,
    league: 'NFL',
    sport: 'Football',
    startTime: '2026-10-04T17:00:00+00:00',
    status: 'Live',
    delayed: false,
    endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: 'KC', fullName: 'Kansas City Chiefs', logoUrl: null, score: '14', rank: null, record: null, conference: null },
      away: { abbreviation: 'BUF', fullName: 'Buffalo Bills', logoUrl: null, score: '10', rank: null, record: null, conference: null },
    },
    clock: '4:12',
    period: 4,
    hot: true,
    venue: { name: 'Arrowhead Stadium', city: 'Kansas City', region: 'MO', country: 'US', latitude: 39.0489, longitude: -94.4839, timeZone: null, photo: null, court: null },
    streamLinks: [{ site: 'StreamEast', url: 'https://streameast.test/nfl/game/1' }],
    note: null,
    situation: null,
    keyEvents: [],
    topEvent: true,
    scoreline: null,
    espnUrl: 'https://www.espn.com/nfl/game/_/gameId/1',
    tv: 'CBS',
  }
}

const sampleDetails: GameDetails = {
  ...emptyGameDetails,
  tabs: [
    { kind: 'Gamecast', label: 'Gamecast' },
    { kind: 'BoxScore', label: 'Box Score' },
    { kind: 'Drives', label: 'Play-by-Play' },
    { kind: 'TeamStats', label: 'Team Stats' },
    { kind: 'Watch', label: 'Watch' },
  ],
  regulation: 4,
  periodScores: [{ label: 'Q1', home: '7', away: '3' }],
  homeTotal: '14',
  awayTotal: '10',
  scoring: [{ team: 'KC', text: 'Touchdown', when: 'Q1 8:00', homeScore: 7, awayScore: 0 }],
  drives: [],
  stats: [],
  videos: [
    {
      title: 'Highlight clip',
      url: 'https://www.espn.com/video/clip/_/id/1',
      duration: 30,
      publishedAt: '2026-11-21T20:04:00Z',
      playback: { kind: 'hls', url: 'https://example.invalid/stream.m3u8' },
    },
  ],
  broadcasts: ['CBS'],
}

const sampleListing: ScenarioListing = {
  running: 'worldwide',
  scenarios: ['worldwide', 'quiet'],
  speed: 'Normal',
  speeds: [{ name: 'Normal', times: 1 }],
  canControlPlay: true,
  clock: { at: '2026-08-04T16:00:00Z', reads: '2026-08-04T16:00:00Z' },
  startsSlowly: false,
}

const unusedFeedbackContext = () => {
  throw new Error('feedback not sent in test')
}

async function mount(element: ReturnType<typeof createElement>) {
  host = document.createElement('div')
  host.style.cssText = 'position:relative;width:1000px;height:700px'
  document.body.append(host)
  root = createRoot(host)
  await act(() => root!.render(element))
}

it('closes layers in most-recently-opened order on Escape even after focusing the globe, returning focus to each opener and hiding tooltips in the same press', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(sampleDetails)))
  const game = sampleGame('G1')

  function Harness() {
    const [settings, setSettings] = useState(firstVisitSettings)
    const [pins] = useState(() => pinnedEvents())
    // The same board from render to render, as the running game board is.
    const [board] = useState(() => [game])
    const { openEvent } = useGlobeScreen({
      demo: false, board, changes: noneJustHappened, clock: null, tour: { step: null, games: null, justHappened: null }, settings, pins,
      filters: noListFilters, waitingForGames: false, revealed: true, center: () => {},
    })
    const shown = openEvent.panel
    return createElement('div', null,
      createElement(Tooltips),
      createElement('div', { className: 'globe-standin', tabIndex: -1, 'data-testid': 'globe' }),
      createElement('button', {
        type: 'button',
        className: 'score-card',
        'data-game-id': game.id,
        onClick: () => openEvent.open(game.id),
      }, 'BUF 10 KC 14'),
      shown && createElement(EventPanel, { key: shown.key, ...shown.props, color: '#d4ac63', textOnColor: '#000e28' }),
      createElement(Rail, {
        leagues: [{ name: 'NFL', sport: 'Football', conferences: [] }],
        settings,
        onChange: setSettings,
        camera: { longitude: 0, latitude: 0, zoom: 4 },
        zoomSettings,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onHome: () => {},
        feedbackContext: unusedFeedbackContext,
        onTourAgain: () => {},
      }),
    )
  }

  await mount(createElement(Harness))
  const scoreCard = host!.querySelector<HTMLButtonElement>('.score-card')!
  const globeStandin = host!.querySelector<HTMLElement>('[data-testid="globe"]')!
  const settingsButton = host!.querySelector<HTMLButtonElement>('[data-popover-button="settings"]')!

  // 1. Open EventPanel from score card.
  await act(() => userEvent.click(scoreCard))
  expect(host!.querySelector('.event-panel')).not.toBeNull()

  // 2. Open Settings popover on top of EventPanel.
  await act(() => userEvent.click(settingsButton))
  expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Settings')

  // Show a tooltip on the Home rail button so we verify Escape hides it in the same press as Settings.
  const homeButton = host!.querySelector<HTMLButtonElement>('.rail [data-tooltip="Home"]')!
  homeButton.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))

  // First Escape closes Settings (most recently opened) and focuses its button, without closing the panel.
  await act(() => userEvent.keyboard('{Escape}'))
  expect(document.getElementById('rail-popover')).toBeNull()
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
  expect(document.activeElement).toBe(settingsButton)
  expect(host!.querySelector('.event-panel')).not.toBeNull()

  // Focus the bare globe (outside every layer), then Escape closes EventPanel and returns focus to its opener score card.
  globeStandin.focus()
  expect(document.activeElement).toBe(globeStandin)
  await act(() => userEvent.keyboard('{Escape}'))
  await vi.waitFor(() => expect(host!.querySelector('.event-panel')).toBeNull())
  expect(document.activeElement).toBe(scoreCard)
})

it('closes TopRail and its nested ScenarioPill one Escape at a time, returning focus to each opener', async () => {
  function Harness() {
    const [listing, setListing] = useState(sampleListing)
    return createElement(TopRail, {
      scenarioControls: createElement(ScenarioPill, { listing, setListing, refresh: () => {} }),
    })
  }

  await mount(createElement(Harness))
  const scenarioButton = host!.querySelector<HTMLButtonElement>('[data-popover-button="scenario"]')!
  await act(() => userEvent.click(scenarioButton))
  const summary = host!.querySelector<HTMLElement>('.scenario-pill > summary')!
  await act(() => userEvent.click(summary))
  expect(host!.querySelector<HTMLDetailsElement>('.scenario-pill')!.open).toBe(true)

  // First Escape closes ScenarioPill list and focuses its summary, keeping TopRail popover open.
  await userEvent.keyboard('{Escape}')
  expect(host!.querySelector<HTMLDetailsElement>('.scenario-pill')!.open).toBe(false)
  expect(document.activeElement).toBe(summary)
  expect(document.getElementById('top-rail-popover')).not.toBeNull()

  // Second Escape closes TopRail popover and focuses the Scenario rail button.
  await userEvent.keyboard('{Escape}')
  expect(document.getElementById('top-rail-popover')).toBeNull()
  expect(document.activeElement).toBe(scenarioButton)
})

it('closes a rail popover on the first Escape, and keeps the Feedback draft', async () => {
  function Harness() {
    const [settings, setSettings] = useState(firstVisitSettings)
    return createElement(Rail, {
      leagues: [],
      settings,
      onChange: setSettings,
      camera: { longitude: 0, latitude: 0, zoom: 4 },
      zoomSettings,
      onZoomIn: () => {},
      onZoomOut: () => {},
      onHome: () => {},
      feedbackContext: unusedFeedbackContext,
      onTourAgain: () => {},
    })
  }

  await mount(createElement(Harness))
  const settingsButton = host!.querySelector<HTMLButtonElement>('[data-popover-button="settings"]')!
  await act(() => userEvent.click(settingsButton))
  expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Settings')
  host!.querySelector<HTMLButtonElement>('#rail-popover [role="switch"]')!.focus()

  // One Escape closes Settings and returns focus to its button.
  await userEvent.keyboard('{Escape}')
  expect(document.getElementById('rail-popover')).toBeNull()
  expect(document.activeElement).toBe(settingsButton)

  // Open Feedback from Settings' Extra, type a draft, Escape closes at once and keeps the draft.
  await act(() => userEvent.click(settingsButton))
  const sendFeedback = [...host!.querySelectorAll<HTMLButtonElement>('#rail-popover button')].find((b) => b.textContent?.includes('Send feedback'))!
  await act(() => userEvent.click(sendFeedback))
  const note = host!.querySelector<HTMLTextAreaElement>('#feedback-text')!
  expect(document.activeElement).toBe(note)
  await userEvent.keyboard('Keep this draft')

  await userEvent.keyboard('{Escape}')
  expect(document.getElementById('rail-popover')).toBeNull()
  expect(document.activeElement).toBe(settingsButton)

  // Reopening Feedback still has the draft.
  await act(() => userEvent.click(settingsButton))
  const sendFeedbackAgain = [...host!.querySelectorAll<HTMLButtonElement>('#rail-popover button')].find((b) => b.textContent?.includes('Send feedback'))!
  await act(() => userEvent.click(sendFeedbackAgain))
  expect(host!.querySelector<HTMLTextAreaElement>('#feedback-text')!.value).toBe('Keep this draft')
})

it('treats the welcome tour and its event panel as one Escape layer, closing layers opened on top first', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(sampleDetails)))
  const start = startWelcomeTour('scoreCard', Date.now(), 'wide')
  const { gameToTry } = readWelcomeTour(start, true)
  const onEventPanelStep = welcomeTourAfter(start, { kind: 'gameOpened', gameId: gameToTry })

  function TourHarness() {
    const [state, send] = useReducer(welcomeTourAfter, onEventPanelStep)
    const { step, games, openGameId, tabsLocked } = readWelcomeTour(state, true)
    const touring = step !== null
    const game = games?.find(({ id }) => id === openGameId)
    return createElement('div', null,
      game && createElement(EventPanel, {
        game,
        reference: eventReference(game, onBoard),
        color: '#d4ac63',
        textOnColor: '#000e28',
        tabsLocked,
        inTour: touring,
        onClose: () => send({ kind: 'gameClosed' }),
      }),
      createElement(Rail, {
        leagues: [],
        settings: firstVisitSettings,
        onChange: () => {},
        camera: { longitude: 0, latitude: 0, zoom: 4 },
        zoomSettings,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onHome: () => {},
        touring,
        feedbackContext: unusedFeedbackContext,
        onTourAgain: () => {},
      }),
      step && createElement(WelcomeTourScreen, {
        progress: step,
        onEvent: send,
        leagueList: { status: 'ready', leagues: [], retry: () => {} },
        settings: firstVisitSettings,
        onChange: () => {},
        scoreCards: () => [],
        gameToTry,
      }),
    )
  }

  await mount(createElement(TourHarness))
  expect(host!.querySelector('.welcome-tour')).not.toBeNull()
  expect(host!.querySelector('.event-panel')).not.toBeNull()

  // Open Settings on top of the tour's event panel: first Escape closes Settings only and focuses its button.
  const settingsButton = host!.querySelector<HTMLButtonElement>('[data-popover-button="settings"]')!
  await act(() => userEvent.click(settingsButton))
  expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Settings')

  await act(() => userEvent.keyboard('{Escape}'))
  expect(document.getElementById('rail-popover')).toBeNull()
  expect(document.activeElement).toBe(settingsButton)
  expect(host!.querySelector('.welcome-tour')).not.toBeNull()
  expect(host!.querySelector('.event-panel')).not.toBeNull()

  // Next Escape finishes the tour and closes its event panel together.
  await act(() => userEvent.keyboard('{Escape}'))
  expect(host!.querySelector('.welcome-tour')).toBeNull()
  expect(host!.querySelector('.event-panel')).toBeNull()
})

it('traps Tab inside Feedback and the video player dialogs', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(sampleDetails)))
  const game = sampleGame('G1')

  function Harness() {
    const [settings, setSettings] = useState(firstVisitSettings)
    return createElement('div', null,
      createElement('button', { type: 'button', id: 'outside-before' }, 'Before'),
      createElement(EventPanel, {
        game,
        reference: eventReference(game, onBoard),
        color: '#d4ac63',
        textOnColor: '#000e28',
        onClose: () => {},
      }),
      createElement(Rail, {
        leagues: [],
        settings,
        onChange: setSettings,
        camera: { longitude: 0, latitude: 0, zoom: 4 },
        zoomSettings,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onHome: () => {},
        feedbackContext: unusedFeedbackContext,
        onTourAgain: () => {},
      }),
      createElement('button', { type: 'button', id: 'outside-after' }, 'After'),
    )
  }

  await mount(createElement(Harness))

  // 1. Feedback dialog traps Tab and Shift+Tab.
  await act(() => userEvent.click(host!.querySelector<HTMLButtonElement>('[data-popover-button="settings"]')!))
  const sendFeedback = [...host!.querySelectorAll<HTMLButtonElement>('#rail-popover button')].find((b) => b.textContent?.includes('Send feedback'))!
  await act(() => userEvent.click(sendFeedback))
  const feedbackPopover = document.getElementById('rail-popover')!
  const textarea = feedbackPopover.querySelector<HTMLTextAreaElement>('#feedback-text')!
  expect(document.activeElement).toBe(textarea)
  await act(() => userEvent.keyboard('{Shift>}{Tab}{/Shift}'))
  expect(feedbackPopover.contains(document.activeElement)).toBe(true)
  expect(document.activeElement?.textContent).toBe('Submit')
  await act(() => userEvent.keyboard('{Tab}'))
  expect(document.activeElement).toBe(textarea)
  await act(() => userEvent.keyboard('{Escape}'))

  // 2. Video player dialog traps Tab and Shift+Tab (hold HLS network load open so the dialog stays open).
  vi.stubGlobal('XMLHttpRequest', class {
    readyState = 1
    open() {}
    send() {}
    abort() {}
    setRequestHeader() {}
    addEventListener() {}
    removeEventListener() {}
  })
  const watchTab = [...host!.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent === 'Watch')!
  await act(() => userEvent.click(watchTab))
  const playButton = await vi.waitFor(() => {
    const found = host!.querySelector<HTMLButtonElement>('button[aria-label="Play Highlight clip"]')
    expect(found).not.toBeNull()
    return found!
  })
  await act(() => userEvent.click(playButton))
  const videoDialog = host!.querySelector<HTMLDialogElement>('.game-videos__viewer')!
  expect(videoDialog.open).toBe(true)
  for (let i = 0; i < 4; i += 1) {
    await userEvent.keyboard('{Tab}')
    expect(videoDialog.contains(document.activeElement)).toBe(true)
  }
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
  expect(videoDialog.contains(document.activeElement)).toBe(true)
  await act(() => userEvent.keyboard('{Escape}'))
  expect(videoDialog.open).toBe(false)
})

it('closes a rail popover when focus leaves it', async () => {
  function Harness() {
    const [settings, setSettings] = useState(firstVisitSettings)
    return createElement('div', null,
      createElement(Rail, {
        leagues: [{ name: 'NFL', sport: 'Football', conferences: [] }],
        settings,
        onChange: setSettings,
        camera: { longitude: 0, latitude: 0, zoom: 4 },
        zoomSettings,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onHome: () => {},
        feedbackContext: unusedFeedbackContext,
        onTourAgain: () => {},
      }),
      createElement('button', { type: 'button', id: 'outside' }, 'Outside'),
    )
  }

  await mount(createElement(Harness))
  const settingsButton = host!.querySelector<HTMLButtonElement>('[data-popover-button="settings"]')!
  const outside = host!.querySelector<HTMLButtonElement>('#outside')!

  await act(() => userEvent.click(settingsButton))
  expect(document.getElementById('rail-popover')).not.toBeNull()
  const inside = [...document.querySelectorAll<HTMLButtonElement>('#rail-popover button')]
  inside.at(-1)!.focus()

  // Tabbing out of Settings closes it.
  await userEvent.keyboard('{Tab}')
  expect(document.activeElement).toBe(outside)
  expect(document.getElementById('rail-popover')).toBeNull()

  // Opening it again and moving focus inside keeps it open, then moving focus outside closes it.
  await act(() => userEvent.click(settingsButton))
  const closeSettings = host!.querySelector<HTMLButtonElement>('.rail__popover-close')!
  closeSettings.focus()
  expect(document.getElementById('rail-popover')).not.toBeNull()
  await act(async () => outside.focus())
  expect(document.getElementById('rail-popover')).toBeNull()
})
