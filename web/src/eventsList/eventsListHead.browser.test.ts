import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { Game, GameStatus } from '../games/game'
import { WhenChip } from '../pastEvents/WhenChip'
import { noListFilters, screenModel, type ListFilters } from '../settings/screenModel'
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

let root: Root | undefined
let host: HTMLElement | undefined

/** The events list as App wires it, its filters kept as they change. */
function List({ games, past }: { games: Game[]; past: boolean }) {
  const [filters, setFilters] = useState<ListFilters>(noListFilters)
  const screen = screenModel({ games, pinned: [], view: 'split', filters })
  return createElement('div', { className: 'app app--split', style: { height: '600px' } },
    createElement(EventsList, {
      screen, filters, onFiltersChange: setFilters, colorOf: () => '#ff7a45', selectedGameId: null, clock: null,
      onSelect: () => {}, onPin: () => {}, hidden: false, reveal: 'shown', when: null, past,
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

it('narrows the list to a sport picked from the sport filter, and back to every sport', async () => {
  await render(createElement(List, { games: [game('nfl', 'Live'), game('nhl', 'Live', 'Hockey')], past: false }))

  await act(async () => buttonNamed('Filter by sport').click())
  await act(async () => buttonNamed('Hockey').click())
  expect(cardIds()).toEqual(['nhl'])
  expect(buttonNamed('Sport: Hockey').getAttribute('aria-expanded')).toBe('false')

  await act(async () => buttonNamed('Sport: Hockey').click())
  await act(async () => buttonNamed('All Sports').click())
  expect(cardIds()).toEqual(['nfl', 'nhl'])
})

it('searches from its icon, and clears the search on closing it', async () => {
  await render(createElement(List, { games: [game('a', 'Live', 'Football', 'Philadelphia Eagles'), game('b', 'Live')], past: false }))

  await act(async () => buttonNamed('Search events').click())
  const input = host!.querySelector<HTMLInputElement>('.list-search__input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'eagles')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(cardIds()).toEqual(['a'])

  await act(async () => buttonNamed('Clear search').click())
  expect(cardIds()).toEqual(['a', 'b'])
  expect(host!.querySelector('.list-search')).toBeNull()
})

it('picks live or a recent day from the When chip, which names what shows', async () => {
  const onPick = vi.fn()
  const onLive = vi.fn()
  const chip = (past: { showing: boolean; day: string | null }) =>
    createElement(WhenChip, { past: { ...past, today: '2026-11-30' }, onPick, onLive })
  await render(chip({ showing: false, day: null }))
  const button = () => host!.querySelector<HTMLButtonElement>('.when-chip__button')!
  expect(button().textContent).toBe('Live▾')

  await act(async () => button().click())
  await act(async () => buttonNamed('Yesterday').click())
  expect(onPick).toHaveBeenCalledWith('2026-11-29')
  expect(host!.querySelector('.drop-menu')).toBeNull()

  await act(async () => root!.render(chip({ showing: true, day: '2026-11-28' })))
  expect(button().textContent).toBe('Sat, Nov 28▾')
  await act(async () => button().click())
  expect(host!.querySelector('[aria-checked="true"]')?.textContent).toBe('Sat, Nov 28')
  await act(async () => buttonNamed('Live now').click())
  expect(onLive).toHaveBeenCalledOnce()
})
