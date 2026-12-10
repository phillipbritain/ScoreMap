import { act, createElement, useReducer, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { EventPanel } from '../panel/EventPanel'
import { eventReference } from '../panel/eventReference'
import { emptyGameDetails, type GameDetails } from '../panel/gameDetails'
import { siteEscapeStack } from '../keyboard/escapeStack'
import { zoomSettings } from '../globe/zoomLevels'
import { Rail } from '../rail/Rail'
import { firstVisitSettings, type ViewerSettings } from '../settings/viewerSettings'
import { useLeagues } from '../settings/leagues'
import { WelcomeTourScreen } from './WelcomeTourScreen'
import type { TourProgress } from './welcomeTour'
import { readWelcomeTour, startWelcomeTour, welcomeTourAfter } from './welcomeTourLifecycle'

const onBoard = { demo: false, pastDay: null, outsideBoard: false }

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let root: Root | undefined

afterEach(async () => {
  await act(() => root?.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  await page.viewport(1024, 768)
})

const leagues = [
  { name: 'NFL', sport: 'Football', conferences: [] },
  { name: 'NCAA Football', sport: 'Football', conferences: ['SEC', 'ACC'] },
  { name: 'NBA', sport: 'Basketball', conferences: [] },
]

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(leagues)))
})

function pendingResponse() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((complete) => { resolve = complete })
  return { promise, resolve }
}

async function mountTour(progress: Exclude<TourProgress, 'finished'> = 'welcome') {
  const changed = vi.fn<(settings: ViewerSettings) => void>()
  const event = vi.fn()
  function Tour() {
    const leagueList = useLeagues()
    const [settings, setSettings] = useState(firstVisitSettings)
    return createElement(WelcomeTourScreen, {
      progress, leagueList, settings, onEvent: event, scoreCards: () => [], gameToTry: 'A',
      onChange: (next) => { changed(next); setSettings(next) },
    })
  }
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(() => root!.render(createElement(Tour)))
  return { changed, event }
}

/** A button by its text, its name on Welcome's choices, or its accessible label (a league's conferences toggle). */
function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find((candidate) => candidate.textContent?.trim() === name
    || candidate.querySelector('strong')?.textContent === name
    || candidate.getAttribute('aria-label') === name)
  expect(found, `button ${name}`).toBeDefined()
  return found!
}

async function click(name: string) {
  await act(() => button(name).click())
}

it('can leave the picker and choose Everything without applying unfinished picks', async () => {
  const { changed, event } = await mountTour()
  await click('My Leagues')
  await click('Back')
  expect(changed).not.toHaveBeenCalled()
  await click('Everything')
  expect(changed).toHaveBeenCalledWith(firstVisitSettings)
  expect(event).toHaveBeenCalledWith({ kind: 'chose', choice: 'everything' })
})

it("chooses a league's conferences, as Leagues on the rail does, and applies them only with Show these", async () => {
  const { changed, event } = await mountTour()
  await click('My Leagues')
  await click('NCAA Football')
  await click('NCAA Football conferences: all')
  expect(document.querySelector('[role="group"][aria-label="NCAA Football conferences"]')).not.toBeNull()
  await click('SEC')
  expect(button('NCAA Football conferences: SEC').getAttribute('aria-expanded')).toBe('true')
  expect(changed).not.toHaveBeenCalled()
  await click('Show these')
  expect(changed).toHaveBeenCalledWith({
    ...firstVisitSettings,
    hiddenLeagues: ['NFL', 'NBA'],
    chosenConferences: { 'NCAA Football': ['SEC'] },
  })
  expect(event).toHaveBeenCalledWith({ kind: 'chose', choice: 'myLeagues' })
})

it('leaves conferences chosen in the picker unapplied on Back, and starts afresh on My Leagues again', async () => {
  const { changed } = await mountTour()
  await click('My Leagues')
  await click('NCAA Football conferences: all')
  await click('ACC')
  await click('Back')
  await click('My Leagues')
  expect(button('NCAA Football conferences: all').getAttribute('aria-expanded')).toBe('false')
  expect(changed).not.toHaveBeenCalled()
})

it('recovers a failed league list with Retry before applying an explicit pick', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json(leagues)))
  const { changed, event } = await mountTour()
  await click('My Leagues')
  expect(document.body.textContent).toContain('Could not load leagues')
  expect(button('Show these').disabled).toBe(true)
  expect(changed).not.toHaveBeenCalled()
  await click('Retry')
  expect(button('Show these').getAttribute('aria-disabled')).toBe('true')
  await click('NFL')
  expect(button('Show these').getAttribute('aria-disabled')).toBeNull()
  await click('Show these')
  expect(changed).toHaveBeenCalledWith({ ...firstVisitSettings, hiddenLeagues: ['NCAA Football', 'NBA'] })
  expect(event).toHaveBeenCalledWith({ kind: 'chose', choice: 'myLeagues' })
})

it('keeps late-loading leagues unpicked and cannot apply the unavailable list', async () => {
  const response = pendingResponse()
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(response.promise))
  const { changed, event } = await mountTour()
  await click('My Leagues')
  expect(document.body.textContent).toContain('Loading leagues')
  expect(document.body.textContent).not.toContain('All leagues')
  await click('Show these')
  expect(changed).not.toHaveBeenCalled()
  expect(event).not.toHaveBeenCalled()
  await act(async () => { response.resolve(Response.json(leagues)) })
  for (const { name } of leagues) expect(button(name).getAttribute('aria-pressed')).toBe('false')
  expect(button('Show these').getAttribute('aria-disabled')).toBe('true')
})

it('says why Show these can\'t go on with nothing picked, until a league is picked', async () => {
  const { changed, event } = await mountTour()
  await click('My Leagues')
  expect(document.querySelector('.welcome-tour__nothing-picked')).toBeNull()
  await click('Show these')
  expect(document.querySelector('.welcome-tour__nothing-picked[role="status"]')?.textContent).toContain('Pick at least one league')
  expect(changed).not.toHaveBeenCalled()
  expect(event).not.toHaveBeenCalled()
  await click('NBA')
  expect(document.querySelector('.welcome-tour__nothing-picked')).toBeNull()
  await click('Show these')
  expect(event).toHaveBeenCalledWith({ kind: 'chose', choice: 'myLeagues' })
})

it('lets the note on nothing picked fade away by itself', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    await mountTour()
    await click('My Leagues')
    await click('Show these')
    expect(document.querySelector('.welcome-tour__nothing-picked')).not.toBeNull()
    await act(() => vi.advanceTimersByTime(4000))
    expect(document.querySelector('.welcome-tour__nothing-picked')).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it.each(['http', 'network', 'invalid JSON'] as const)('can leave a persistent %s failure for Top Events', async (failure) => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => failure === 'network'
    ? Promise.reject(new TypeError('Failed to fetch'))
    : Promise.resolve(failure === 'http' ? new Response(null, { status: 503 }) : new Response('not JSON'))))
  const { changed, event } = await mountTour()
  await click('My Leagues')
  await click('Retry')
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('Could not load leagues')
  expect(button('Show these').disabled).toBe(true)
  expect(changed).not.toHaveBeenCalled()
  await click('Back')
  await click('Top Events')
  expect(changed).toHaveBeenCalledWith({ ...firstVisitSettings, topEventsOnly: true })
  expect(event).toHaveBeenCalledWith({ kind: 'chose', choice: 'topEvents' })
})

it('distinguishes a successfully loaded empty list from a failure and can go Back', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json([])))
  await mountTour()
  await click('My Leagues')
  expect(document.querySelector('[role="status"]')?.textContent).toContain('No leagues are available')
  expect(document.querySelector('[role="alert"]')).toBeNull()
  expect(button('Show these').disabled).toBe(true)
  await click('Back')
  expect(button('Everything').disabled).toBe(false)
})

it.each([false, true])('aborts an unanswered request on unmount (retry: %s)', async (retrying) => {
  const response = pendingResponse()
  const fetchList = vi.fn<typeof fetch>()
  if (retrying) fetchList.mockResolvedValueOnce(new Response(null, { status: 503 }))
  fetchList.mockReturnValue(response.promise)
  vi.stubGlobal('fetch', fetchList)
  await mountTour()
  if (retrying) {
    await click('My Leagues')
    await click('Retry')
  }
  const signal = fetchList.mock.calls.at(-1)?.[1]?.signal
  expect(signal?.aborted).toBe(false)
  await act(() => root!.unmount())
  root = undefined
  expect(signal?.aborted).toBe(true)
  // Even a transport that completes after cancellation cannot revive the unmounted hook.
  await act(async () => { response.resolve(Response.json(leagues)) })
  expect(document.querySelector('[role="dialog"]')).toBeNull()
  expect(fetchList).toHaveBeenCalledTimes(retrying ? 2 : 1)
})

it.each(['welcome', 'controls', 'scoreCard', 'eventPanel', 'panelTabs'] as const)("closes from %s by the panel's ×", async (progress) => {
  const { changed, event } = await mountTour(progress)
  const close = document.querySelector<HTMLButtonElement>('[aria-label="Close welcome tour"]')
  expect(close?.closest('[role="dialog"]')).not.toBeNull()
  await act(() => close!.click())
  expect(event).toHaveBeenCalledExactlyOnceWith({ kind: 'closed' })
  expect(changed).not.toHaveBeenCalled()
})

it.each(['welcome', 'controls', 'scoreCard', 'eventPanel', 'panelTabs'] as const)('closes from %s by Escape, wherever focus is', async (progress) => {
  const { changed, event } = await mountTour(progress)
  await act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(event).toHaveBeenCalledExactlyOnceWith({ kind: 'closed' })
  expect(changed).not.toHaveBeenCalled()
})

it('closes from Welcome by Skip tour, as the × does', async () => {
  const { changed, event } = await mountTour()
  await click('Skip tour')
  expect(event).toHaveBeenCalledExactlyOnceWith({ kind: 'closed' })
  expect(changed).not.toHaveBeenCalled()
})

it("closes from My Leagues' picker by Skip tour without applying its picks", async () => {
  const { changed, event } = await mountTour()
  await click('My Leagues')
  await click('NBA')
  await click('Skip tour')
  expect(event).toHaveBeenCalledExactlyOnceWith({ kind: 'closed' })
  expect(changed).not.toHaveBeenCalled()
})

it.each(['controls', 'scoreCard', 'eventPanel', 'panelTabs', 'allSet'] as const)('has no Skip tour on %s, past Welcome', async (progress) => {
  await mountTour(progress)
  expect([...document.querySelectorAll('button')].map((found) => found.textContent?.trim())).not.toContain('Skip tour')
})

it("closes from My Leagues' picker by Escape without applying its picks", async () => {
  const { changed, event } = await mountTour()
  await click('My Leagues')
  await click('NCAA Football')
  await click('NCAA Football conferences: all')
  await click('SEC')
  await act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(event).toHaveBeenCalledExactlyOnceWith({ kind: 'closed' })
  expect(changed).not.toHaveBeenCalled()
})

it.each([
  ['eventPanel', 'No need to refresh'],
  ['panelTabs', "Watch shows where it's on, stream and ESPN links, and highlights."],
] as const)('moves on from the event panel step %s by Next, saying what it lights', async (progress, words) => {
  const { event } = await mountTour(progress)
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain(words)
  await click('Next')
  expect(event).toHaveBeenCalledExactlyOnceWith({ kind: 'next' })
})

it('leaves Escape to a layer opened on top of the tour first, then closes the tour', async () => {
  const { event } = await mountTour('controls')
  const taken = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  taken.preventDefault()
  await act(() => document.body.dispatchEvent(taken))
  expect(event).not.toHaveBeenCalled()

  const closeTop = vi.fn()
  siteEscapeStack.push({ id: 'top-popover', close: closeTop })
  await act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(closeTop).toHaveBeenCalledOnce()
  expect(event).not.toHaveBeenCalled()

  await act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(event).toHaveBeenCalledExactlyOnceWith({ kind: 'closed' })
})

it.each(['click', 'Enter', 'Space'] as const)('stays on Event details when a tab opens with %s and advances with Next', async (activation) => {
  const nflDetails: GameDetails = {
    ...emptyGameDetails,
    tabs: [
      { kind: 'Gamecast', label: 'Gamecast' },
      { kind: 'BoxScore', label: 'Box Score' },
      { kind: 'Drives', label: 'Play-by-Play' },
      { kind: 'TeamStats', label: 'Team Stats' },
      { kind: 'Watch', label: 'Watch' },
    ],
    regulation: 4,
  }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(nflDetails)))
  const tour = startWelcomeTour('scoreCard', Date.now(), 'wide')
  const { gameToTry } = readWelcomeTour(tour, true)
  const opened = welcomeTourAfter(tour, { kind: 'gameOpened', gameId: gameToTry })
  const atTabs = welcomeTourAfter(opened, { kind: 'next' })
  function TourWithEventPanel() {
    const [state, send] = useReducer(welcomeTourAfter, atTabs)
    const { step, games, openGameId, tabsLocked } = readWelcomeTour(state, true)
    const game = games?.find(({ id }) => id === openGameId)
    return createElement('div', null,
      game && createElement(EventPanel, {
        game, reference: eventReference(game, onBoard), color: '#d4ac63', textOnColor: '#000e28', tabsLocked,
        onClose: () => send({ kind: 'gameClosed' }),
      }),
      step && createElement(WelcomeTourScreen, {
        progress: step, onEvent: send, leagueList: { status: 'ready', leagues, retry: () => {} },
        settings: firstVisitSettings, onChange: () => {},
        scoreCards: () => [], gameToTry,
      }),
    )
  }
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(() => root!.render(createElement(TourWithEventPanel)))

  const heading = () => container.querySelector('[role="dialog"] h3')?.textContent
  const boxScore = button('Box Score')
  expect(heading()).toBe('Event details')
  expect(boxScore.getAttribute('aria-selected')).toBe('false')

  if (activation === 'click') {
    await act(() => userEvent.click(boxScore))
  } else {
    button('Gamecast').focus()
    await act(() => userEvent.keyboard('{ArrowRight}'))
    expect(document.activeElement).toBe(boxScore)
    expect(heading()).toBe('Event details')
    await act(() => userEvent.keyboard(activation === 'Enter' ? '{Enter}' : ' '))
  }

  expect(boxScore.getAttribute('aria-selected')).toBe('true')
  expect(heading()).toBe('Event details')
  await click('Play-by-Play')
  expect(heading()).toBe('Event details')
  await click('Next')
  expect(heading()).toBe("You're all set!")
})

it.each([
  ['portrait phone (390×844)', 390, 844],
  ['landscape phone (844×390)', 844, 390],
] as const)('explains each phone Menu entry in Your controls on %s, Extra\'s entries under Settings', async (_, width, height) => {
  await page.viewport(width, height)
  await mountTour('controls')

  const items = [...document.querySelectorAll('.welcome-tour__control')].map((el) => el.textContent?.trim())
  expect(items.some((text) => text?.startsWith('Home:'))).toBe(true)
  expect(items.some((text) => text?.startsWith('Settings:'))).toBe(true)
  expect(items.some((text) => text?.startsWith('Events:'))).toBe(false)
  expect(items.some((text) => text?.startsWith('Leagues:') || text?.startsWith('Display Settings:'))).toBe(false)
  expect(items.some((text) => text?.startsWith('Orbit:') || text?.startsWith('Send feedback:') || text?.startsWith('Welcome tour:'))).toBe(false)
  expect(items.some((text) => text?.startsWith('More:'))).toBe(false)
})

it('closes the tour on Escape during Your controls even while the showcased phone Menu list is open', async () => {
  await page.viewport(390, 844)
  const { event } = await mountTour('controls')

  const popover = document.createElement('div')
  popover.id = 'rail-popover'
  popover.setAttribute('data-tour-showcase', '')
  document.body.append(popover)
  await act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(event).toHaveBeenCalledExactlyOnceWith({ kind: 'closed' })
})

it('opens the phone Menu list for Your controls, keeps it open on panel clicks, and closes it on Next', async () => {
  await page.viewport(390, 844)
  function TourWithRail() {
    const [step, setStep] = useState<Exclude<TourProgress, 'finished'>>('controls')
    return createElement('div', { className: 'globe-area globe-area--touring' },
      createElement(Rail, {
        leagues, settings: firstVisitSettings, onChange: () => {},
        camera: { longitude: 0, latitude: 0, zoom: 5 }, zoomSettings,
        onZoomIn: () => {}, onZoomOut: () => {}, onHome: () => {},
        touring: true, tourControls: step === 'controls',
        feedbackContext: () => { throw new Error('not sent') }, onTourAgain: () => {},
      }),
      createElement(WelcomeTourScreen, {
        progress: step, onEvent: (e) => { if (e.kind === 'next') setStep('scoreCard') },
        leagueList: { status: 'ready', leagues, retry: () => {} },
        settings: firstVisitSettings, onChange: () => {},
        scoreCards: () => [], gameToTry: 'A',
      }),
    )
  }
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(() => root!.render(createElement(TourWithRail)))

  expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Menu')
  // Clicking the tour panel itself does not dismiss the showcased Menu list.
  const heading = document.querySelector<HTMLElement>('.welcome-tour__heading')!
  await act(() => {
    heading.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 20 }))
    heading.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 20 }))
  })
  expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Menu')

  // Moving on with Next closes the Menu list.
  await click('Next')
  expect(document.querySelector<HTMLButtonElement>('.rail [aria-label="Menu"]')?.getAttribute('aria-expanded')).toBe('false')
})
