import { noneJustHappened } from '../games/justHappened'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import type { Game, GameStatus } from '../games/game'
import { noneCelebrated } from '../celebration/celebrated'
import { globeScreen, noListFilters, type ListFilters } from '../screen/globeScreen'
import { firstVisitSettings, type View } from '../settings/viewerSettings'
import { EventsList } from './EventsList'
import '../index.css'

function game(id: string, status: GameStatus, sport = 'Football', home = `Home ${id}`): Game {
  return {
    id,
    league: sport === 'Football' ? 'NFL' : 'NHL',
    sport,
    startTime: '2026-10-04T17:00:00+00:00',
    status,
    delayed: false,
    endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: 'HOM', fullName: home, logoUrl: null, score: '7', rank: null, record: null, conference: null },
      away: { abbreviation: 'AWY', fullName: `Away ${id}`, logoUrl: null, score: '3', rank: null, record: null, conference: null },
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
    tv: null,
  }
}

/** The events list's screen for a running game board of `games`, as the globe screen works it out. */
const screenOf = (games: readonly Game[], { pinned = [] as readonly string[], view = 'split' as View, filters = noListFilters } = {}) => globeScreen({
  board: games, changes: noneJustHappened, past: { showing: false, games: null, failed: false, day: null, today: '2026-10-04' },
  tour: { step: null, games: null, justHappened: null }, celebrated: noneCelebrated, forced: null,
  settings: { ...firstVisitSettings, view }, pinned, filters, waitingForGames: false, revealed: true,
}, Date.parse('2026-10-04T17:00:00Z'))

let root: Root | undefined
let host: HTMLElement | undefined

/** The events list as App wires it, its filters kept as they change. */
function List({ games, past }: { games: Game[]; past: boolean }) {
  const [filters, setFilters] = useState<ListFilters>(noListFilters)
  const screen = screenOf(games, { filters })
  return createElement('div', { className: 'app app--split', style: { height: '600px' } },
    createElement(EventsList, {
      screen, filters, onFiltersChange: setFilters, colorOf: () => '#ff7a45', justHappened: noneJustHappened, selectedGameId: null, clock: null,
      onSelect: () => {}, onPin: () => {}, hidden: false, reveal: 'shown', past,
    }),
  )
}

async function render(element: ReturnType<typeof createElement>) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root!.render(element))
}

afterEach(async () => {
  await act(async () => root?.unmount())
  host?.remove()
})

const titles = () => [...host!.querySelectorAll('.events-list__section-title')].map((title) => title.textContent)
const cardIds = () => [...host!.querySelectorAll('.list-card__main')].map((card) => card.getAttribute('data-game-id'))
const buttonNamed = (name: string) => [...host!.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === name || button.textContent?.trim() === name)!

it('heads the Final section Recently finished on the running game board, and Final in Past events', async () => {
  const games = [game('live', 'Live'), game('final', 'Final')]
  await render(createElement(List, { games, past: false }))
  expect(titles()).toEqual(['›Live1', '›Recently finished1'])

  await act(async () => root!.render(createElement(List, { games, past: true })))
  expect(titles()).toEqual(['›Live1', '›Final1'])
})

it("collapses a section from its title, keeping its title, and opens it again", async () => {
  await render(createElement(List, { games: [game('a', 'Live'), game('b', 'Upcoming')], past: false }))
  const live = host!.querySelector<HTMLButtonElement>('.events-list__section--live .events-list__section-toggle')!

  await act(async () => live.click())
  expect(live.getAttribute('aria-expanded')).toBe('false')
  expect(cardIds()).toEqual(['b'])
  expect(titles()).toEqual(['›Live1', '›Upcoming1'])

  await act(async () => live.click())
  expect(cardIds()).toEqual(['a', 'b'])
})

it('searches from its box, always there, and clears the search from its × or Escape', async () => {
  await render(createElement(List, { games: [game('a', 'Live', 'Football', 'Philadelphia Eagles'), game('b', 'Live')], past: false }))
  const input = host!.querySelector<HTMLInputElement>('.list-search__input')!
  const type = (text: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(host!.querySelector('.list-search__close')).toBeNull()

  await type('eagles')
  expect(cardIds()).toEqual(['a'])
  await act(async () => buttonNamed('Clear search').click())
  expect(cardIds()).toEqual(['a', 'b'])
  expect(host!.querySelector('.list-search__input')).toBe(input)
  expect(document.activeElement).toBe(input)

  await type('eagles')
  await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(cardIds()).toEqual(['a', 'b'])
  expect(input.value).toBe('')
})
