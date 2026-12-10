import { noneJustHappened } from '../games/justHappened'
import { act, createElement, useEffect, useState, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import type { Game } from '../games/game'
import { pinnedEvents } from '../games/pinnedEvents'
import { noneCelebrated } from '../celebration/celebrated'
import { globeScreen, noListFilters } from '../screen/globeScreen'
import { settingsStore, type SettingsStorage } from '../settings/settingsStore'
import { EventsList } from './EventsList'
import { ViewToggle } from './ViewToggle'
import '../index.css'

function game(id: string, league = 'NFL'): Game {
  return {
    id,
    league,
    sport: 'Football',
    startTime: '2026-10-04T17:00:00+00:00',
    status: 'Live',
    delayed: false,
    endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: 'KC', fullName: `Home ${id}`, logoUrl: null, score: '7', rank: null, record: null, conference: null },
      away: { abbreviation: 'BUF', fullName: `Away ${id}`, logoUrl: null, score: '3', rank: null, record: null, conference: null },
    },
    clock: 'Q2 4:00',
    period: 2,
    hot: false,
    venue: { name: null, city: 'Kansas City', region: null, country: null, latitude: 0, longitude: 0, timeZone: null, photo: null, court: null },
    streamLinks: [],
    note: null,
    situation: null,
    keyEvents: [],
    topEvent: false,
    scoreline: null,
    espnUrl: null,
    tv: 'CBS',
  }
}

function memoryStorage(): SettingsStorage {
  const items = new Map<string, string>()
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) }
}

/** The view and the events list as App wires them: the view saved with the viewer's settings, pins saved as they change. */
function Screen({ storage, games }: { storage: SettingsStorage; games: Game[] }) {
  const [store] = useState(() => settingsStore(() => storage))
  const [settings, setSettings] = useState(store.load)
  const [pins] = useState(() => pinnedEvents(store.loadPinnedEvents(), (gameIds) => store.savePinnedEvents(gameIds)))
  const pinned = useSyncExternalStore(pins.subscribe, pins.games)
  useEffect(() => store.save(settings), [store, settings])
  const screen = globeScreen({
    board: games, changes: noneJustHappened, past: { showing: false, games: null, failed: false, day: null, today: '2026-10-04' },
    tour: { step: null, games: null, justHappened: null }, celebrated: noneCelebrated, forced: null,
    settings, pinned, filters: noListFilters, waitingForGames: false, revealed: true,
  }, Date.parse('2026-10-04T17:00:00Z'))
  return createElement('div', { className: `app app--${settings.view}`, style: { height: '500px' } },
    createElement('div', { className: 'globe-area' },
      createElement(ViewToggle, { view: settings.view, onChange: (view) => setSettings({ ...settings, view }) }),
    ),
    createElement(EventsList, {
      screen, filters: noListFilters, onFiltersChange: () => {}, colorOf: () => '#ff7a45', justHappened: noneJustHappened, selectedGameId: null, clock: null,
      onSelect: () => {}, onPin: pins.toggle, hidden: settings.view !== 'split', reveal: 'shown', past: false,
    }),
  )
}

let root: Root | undefined
let host: HTMLElement | undefined

async function open(storage: SettingsStorage, games: Game[]) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root!.render(createElement(Screen, { storage, games })))
}

async function reload(storage: SettingsStorage, games: Game[]) {
  await act(async () => root?.unmount())
  host?.remove()
  await open(storage, games)
}

afterEach(async () => {
  await act(async () => root?.unmount())
  host?.remove()
})

const toggle = () => host!.querySelector<HTMLButtonElement>('.view-toggle')!
const list = () => host!.querySelector<HTMLElement>('.events-list')!
// Hidden in globe view once the list has slid out (see .events-list[hidden]).
const visible = (element: HTMLElement) => element.checkVisibility({ visibilityProperty: true })
const pinnedIds = () => [...host!.querySelectorAll('.events-list__section--pinned .list-card__main')].map((card) => card.getAttribute('data-game-id'))

it('opens in globe view, shows the list and goes back to it where it was after expanding the globe', async () => {
  const games = Array.from({ length: 20 }, (_, i) => game(`G${i}`))
  await open(memoryStorage(), games)
  expect(toggle().getAttribute('aria-label')).toBe('Show List view')
  expect(visible(list())).toBe(false)

  await act(async () => toggle().click())
  expect(toggle().getAttribute('aria-label')).toBe('Show Globe view')
  await expect.poll(() => visible(list())).toBe(true)
  const scroll = host!.querySelector<HTMLElement>('.events-list__scroll')!
  scroll.scrollTop = 300
  const scrolled = scroll.scrollTop
  expect(scrolled).toBeGreaterThan(0)

  await act(async () => toggle().click())
  expect(toggle().getAttribute('aria-label')).toBe('Show List view')
  await expect.poll(() => visible(list())).toBe(false)

  await act(async () => toggle().click())
  expect(toggle().getAttribute('aria-label')).toBe('Show Globe view')
  expect(visible(list())).toBe(true)
  expect(scroll.scrollTop).toBe(scrolled)
})

it('keeps the view last used and the pinned events across a reload, dropping a pin whose event has left', async () => {
  const storage = memoryStorage()
  await open(storage, [game('A'), game('B'), game('C')])
  await act(async () => toggle().click())
  await act(async () => host!.querySelector<HTMLButtonElement>('[data-pin-game-id="C"]')!.click())
  await act(async () => host!.querySelector<HTMLButtonElement>('[data-pin-game-id="A"]')!.click())
  expect(pinnedIds()).toEqual(['C', 'A'])

  await reload(storage, [game('A'), game('B'), game('C')])
  expect(toggle().getAttribute('aria-label')).toBe('Show Globe view')
  expect(pinnedIds()).toEqual(['C', 'A'])
  await act(async () => toggle().click())

  await reload(storage, [game('A'), game('B')])
  expect(toggle().getAttribute('aria-label')).toBe('Show List view')
  await act(async () => toggle().click())
  expect(pinnedIds()).toEqual(['A'])
})
