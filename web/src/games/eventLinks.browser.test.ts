import { act, createElement, useEffect, useImperativeHandle, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'
import type { Globe } from '../globe/Globe'
import { noLiveGames } from '../live/liveGames'
import { dayIn } from '../pastEvents/pastEvents'
import { settingsStore } from '../settings/settingsStore'
import { firstVisitSettings } from '../settings/viewerSettings'
import type { Game } from './game'
import '../index.css'

const { centered, board } = vi.hoisted(() => ({
  centered: vi.fn(),
  board: { games: [] as Game[] },
}))

vi.mock('../live/useLiveGames', () => ({
  useLiveGames: () => ({ ...noLiveGames, games: board.games }),
}))

vi.mock('../globe/Globe', () => ({
  Globe: ({ ref, games, onSelectGame, onStage, cardEvents }: ComponentProps<typeof Globe>) => {
    useEffect(() => onStage('ready'), [onStage])
    useImperativeHandle(ref, () => ({
      pickGame: (id: string) => {
        if (!games?.some((game) => game.id === id)) throw new Error('The linked event must be on the globe before it is picked')
        centered(id, cardEvents)
        onSelectGame(id)
      },
      zoomIn() {}, zoomOut() {}, flyTo() {}, zoomToVenue() {}, startOrbit() {}, stopOrbit() {},
      shownScoreCards: () => [],
    }))
    return null
  },
}))

const match: Game = {
  id: '401772938', eventLinkId: 'nfl-401772938', league: 'NFL', sport: 'Football',
  startTime: '2026-10-03T02:00:00Z', status: 'Live', delayed: false, endTime: null,
  contest: {
    kind: 'sides',
    home: { abbreviation: 'KC', fullName: 'Kansas City Chiefs', logoUrl: null, score: '24', rank: null, record: null, conference: null },
    away: { abbreviation: 'BUF', fullName: 'Buffalo Bills', logoUrl: null, score: '17', rank: null, record: null, conference: null },
  },
  clock: null, period: null, hot: false,
  venue: { name: null, city: null, region: null, country: null, latitude: 39, longitude: -94, timeZone: null, photo: null, court: null },
  streamLinks: [], note: null, situation: null, keyEvents: [], topEvent: false, scoreline: null, espnUrl: null, tv: null,
}

const store = settingsStore(() => localStorage)
const originalUrl = location.href
const originalState = history.state
let host: HTMLElement
let root: Root
let dayGames: Game[] | undefined
let found: Game | { status: 'Disrupted' } | null

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  sessionStorage.clear()
  found = null
  dayGames = undefined
  board.games = []
  centered.mockClear()
  store.save({ ...firstVisitSettings, hiddenLeagues: ['NFL'], view: 'split' })
  store.saveTourProgress('finished')
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    if (input.startsWith('/api/event-link?')) return found ? Response.json(found) : new Response(null, { status: 404 })
    if (input.startsWith('/api/past-events?')) return Response.json(dayGames ?? (found?.status === 'Final' ? [found] : []))
    if (input === '/api/scenarios') return Response.json({ scenarios: [] })
    if (input.startsWith('/api/leagues')) return Response.json([])
    return new Response(null, { status: 404 })
  }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  history.replaceState(originalState, '', originalUrl)
  sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function show() {
  await act(async () => root.render(createElement(App)))
}

/** Unmounts the page and shows it again, as a refresh does: session storage stays. */
async function refresh() {
  await act(async () => root.unmount())
  root = createRoot(host)
  await show()
}

/** What's kept for a refresh: the open event, as its event link id, with its tab and status. */
function keep(event: { id: string; tab?: string; status: Game['status'] }) {
  sessionStorage.setItem('scoremap.openEvent', JSON.stringify(event))
}

const kept = () => JSON.parse(sessionStorage.getItem('scoremap.openEvent') ?? 'null')
const address = () => new URL(location.href).searchParams
const panel = () => host.querySelector('.event-panel:not(.event-panel--leaving)')
const openTab = () => panel()?.querySelector('[aria-selected="true"]')?.textContent

it('keeps the open event and its tab through a refresh, out of the address, and forgets it on close', async () => {
  store.save({ ...firstVisitSettings, view: 'split' })
  board.games = [match]
  await show()
  await act(async () => host.querySelector<HTMLElement>(`.list-card__main[data-game-id="${match.id}"]`)?.click())
  expect(panel()?.textContent).toContain('Kansas City Chiefs')
  expect(kept()).toMatchObject({ id: match.eventLinkId, status: 'Live' })
  expect(address().has('event')).toBe(false)
  await act(async () => [...panel()?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []]
    .find((tab) => tab.textContent === 'Watch')?.click())

  await refresh()
  expect(panel()?.textContent).toContain('Kansas City Chiefs')
  expect(openTab()).toBe('Watch')
  expect(centered).toHaveBeenLastCalledWith(match.id, [])

  await act(async () => panel()?.querySelector<HTMLButtonElement>('.event-panel__close')?.click())
  expect(panel()).toBeNull()
  expect(kept()).toBeNull()
})

it("brings back an event its league's setting hides, and leaves the setting alone", async () => {
  board.games = [match]
  keep({ id: match.eventLinkId!, status: 'Live' })
  await show()
  expect(panel()?.textContent).toContain('Kansas City Chiefs')
  expect(store.load().hiddenLeagues).toEqual(['NFL'])
})

it('brings back a Final event outside the board on its Past events day', async () => {
  found = { ...match, status: 'Final' }
  dayGames = []
  const day = dayIn(Date.parse(match.startTime))
  history.replaceState(null, '', `?past=${day}`)
  keep({ id: match.eventLinkId!, status: 'Final' })
  await show()
  await vi.waitFor(() => {
    expect(address().get('past')).toBe(day)
    expect(panel()?.textContent).toContain('Kansas City Chiefs')
  })
})

it('returns to the running game board when the open event turned Final and left it', async () => {
  found = { ...match, status: 'Final' }
  keep({ id: match.eventLinkId!, status: 'Live' })
  await show()
  expect(panel()).toBeNull()
  expect(address().has('past')).toBe(false)
  await vi.waitFor(() => expect(kept()).toBeNull())
})

it('keeps an event that was already Final in the running game board view', async () => {
  found = { ...match, status: 'Final' }
  keep({ id: match.eventLinkId!, status: 'Final' })
  await show()
  await vi.waitFor(() => expect(panel()?.textContent).toContain('Kansas City Chiefs'))
  expect(address().has('past')).toBe(false)
})

it('holds the open event until the welcome tour is skipped', async () => {
  store.saveTourProgress('welcome')
  board.games = [match]
  keep({ id: match.eventLinkId!, status: 'Live' })
  await show()
  expect(panel()).toBeNull()
  expect(centered).not.toHaveBeenCalled()

  await act(async () => host.querySelector<HTMLButtonElement>('.welcome-tour__button--skip')?.click())
  expect(panel()?.textContent).toContain('Kansas City Chiefs')
  expect(centered).toHaveBeenCalledTimes(1)
})

it('opens no event from the address', async () => {
  board.games = [match]
  history.replaceState(null, '', `?event=${match.eventLinkId}`)
  await show()
  expect(panel()).toBeNull()
  expect(centered).not.toHaveBeenCalled()
})
