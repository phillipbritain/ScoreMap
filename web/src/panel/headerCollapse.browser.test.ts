import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { Game } from '../games/game'
import { emptyGameDetails, type GameDetails } from './gameDetails'
import { GameDetailsPanel } from './GameDetailsPanel'
import { MatchupTop } from './MatchupTop'
import './eventPanel.css'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root | undefined

afterEach(async () => {
  await act(() => root?.unmount())
  root = undefined
  document.body.replaceChildren()
})

const game: Game = {
  id: '401001234', league: 'NFL', sport: 'Football', startTime: '2026-11-28T18:00:00Z', status: 'Live', delayed: false, endTime: null,
  contest: {
    kind: 'sides',
    home: { abbreviation: 'PIT', fullName: 'Pittsburgh Steelers', nickname: 'Steelers', logoUrl: null, score: '13', rank: null, record: '8-4', conference: null },
    away: { abbreviation: 'BAL', fullName: 'Baltimore Ravens', nickname: 'Ravens', logoUrl: null, score: '17', rank: null, record: '9-3', conference: null },
  },
  clock: 'Q3 6:12', period: 3, hot: false,
  venue: { name: 'Acrisure Stadium', city: 'Pittsburgh', region: 'Pennsylvania', country: 'USA', latitude: 40.4468, longitude: -80.0158, timeZone: 'America/New_York', photo: null, court: null },
  streamLinks: [], note: null, situation: null, keyEvents: [], topEvent: true, scoreline: null, espnUrl: null, tv: null,
}

const longDetails: GameDetails = {
  ...emptyGameDetails,
  tabs: [
    { kind: 'PeriodPlays', label: 'Plays' },
    { kind: 'Watch', label: 'Watch' },
  ],
  playGroups: [{
    label: '3rd',
    team: null,
    note: null,
    plays: Array.from({ length: 40 }, (_, i) => ({
      when: `${14 - (i % 14)}:00`,
      text: `Play #${i + 1}: short pass up the middle for 8 yards.`,
      team: i % 2 === 0 ? 'BAL' : 'PIT',
      awayScore: 17,
      homeScore: 13,
      scoring: false,
      kind: null,
    })),
  }],
}

async function mountPanel() {
  const host = document.createElement('div')
  host.style.cssText = 'position: relative; width: 900px; height: 700px;'
  const panel = document.createElement('aside')
  panel.className = 'event-panel'
  const body = document.createElement('div')
  body.className = 'event-panel__body'
  panel.append(body)
  host.append(panel)
  document.body.append(host)

  const mounted = createRoot(body)
  root = mounted
  const header = createElement(MatchupTop, {
    game,
    contest: game.contest.kind === 'sides' ? game.contest : (() => { throw new Error('sides') })(),
    scorer: undefined,
    photo: null,
    venue: createElement('div', { className: 'event-panel__venue' },
      createElement('div', { className: 'event-panel__value' }, 'Acrisure Stadium'),
      createElement('div', { className: 'event-panel__muted event-panel__place' }, 'Pittsburgh, PA')),
  })
  await act(() => mounted.render(createElement(GameDetailsPanel, {
    game,
    details: longDetails,
    failed: false,
    header,
  })))

  const scroller = body.querySelector<HTMLElement>('.game-details-scroll')!
  const headerInner = body.querySelector<HTMLElement>('.event-panel__header-sticky-inner')!
  return { panel, body, scroller, headerInner }
}

it('shrinks the header smoothly as tab content scrolls down, clamps at its minimal height, and expands back when scrolling up', async () => {
  const { panel, scroller, headerInner } = await mountPanel()

  const expandedHeight = headerInner.getBoundingClientRect().height
  const panelHeightAtTop = panel.getBoundingClientRect().height
  expect(expandedHeight).toBeGreaterThan(100)
  expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight + 200)

  // Scroll partway down: header shrinks linearly while outer panel height stays constant.
  scroller.scrollTop = 40
  scroller.dispatchEvent(new Event('scroll'))
  await vi.waitFor(() => {
    expect(Math.round(headerInner.getBoundingClientRect().height)).toBe(Math.round(expandedHeight - 40))
  })
  expect(Math.round(panel.getBoundingClientRect().height)).toBe(Math.round(panelHeightAtTop))

  // Scroll well past the collapse distance: header clamps at its minimal collapsed height (52px on desktop).
  scroller.scrollTop = 300
  scroller.dispatchEvent(new Event('scroll'))
  await vi.waitFor(() => {
    expect(Math.round(headerInner.getBoundingClientRect().height)).toBe(52)
  })
  expect(Math.round(panel.getBoundingClientRect().height)).toBe(Math.round(panelHeightAtTop))

  // Scroll back to the top: header expands back to its full height.
  scroller.scrollTop = 0
  scroller.dispatchEvent(new Event('scroll'))
  await vi.waitFor(() => {
    expect(Math.round(headerInner.getBoundingClientRect().height)).toBe(Math.round(expandedHeight))
  })
})

it('resets scroll position and expands the header when switching tabs', async () => {
  const { body, scroller, headerInner } = await mountPanel()
  const expandedHeight = headerInner.getBoundingClientRect().height

  scroller.scrollTop = 300
  scroller.dispatchEvent(new Event('scroll'))
  await vi.waitFor(() => {
    expect(Math.round(headerInner.getBoundingClientRect().height)).toBe(52)
  })

  const watchTabButton = [...body.querySelectorAll('button')].find((button) => button.textContent === 'Watch')!
  await act(() => watchTabButton.click())

  expect(scroller.scrollTop).toBe(0)
  expect(Math.round(headerInner.getBoundingClientRect().height)).toBe(Math.round(expandedHeight))
})

it('stacks away on top and home on bottom on mobile without overlapping scores, and places home +N below its score', async () => {
  const longNameGame: Game = {
    ...game,
    contest: {
      kind: 'sides',
      away: { abbreviation: 'NAVY', fullName: 'Navy Midshipmen', nickname: 'Midshipmen', logoUrl: null, score: '10', rank: null, record: '8-3', conference: null },
      home: { abbreviation: 'ARMY', fullName: 'Army Black Knights', nickname: 'Black Knights', logoUrl: null, score: '7', rank: null, record: '11-1', conference: null },
    },
  }
  const host = document.createElement('div')
  host.style.cssText = 'position: relative; width: 390px; height: 700px; container-name: event-panel; container-type: size;'
  const panel = document.createElement('aside')
  panel.className = 'event-panel'
  panel.style.width = '390px'
  const body = document.createElement('div')
  body.className = 'event-panel__body'
  panel.append(body)
  host.append(panel)
  document.body.append(host)

  const mounted = createRoot(body)
  root = mounted
  const header = createElement(MatchupTop, {
    game: longNameGame,
    contest: longNameGame.contest.kind === 'sides' ? longNameGame.contest : (() => { throw new Error('sides') })(),
    scorer: { side: 'home', points: 7, at: performance.now() },
    photo: null,
    venue: createElement('div', { className: 'event-panel__venue' },
      createElement('div', { className: 'event-panel__value' }, 'Northwest Stadium')),
  })
  await act(() => mounted.render(createElement(GameDetailsPanel, {
    game: longNameGame,
    details: longDetails,
    failed: false,
    header,
  })))

  const assertStackedLayout = () => {
    const names = [...body.querySelectorAll<HTMLElement>('.matchup-name')]
    const scores = [...body.querySelectorAll<HTMLElement>('.matchup-score')]
    expect(names[0].getBoundingClientRect().top).toBeLessThan(names[1].getBoundingClientRect().top)
    expect(names[0].getBoundingClientRect().right).toBeLessThanOrEqual(scores[0].getBoundingClientRect().left + 1)
    expect(names[1].getBoundingClientRect().right).toBeLessThanOrEqual(scores[1].getBoundingClientRect().left + 1)
  }

  expect([...body.querySelectorAll('.matchup-name-text')].map((el) => el.textContent)).toEqual([
    'Navy Midshipmen',
    'Army Black Knights',
  ])
  assertStackedLayout()

  // Home team (bottom row) +N tag renders below its score so it never overlaps the away score above it.
  const scores = [...body.querySelectorAll<HTMLElement>('.matchup-score')]
  const plusTag = body.querySelector<HTMLElement>('.matchup-score > .score-plus-tag')!
  expect(plusTag.textContent).toBe('+7')
  expect(plusTag.getBoundingClientRect().top).toBeGreaterThanOrEqual(scores[1].getBoundingClientRect().bottom - 1)

  const scroller = body.querySelector<HTMLElement>('.game-details-scroll')!
  scroller.scrollTop = 300
  scroller.dispatchEvent(new Event('scroll'))
  await vi.waitFor(() => expect(body.querySelector('.game-details--with-header')?.hasAttribute('data-header-scrolled')).toBe(true))

  // In the collapsed mobile strip, the +N tag sits above its compact score.
  const compactScores = [...body.querySelectorAll<HTMLElement>('.matchup-compact-score')]
  const compactPlusTag = body.querySelector<HTMLElement>('.matchup-compact-score > .score-plus-tag')!
  expect(compactPlusTag.textContent).toBe('+7')
  expect(compactPlusTag.getBoundingClientRect().bottom).toBeLessThanOrEqual(compactScores[1].getBoundingClientRect().top + 1)

  // Changing the clock text (e.g. Q3 6:12 -> End Q3) keeps compact score positions locked in place.
  const leftBefore = compactScores.map((el) => Math.round(el.getBoundingClientRect().left))
  const endOfQuarterGame: Game = { ...longNameGame, clock: 'End Q3' }
  const nextHeader = createElement(MatchupTop, {
    game: endOfQuarterGame,
    contest: endOfQuarterGame.contest.kind === 'sides' ? endOfQuarterGame.contest : (() => { throw new Error('sides') })(),
    scorer: undefined,
    photo: null,
    venue: createElement('div', { className: 'event-panel__venue' },
      createElement('div', { className: 'event-panel__value' }, 'Northwest Stadium')),
  })
  await act(() => mounted.render(createElement(GameDetailsPanel, {
    game: endOfQuarterGame,
    details: longDetails,
    failed: false,
    header: nextHeader,
  })))
  const leftAfter = [...body.querySelectorAll<HTMLElement>('.matchup-compact-score')].map((el) => Math.round(el.getBoundingClientRect().left))
  expect(leftAfter).toEqual(leftBefore)
})
