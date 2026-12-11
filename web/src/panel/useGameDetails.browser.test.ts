import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { Game } from '../games/game'
import { EventPanel } from './EventPanel'
import { eventReference } from './eventReference'
import { emptyGameDetails, type GameDetails } from './gameDetails'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root | undefined

afterEach(async () => {
  await act(() => root?.unmount())
  root = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const finalGame: Game = {
  id: '401001234',
  league: 'NFL',
  sport: 'Football',
  startTime: '2026-11-28T18:00:00Z',
  status: 'Final',
  delayed: false,
  endTime: '2026-11-28T21:15:00Z',
  contest: {
    kind: 'sides',
    home: { abbreviation: 'PIT', fullName: 'Pittsburgh Steelers', logoUrl: null, score: '13', rank: null, record: null, conference: null },
    away: { abbreviation: 'BAL', fullName: 'Baltimore Ravens', logoUrl: null, score: '17', rank: null, record: null, conference: null },
  },
  clock: 'Final',
  period: 4,
  hot: false,
  venue: { name: 'Acrisure Stadium', city: 'Pittsburgh', region: 'Pennsylvania', country: 'USA', latitude: 40.4468, longitude: -80.0158, timeZone: 'America/New_York', photo: null, court: null },
  streamLinks: [],
  note: null,
  situation: null,
  keyEvents: [],
  topEvent: true,
  scoreline: null,
  espnUrl: null,
  tv: null,
}

it('refreshes a Final event as long as its Watch tab is open', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const fetchDetails = vi.fn(async () => Response.json({
    ...emptyGameDetails,
    tabs: [{ kind: 'Gamecast', label: 'Gamecast' }, { kind: 'Watch', label: 'Watch' }],
  } satisfies GameDetails))
  vi.stubGlobal('fetch', fetchDetails)
  const container = document.createElement('div')
  document.body.append(container)
  const mounted = createRoot(container)
  root = mounted
  const open = (label: string) => {
    const tab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((button) => button.textContent === label)!
    return act(() => tab.click())
  }
  const tick = () => act(() => vi.advanceTimersByTimeAsync(20_000))

  await act(() => mounted.render(createElement(EventPanel, {
    game: finalGame, reference: eventReference(finalGame, { demo: false, pastDay: null, outsideBoard: false }),
    color: '#d4ac63', textOnColor: '#000e28', onClose: () => {},
  })))
  await tick()
  expect(fetchDetails).toHaveBeenCalledTimes(1)
  await open('Watch')
  await tick()
  expect(fetchDetails).toHaveBeenCalledTimes(3)
  await open('Gamecast')
  await tick()
  expect(fetchDetails).toHaveBeenCalledTimes(4)

  await tick()
  expect(fetchDetails).toHaveBeenCalledTimes(4)
})
