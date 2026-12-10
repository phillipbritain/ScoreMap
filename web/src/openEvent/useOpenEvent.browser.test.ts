import { createElement, act, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { globeDisplay } from '../globe/globeDisplay'
import { GlobeMap } from '../globe/globeMap'
import { cardClusterLayer } from '../globe/cardLayoutLayers'
import { zoomSettings } from '../globe/zoomLevels'
import { userEvent } from 'vitest/browser'
import type { Game } from '../games/game'
import { noneJustHappened } from '../games/justHappened'
import { pinnedEvents } from '../games/pinnedEvents'
import { emptyGameDetails, type GameDetails } from '../panel/gameDetails'
import { EventsList } from '../eventsList/EventsList'
import { noListFilters } from '../screen/globeScreen'
import { useGlobeScreen } from '../screen/useGlobeScreen'
import { firstVisitSettings } from '../settings/viewerSettings'
import { EventPanel } from '../panel/EventPanel'
import { celebrationLength } from './useOpenEvent'
import '../index.css'

function game(id: string): Game {
  const longitude = 0, latitude = 0, status = 'Live', home = '0', away = '0', clock = null
  return {
    id,
    league: 'NFL',
    sport: 'Football',
    startTime: '2026-10-04T17:00:00+00:00',
    status,
    delayed: false,
    endTime: null,
    contest: {
      kind: 'sides',
      home: { abbreviation: 'KC', fullName: 'Kansas City Chiefs', logoUrl: null, score: home, rank: null, record: null, conference: null },
      away: { abbreviation: 'BUF', fullName: 'Buffalo Bills', logoUrl: null, score: away, rank: null, record: null, conference: null },
    },
    clock,
    period: null,
    hot: false,
    venue: { name: null, city: null, region: null, country: null, latitude, longitude, timeZone: null, photo: null, court: null },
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

let root: Root
let container: HTMLElement
const noTour = { step: null, games: null, justHappened: null }
const splitView = { ...firstVisitSettings, view: 'split' as const }

/**
 * The events list in split view, from the globe screen of a running game board of `games`, and the open
 * event's panel beside it, as the globe screen gives it, beside a stand-in for the phone rail's Menu
 * button, where keyboard focus goes when nothing else is left (see focusGameNavigation). The globe's
 * part, centering an event it's asked to and opening it, is a stand-in too.
 */
function Selection({ games }: { games: Game[] }) {
  const [pins] = useState(() => pinnedEvents())
  const open = useRef<(gameId: string) => void>(() => {})
  const screen = useGlobeScreen({
    demo: false, board: games, changes: noneJustHappened, clock: null, tour: noTour, settings: splitView, pins,
    filters: noListFilters, waitingForGames: false, revealed: true, center: (gameId) => open.current(gameId),
  })
  const { openEvent } = screen
  useEffect(() => {
    open.current = openEvent.open
  })
  const shown = openEvent.panel
  return createElement('div', { style: { position: 'relative', height: '400px', display: 'flex' } },
    createElement('button', { type: 'button', 'data-game-navigation': true }, 'Menu'),
    createElement(EventsList, {
      screen, filters: noListFilters, onFiltersChange: () => {}, colorOf: () => '#ff7a45', justHappened: noneJustHappened, selectedGameId: openEvent.game?.id ?? null,
      clock: null, onSelect: openEvent.open, onPin: pins.toggle, hidden: false, reveal: 'shown', past: false,
    }),
    // Beside the list, as App puts it over the globe's foot.
    shown && createElement('div', { className: 'event-panel-host' }, createElement(EventPanel, { key: shown.key, ...shown.props, color: '#d4ac63', textOnColor: '#000e28' })),
  )
}
async function show(games: Game[]) {
  if (!container) {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  }
  await act(async () => root.render(createElement(Selection, { games })))
}
const choice = (id: string) => container.querySelector<HTMLButtonElement>(`.list-card__main[data-game-id="${id}"]`)!
const pin = (id: string) => container.querySelector<HTMLButtonElement>(`[data-pin-game-id="${id}"]`)!
const close = () => container.querySelector<HTMLButtonElement>('.event-panel__close')!
const menu = () => container.querySelector<HTMLButtonElement>('[data-game-navigation]')!

/** Keyboard focus on a game's list card, as Tab brings it there (so it's :focus-visible). */
async function focusCard(id: string) {
  choice(id).focus()
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}{Tab}')
  expect(document.activeElement).toBe(choice(id))
}

beforeEach(() => {
  sessionStorage.clear()
})

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  container = null!
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('marks the side in possession of a Live event on its list card and in its event panel', async () => {
  const live: Game = { ...game('A'), situation: { lastPlay: null, downAndDistance: '1st & 10 at KC 25', possession: 'KC', balls: null, strikes: null, outs: null, onFirst: false, onSecond: false, onThird: false, batter: null, pitcher: null } }
  await show([live])
  const marked = (rows: string, name: string) => [...container.querySelectorAll(rows)].filter((row) => row.querySelector('.possession-dot')).map((row) => row.querySelector(name)!.textContent)

  expect(marked('.list-card__row', '.list-card__name-text')).toEqual(['Kansas City Chiefs'])
  await open('A')
  expect(marked('.matchup-side', '.matchup-name-text')).toEqual(['Kansas City Chiefs'])

  await show([{ ...live, status: 'Final' }])
  expect(container.querySelectorAll('.possession-dot')).toHaveLength(0)
})

it('opens an event from its list card with Enter and Space, and restores focus on close', async () => {
  await show([game('A'), game('B')])
  await focusCard('A')
  await userEvent.keyboard('{Enter}')
  expect(document.activeElement).toBe(close())
  expect(container.querySelector('.event-panel')).not.toBeNull()
  await userEvent.keyboard('{Escape}')
  expect(document.activeElement).toBe(choice('A'))
  const updated = game('B')
  if (updated.contest.kind === 'sides') updated.contest.home.fullName = 'Updated Chiefs'
  await show([game('A'), updated])
  expect(choice('B').closest('.list-card')!.textContent).toContain('Updated Chiefs')
  await focusCard('B')
  await userEvent.keyboard(' ')
  expect(document.activeElement).toBe(close())
  expect(container.querySelector('.event-panel')!.textContent).toContain('Updated Chiefs')
  if (updated.contest.kind === 'sides') updated.contest.home.score = '21'
  await show([game('A'), { ...updated }])
  expect(container.querySelector('.event-panel')!.textContent).toContain('21')
  expect(document.activeElement).toBe(close())
  await userEvent.keyboard('{Enter}')
  expect(document.activeElement).toBe(choice('B'))
})

it('brings the list back where it was on closing the event panel', async () => {
  await show(Array.from({ length: 30 }, (_, i) => game(`G${i}`)))
  const scroll = container.querySelector<HTMLElement>('.events-list__scroll')!
  expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight)
  scroll.scrollTop = 600
  const scrolled = scroll.scrollTop

  await act(async () => choice('G12').click())
  expect(container.querySelector('.event-panel')).not.toBeNull()
  await act(async () => close().click())
  await vi.waitFor(() => expect(container.querySelector('.event-panel')).toBeNull())

  expect(container.querySelector('.events-list__scroll')).toBe(scroll)
  expect(scroll.scrollTop).toBe(scrolled)
})

it('pins an event from its list card to the top of the list, and unpins it, focus following its pin', async () => {
  const other = { ...game('C'), league: 'NBA', sport: 'Basketball' }
  await show([game('A'), game('B'), other])
  const sections = () => [...container.querySelectorAll('.events-list__section')].map((section) =>
    [section.getAttribute('aria-label'), [...section.querySelectorAll('.list-card__main')].map((card) => card.getAttribute('data-game-id'))])
  expect(sections()).toEqual([['Live', ['C', 'A', 'B']]])

  pin('B').focus()
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}{Tab}{Enter}')
  expect(sections()).toEqual([['Pinned', ['B']], ['Live', ['C', 'A']]])
  expect(pin('B').getAttribute('aria-pressed')).toBe('true')
  expect(document.activeElement).toBe(pin('B'))

  await userEvent.keyboard('{Enter}')
  expect(sections()).toEqual([['Live', ['C', 'A', 'B']]])
  expect(document.activeElement).toBe(pin('B'))
})

it('recovers focus when a removal detaches a list card or its open panel', async () => {
  await show([game('A'), game('B')])
  await focusCard('A')
  await show([game('B')])
  expect(document.activeElement).toBe(menu())
  await focusCard('B')
  await userEvent.keyboard('{Enter}')
  expect(document.activeElement).toBe(close())
  await show([])
  // Once it has played its way out.
  await vi.waitFor(() => expect(container.querySelector('.event-panel')).toBeNull())
  expect(document.activeElement).toBe(menu())
  await show([game('B')])
  expect(container.querySelector('.event-panel')).toBeNull()
})

it('keeps filter focus when a filter hides the selected game', async () => {
  await show([game('A')])
  await focusCard('A')
  await userEvent.keyboard('{Enter}')
  const filter = document.createElement('button')
  filter.textContent = 'A filter'
  document.body.append(filter)
  filter.focus()
  await show([])
  expect(document.activeElement).toBe(filter)
  filter.remove()
})

it('selects a game from the list while it is in a card cluster', async () => {
  const games = [game('A'), game('B')]
  if (games[1].contest.kind === 'sides') games[1].contest.home.fullName = 'Second game Chiefs'
  const mapContainer = document.createElement('div')
  // Too small for both games' cards, so they gather into a card cluster.
  mapContainer.style.cssText = 'position:relative;width:120px;height:60px'
  document.body.append(mapContainer)
  const globe = new GlobeMap(mapContainer, {
    style: { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#0b1526' } }] },
    display: globeDisplay({ zoomSettings }),
    startCamera: { longitude: 0, latitude: 0, zoom: 4 }, onSelect: () => {}, onCameraMove: () => {}, onStage: () => {},
  })
  try {
    globe.show(games)
    const map = (globe as unknown as { map: MapLibreMap }).map
    // As long as a globe takes to start up and draw, as the globe's own tests wait.
    await vi.waitFor(() => {
      expect(map.getLayer(cardClusterLayer)).toBeDefined()
      const { x, y } = map.project([0, 0])
      expect(map.queryRenderedFeatures([[x - 30, y - 30], [x + 30, y + 30]], { layers: [cardClusterLayer] }).length).toBeGreaterThan(0)
    }, { timeout: 10_000 })
    await show(games)
    await act(async () => choice('B').click())
    expect(container.querySelector('.event-panel')!.textContent).toContain('Second game Chiefs')
  } finally {
    globe.destroy()
    mapContainer.remove()
  }
})

const panelText = () => container.querySelector('[aria-label="Event panel"]')?.textContent ?? ''

async function open(id: string) {
  await act(async () => choice(id).click())
}

it("names a tennis match's home player first in its panel, as its score card does", async () => {
  const match: Game = {
    ...game('T'),
    league: 'ATP',
    sport: 'Tennis',
    contest: {
      kind: 'sides',
      home: { abbreviation: 'SIN', fullName: 'Jannik Sinner', logoUrl: null, score: '1', rank: null, record: null, conference: null },
      away: { abbreviation: 'ALC', fullName: 'Carlos Alcaraz', logoUrl: null, score: '0', rank: null, record: null, conference: null },
    },
  }
  await show([match])
  await open('T')

  expect(panelText()).toContain('Jannik Sinner')
  expect(panelText().indexOf('Jannik Sinner')).toBeLessThan(panelText().indexOf('Carlos Alcaraz'))
})

it("lines up a field's whole leaderboard in the score block, a line each, with nothing in the band", async () => {
  // The 1st to 12th entrants as "Driver A" to "Driver L", so no name is part of another.
  const letters = 'ABCDEFGHIJKL'
  const race: Game = {
    ...game('R1'),
    league: 'F1',
    sport: 'Racing',
    note: 'Driver Grand Prix',
    contest: {
      kind: 'field',
      entries: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, name: `Driver ${letters[i]}`, shortName: `D. ${letters[i]}`, flagUrl: null, score: null, logoUrl: null })),
    },
  }
  await show([race])
  await open('R1')
  const names = (selector: string) =>
    [...container.querySelectorAll(`${selector} .event-panel__team-name`)].map((name) => name.textContent)
  expect(names('.event-panel__score')).toEqual([...letters].map((letter, i) => `${i + 1} Driver ${letter}`))
  expect(container.querySelector('.event-panel__band')).toBeNull()
  expect([...container.querySelectorAll('.event-panel button')].map((button) => button.textContent)).not.toContain('Show all 12')
})

it("shows a fight card side's score chip only for the winner", async () => {
  const side = (name: string, winner: boolean) => ({ name, shortName: name, flagUrl: null, record: null, winner })
  const bout = (id: string, status: 'Upcoming' | 'Final', winner: boolean) => ({
    id, first: side(`${id} first`, winner), second: side(`${id} second`, false), weightClass: null, scheduledRounds: 3,
    status, round: null, clock: null, method: winner ? 'Decision' : null,
  })
  const card = (id: string, main: ReturnType<typeof bout>): Game => ({ ...game(id), league: 'UFC', sport: 'MMA', contest: { kind: 'bouts', bouts: [main] } })
  await show([card('U1', bout('upcoming', 'Upcoming', false)), card('U2', bout('won', 'Final', true))])
  const chips = () => [...container.querySelectorAll('.event-panel__score .event-panel__team-score')].map((chip) => chip.firstElementChild?.textContent)

  await open('U1')
  expect(chips()).toEqual([])
  await open('U2')
  expect(chips()).toEqual(['W'])
})

it('opens Watch with broadcast networks and links above the highlights', async () => {
  const linked: Game = {
    ...game('W'),
    streamLinks: [{ site: 'StreamEast', url: 'https://streameast.test/nfl/game/1' }],
    espnUrl: 'https://www.espn.com/nfl/game/_/gameId/1',
  }
  const fetchDetails = vi.fn(async () => Response.json({ ...details, broadcasts: ['ESPN2', 'FOX'] }))
  vi.stubGlobal('fetch', fetchDetails)
  await show([linked])
  await open('W')
  expect(container.querySelector('button[aria-label="Watch and event info"]')).toBeNull()
  expect(tabs().map((button) => button.textContent)).toEqual(['Gamecast', 'Box Score', 'Play-by-Play', 'Team Stats', 'Watch'])

  await clickTab('Watch')
  expect(fetchDetails).toHaveBeenCalledExactlyOnceWith('/api/game-details?id=W&league=NFL', expect.any(Object))
  const networks = pane().querySelector('[aria-label="Broadcast networks"]')!
  expect([...networks.children].map((network) => network.textContent)).toEqual(['ESPN2', 'FOX'])
  const links = [...pane().querySelectorAll('a')].map((link) => link.href)
  expect(links).toEqual([
    'https://www.foxone.com/',
    'https://streameast.test/nfl/game/1',
    'https://www.espn.com/nfl/game/_/gameId/1',
    'https://www.espn.com/video/clip?id=1',
  ])
})

it('keeps the highlights loading placeholder and shows only the empty message when Watch has no sources', async () => {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((done) => { resolve = done })
  vi.stubGlobal('fetch', vi.fn(() => promise))
  await show([game('A')])
  await open('A')
  await clickTab('Watch')
  expect(pane().querySelector('[role="status"][aria-label="Loading videos"]')).not.toBeNull()

  await act(() => resolve(Response.json({ ...details, broadcasts: [], videos: [] })))
  expect(pane().textContent).toBe('No highlights yet.')
})

const details: GameDetails = {
  ...emptyGameDetails,
  tabs: [
    { kind: 'Gamecast', label: 'Gamecast' },
    { kind: 'BoxScore', label: 'Box Score' },
    { kind: 'Drives', label: 'Play-by-Play' },
    { kind: 'TeamStats', label: 'Team Stats' },
    { kind: 'Watch', label: 'Watch' },
  ],
  regulation: 4,
  periodScores: [{ label: 'Q1', home: '7', away: '0' }],
  homeTotal: '7',
  awayTotal: '0',
  scoring: [{ team: 'KC', text: 'Seven-yard touchdown run', when: 'Q1 9:00', homeScore: 7, awayScore: 0 }],
  drives: [{
    team: 'KC', outcome: 'Touchdown', scored: true, plays: 8, yards: 75, duration: '4:30', start: 'KC 25', end: 'BUF 0',
    playByPlay: [
      { text: 'P.Mahomes pass short left to T.Kelce to KC 40 for 15 yards.', when: 'Q1 13:30', down: '1st & 10 at KC 25', yards: 15, scored: false, turnover: false },
      { text: 'I.Pacheco up the middle for 7 yards, TOUCHDOWN.', when: 'Q1 9:00', down: '1st & Goal at BUF 7', yards: 7, scored: true, turnover: false },
    ],
  }],
  stats: [{ team: 'KC', sections: [{ name: 'Passing', columns: ['YDS'], players: [{ name: 'Patrick Mahomes', values: ['40'] }] }] }],
  videos: [{ title: 'Game highlights', url: 'https://www.espn.com/video/clip?id=1', duration: 45 }],
  broadcasts: ['ESPN2'],
}

const tabs = () => [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const tab = (label: string) => tabs().find((button) => button.textContent === label)!
const pane = () => container.querySelector('[role="tabpanel"]')!

async function clickTab(label: string) {
  await act(async () => tab(label).click())
}

it("shows one football team's box score at a time, picked in the team selector, the away team's first", async () => {
  const bothTeams: GameDetails = {
    ...details,
    stats: [
      { team: 'KC', sections: [{ name: 'Passing', columns: ['YDS'], players: [{ name: 'Patrick Mahomes', values: ['40'] }] }] },
      { team: 'BUF', sections: [{ name: 'Passing', columns: ['YDS'], players: [{ name: 'Josh Allen', values: ['55'] }] }] },
    ],
  }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(bothTeams)))
  const named = game('A')
  if (named.contest.kind === 'sides') named.contest.away = { ...named.contest.away, location: 'Buffalo', nickname: 'Bills' }
  await show([named])
  await open('A')
  await clickTab('Box Score')

  const teams = () => [...pane().querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Team"] button')]
  // By nickname where the team has one, else its full name, as each category's heading has it.
  expect(teams().map((button) => [button.querySelector('span:last-child')!.textContent, button.getAttribute('aria-pressed')])).toEqual([['Bills', 'true'], ['Kansas City Chiefs', 'false']])
  const headings = () => [...pane().querySelectorAll('h3')].map((heading) => heading.textContent)
  expect(headings()).toEqual(['Bills Passing'])
  expect(pane().textContent).toContain('Josh Allen')
  expect(pane().textContent).not.toContain('Patrick Mahomes')

  await act(async () => teams()[1].click())
  expect(teams().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
  expect(pane().textContent).toContain('Patrick Mahomes')
  expect(pane().textContent).not.toContain('Josh Allen')
  expect(headings()).toEqual(['Kansas City Chiefs Passing'])
})

it("lists a football game's drives under their quarters, the latest open to its plays, each with its down and time", async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(details)))
  await show([game('A')])
  await open('A')
  await clickTab('Play-by-Play')

  expect(pane().querySelector('.event-tabs-period')?.textContent).toBe('1st Quarter')
  const drive = pane().querySelector<HTMLButtonElement>('button[aria-expanded]')!
  const plays = () => [...pane().querySelectorAll('.event-tabs-plays > li')].map((play) => play.textContent)
  expect(drive.getAttribute('aria-expanded')).toBe('true')
  expect(plays()).toEqual([
    '1st & 10 at KC 25Q1 13:30P.Mahomes pass short left to T.Kelce to KC 40 for 15 yards.',
    '1st & Goal at BUF 7Q1 9:00I.Pacheco up the middle for 7 yards, TOUCHDOWN.',
  ])

  await act(async () => drive.click())
  expect(drive.getAttribute('aria-expanded')).toBe('false')
  expect(plays()).toEqual([])
})

it('opens with its details showing on the first tab, loaded once for every tab', async () => {
  const fetchDetails = vi.fn(async () => Response.json(details))
  vi.stubGlobal('fetch', fetchDetails)
  await show([game('A'), game('B')])

  await open('A')
  expect(tab('Gamecast').getAttribute('aria-selected')).toBe('true')
  expect(pane().querySelector('[aria-label="Score by period"]')?.textContent).toContain('Kansas City Chiefs')
  expect(fetchDetails).toHaveBeenCalledExactlyOnceWith('/api/game-details?id=A&league=NFL', expect.any(Object))

  await act(async () => tab('Play-by-Play').click())
  expect(pane().textContent).toContain('75 yards')
  await act(async () => tab('Box Score').click())
  await act(async () => [...pane().querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Team"] button')][1].click())
  expect(pane().textContent).toContain('Patrick Mahomes')
  await clickTab('Watch')
  const video = pane().querySelector<HTMLAnchorElement>('a[href*="/video/"]')!
  expect(video.href).toBe('https://www.espn.com/video/clip?id=1')
  expect(video.target).toBe('_blank')
  expect(fetchDetails).toHaveBeenCalledTimes(1)
  expect(container.querySelector('button[aria-label="Minimize event details"]')).toBeNull()

  await open('B')
  expect(tab('Gamecast').getAttribute('aria-selected')).toBe('true')
})

const cardIds = () => [...container.querySelectorAll('.list-card__main')].map((card) => card.getAttribute('data-game-id'))
const saved = () => JSON.parse(sessionStorage.getItem('scoremap.openEvent') ?? 'null')

it('closes the panel of an event that finishes while it is open after its celebration, the event leaving the globe as a fill-in event takes its place', async () => {
  const noon = new Date(2026, 11, 10, 12).getTime()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(noon)
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(details)))
  const onNow = Array.from({ length: 11 }, (_, i) => game(`G${i}`))
  const kickoff: Game = { ...game('kickoff'), status: 'Upcoming', startTime: new Date(noon + 3 * 60 * 60_000).toISOString() }
  await show([...onNow, game('A'), kickoff])
  expect(cardIds()).not.toContain('kickoff')
  await open('A')

  await show([...onNow, { ...game('A'), status: 'Final' }, kickoff])
  expect(cardIds()).toContain('A')
  await act(() => vi.advanceTimersByTimeAsync(celebrationLength))

  // The panel on its way out, in the same update as the list changed.
  const leaving = container.querySelector<HTMLElement>('.event-panel')!
  expect(leaving.dataset.leave).toBe('celebrated')
  expect(leaving.classList).toContain('event-panel--leaving')
  expect(cardIds()).not.toContain('A')
  expect(cardIds()).toContain('kickoff')
  await act(() => vi.advanceTimersByTimeAsync(1000))
  expect(container.querySelector('.event-panel')).toBeNull()
})

it('brings back the event open before a reload on its tab, and keeps what is open saved for the next', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(details)))
  sessionStorage.setItem('scoremap.openEvent', JSON.stringify({ id: 'B', status: 'Live', tab: 'Box Score' }))
  const brought = game('B')
  if (brought.contest.kind === 'sides') brought.contest.home.fullName = 'Brought back Chiefs'

  await show([game('A'), brought])

  await vi.waitFor(() => expect(panelText()).toContain('Brought back Chiefs'))
  await vi.waitFor(() => expect(tab('Box Score').getAttribute('aria-selected')).toBe('true'))
  expect(saved()).toMatchObject({ id: 'B', tab: 'Box Score' })
  await open('A')
  expect(saved()).toEqual({ id: 'A', status: 'Live' })
  await act(async () => close().click())
  expect(saved()).toBeNull()
})

it("doesn't bring back an event the viewer has moved on from, picking another first", async () => {
  sessionStorage.setItem('scoremap.openEvent', JSON.stringify({ id: 'gone', status: 'Live' }))
  let answer!: (response: Response) => void
  vi.stubGlobal('fetch', vi.fn((input: string) => input.startsWith('/api/event-link?')
    ? new Promise<Response>((done) => { answer = done })
    : Promise.resolve(Response.json(details))))
  await show([game('A')])
  await vi.waitFor(() => expect(answer).toBeDefined())

  await open('A')
  await act(async () => answer(Response.json({ ...game('gone'), status: 'Live' })))

  expect(panelText()).toContain('Kansas City Chiefs')
  expect(cardIds()).toEqual(['A'])
})

it('renders the tab list and line-score regulation sent by the server', async () => {
  const halves: GameDetails = {
    ...emptyGameDetails,
    tabs: [
      { kind: 'Gamecast', label: 'Gamecast' },
      { kind: 'PeriodPlays', label: 'Play-by-Play' },
      { kind: 'Watch', label: 'Watch' },
    ],
    regulation: 2,
    playGroups: [{ label: '1st', team: null, note: null, plays: [{ when: '18:00', text: 'Tip-off won', team: 'KC', awayScore: 0, homeScore: 0, scoring: false, kind: null }] }],
  }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(halves)))
  await show([game('H')])
  await open('H')

  expect(tabs().map((button) => button.textContent)).toEqual(['Gamecast', 'Play-by-Play', 'Watch'])
  const headings = [...pane().querySelectorAll('[aria-label="Score by period"] thead th')].map((th) => th.textContent)
  expect(headings).toEqual(['', '1', '2', 'T'])

  await clickTab('Play-by-Play')
  expect(pane().textContent).toContain('Tip-off won')
})
