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
let navigation: 'navigate' | 'reload'
let dayGames: Game[] | undefined
let found: Game | { status: 'Disrupted' } | null

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  navigation = 'navigate'
  found = null
  dayGames = undefined
  board.games = []
  centered.mockClear()
  store.save({ ...firstVisitSettings, hiddenLeagues: ['NFL'], view: 'split' })
  store.saveTourProgress('finished')
  store.saveDetailsOpen(false)
  vi.spyOn(performance, 'getEntriesByType').mockImplementation(() => [{ type: navigation }] as unknown as PerformanceEntryList)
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
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function show() {
  await act(async () => root.render(createElement(App)))
}

const address = () => new URL(location.href).searchParams
const panel = () => host.querySelector('.event-panel:not(.event-panel--leaving)')
const openTab = () => panel()?.querySelector('[aria-selected="true"]')?.textContent

it('centers a filtered event in split view, keeps its tab on reload, and clears its address on close', async () => {
  board.games = [match]
  history.replaceState(null, '', `?event=${match.eventLinkId}`)
  await show()

  expect(panel()?.textContent).toContain('Kansas City Chiefs')
  expect(centered).toHaveBeenLastCalledWith(match.id, [match.id])
  expect(store.load().hiddenLeagues).toEqual(['NFL'])
  await act(async () => [...panel()?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []]
    .find((tab) => tab.textContent === 'Watch')?.click())
  expect(openTab()).toBe('Watch')

  await act(async () => root.unmount())
  navigation = 'reload'
  root = createRoot(host)
  await show()
  expect(openTab()).toBe('Watch')

  await act(async () => panel()?.querySelector<HTMLButtonElement>('.event-panel__close')?.click())
  expect(address().has('event')).toBe(false)
  expect(panel()).toBeNull()
})

it('opens a Final event outside the board on its local day and keeps that day on reload', async () => {
  found = { ...match, status: 'Final' }
  history.replaceState(null, '', `?past=2026-02-01&event=${match.eventLinkId}`)
  await show()

  const day = dayIn(Date.parse(match.startTime))
  await vi.waitFor(() => {
    expect(address().get('past')).toBe(day)
    expect(panel()?.textContent).toContain('Kansas City Chiefs')
  })

  await act(async () => root.unmount())
  navigation = 'reload'
  dayGames = []
  root = createRoot(host)
  await show()
  await vi.waitFor(() => {
    expect(address().get('past')).toBe(day)
    expect(panel()?.textContent).toContain('Kansas City Chiefs')
  })
})

it('returns to the running game board on reload when an open event turned Final and left it', async () => {
  board.games = [match]
  history.replaceState(null, '', `?event=${match.eventLinkId}`)
  await show()
  expect(panel()).not.toBeNull()

  await act(async () => root.unmount())
  board.games = []
  found = { ...match, status: 'Final' }
  navigation = 'reload'
  root = createRoot(host)
  await show()

  expect(panel()).toBeNull()
  expect(address().has('past')).toBe(false)
  await vi.waitFor(() => expect(address().has('event')).toBe(false))
  expect(host.textContent).not.toContain("We couldn't find that event")
})

it('holds a requested event until the welcome tour is skipped', async () => {
  store.saveTourProgress('welcome')
  board.games = [match]
  history.replaceState(null, '', `?event=${match.eventLinkId}`)
  await show()
  expect(panel()).toBeNull()
  expect(centered).not.toHaveBeenCalled()

  await act(async () => host.querySelector<HTMLButtonElement>('.welcome-tour__button--skip')?.click())
  expect(panel()?.textContent).toContain('Kansas City Chiefs')
  expect(centered).toHaveBeenCalledTimes(1)
})

it.each([
  [null, "We couldn't find that event"],
  [{ status: 'Disrupted' } as const, 'This event was postponed or canceled'],
])('shows a dismissible message for an unavailable event', async (response, message) => {
  found = response
  history.replaceState(null, '', `?event=${match.eventLinkId}`)
  await show()
  await vi.waitFor(() => expect(host.textContent).toContain(message))
  expect(panel()).toBeNull()
  expect(centered).not.toHaveBeenCalled()
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Dismiss message"]')?.click())
  expect(host.textContent).not.toContain(message)
})

it('keeps an event that was already Final in the running game board view on reload', async () => {
  found = { ...match, status: 'Final' }
  board.games = [found]
  history.replaceState(null, '', `?event=${match.eventLinkId}`)
  await show()
  expect(panel()).not.toBeNull()

  await act(async () => root.unmount())
  board.games = []
  navigation = 'reload'
  root = createRoot(host)
  await show()

  await vi.waitFor(() => expect(panel()?.textContent).toContain('Kansas City Chiefs'))
  expect(address().has('past')).toBe(false)
  expect(address().get('event')).toBe(match.eventLinkId)
})

it.each([true, false])('shares only the event address (native sharing: %s)', async (native) => {
  const share = vi.fn().mockResolvedValue(undefined)
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { language: navigator.language, share: native ? share : undefined, clipboard: { writeText } })
  found = { ...match, status: 'Final' }
  history.replaceState(null, '', `?event=${match.eventLinkId}`)
  await show()
  await vi.waitFor(() => expect(address().has('past')).toBe(true))

  await act(async () => panel()?.querySelector<HTMLButtonElement>('[aria-label="Share"]')?.click())

  const url = new URL(originalUrl)
  url.search = `?event=${match.eventLinkId}`
  url.hash = ''
  if (native) {
    expect(share).toHaveBeenCalledWith({ title: 'Buffalo Bills v Kansas City Chiefs on ScoreMap', url: url.href })
    expect(writeText).not.toHaveBeenCalled()
  } else {
    expect(writeText).toHaveBeenCalledWith(url.href)
    expect(panel()?.textContent).toContain('Link copied')
  }
})

it('keeps the Share hit target clear of Close in the narrow event panel', async () => {
  board.games = [match]
  history.replaceState(null, '', `?event=${match.eventLinkId}`)
  await show()
  const openPanel = panel()!
  const share = openPanel.querySelector('[aria-label="Share"]')!.getBoundingClientRect()
  const close = openPanel.querySelector('.event-panel__close')!.getBoundingClientRect()
  expect(share.right).toBeLessThan(close.left)
})

it.each([true, false])('keeps the link copyable when clipboard access is denied (fallback copies: %s)', async (copied) => {
  const writeText = vi.fn().mockRejectedValue(new DOMException('Clipboard access denied', 'NotAllowedError'))
  vi.stubGlobal('navigator', { language: navigator.language, clipboard: { writeText } })
  const copy = vi.spyOn(document, 'execCommand').mockImplementation(() => copied)
  board.games = [match]
  history.replaceState(null, '', `?event=${match.eventLinkId}`)
  await show()

  await act(async () => panel()?.querySelector<HTMLButtonElement>('[aria-label="Share"]')?.click())

  expect(copy).toHaveBeenCalledWith('copy')
  if (copied) {
    expect(panel()?.textContent).toContain('Link copied')
  } else {
    const link = panel()?.querySelector<HTMLInputElement>('input[aria-label="Event link"]')
    expect(link?.value).toContain(`?event=${match.eventLinkId}`)
    expect(link?.selectionEnd).toBe(link?.value.length)
  }
})
