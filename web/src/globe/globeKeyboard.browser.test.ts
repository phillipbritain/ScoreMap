import type { RendererMap } from './renderer/rendererMap'
import type { StyleSpecification } from './renderer/styleSpec'
import { afterEach, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import type { Game } from '../games/game'
import { globeDisplay } from './globeDisplay'
import { GlobeMap } from './globeMap'
import { zoomSettings } from './zoomLevels'
import '../index.css'

const plainStyle: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#0b1526' } }],
}

let container: HTMLElement | undefined
let globe: GlobeMap | undefined

afterEach(() => {
  globe?.destroy()
  globe = undefined
  container?.remove()
  container = undefined
})

function game(id: string, { longitude = 0, latitude = 0, home = '14', away = '10' } = {}): Game {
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
      home: { abbreviation: 'KC', fullName: `Home ${id}`, logoUrl: null, score: home, rank: null, record: null, conference: null },
      away: { abbreviation: 'BUF', fullName: `Away ${id}`, logoUrl: null, score: away, rank: null, record: null, conference: null },
    },
    clock: '4:00',
    period: 4,
    hot: false,
    venue: { name: `Venue ${id}`, city: null, region: null, country: null, latitude, longitude, timeZone: null, photo: null, court: null },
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

function openGlobe(
  startCamera = { longitude: 0, latitude: 0, zoom: 4 },
  { width = 600, height = 400, onOrbitChange }: { width?: number; height?: number; onOrbitChange?: (active: boolean) => void } = {},
) {
  container = document.createElement('div')
  container.className = 'globe'
  container.style.cssText = `position:relative;width:${width}px;height:${height}px`
  document.body.append(container)
  const onSelect = vi.fn()
  globe = new GlobeMap(container, {
    style: plainStyle,
    display: globeDisplay({ zoomSettings }),
    startCamera,
    onSelect,
    onCameraMove: () => {},
    onOrbitChange,
    onStage: () => {},
  })
  const map = (globe as unknown as { map: RendererMap }).map
  return { globe, map, container, onSelect }
}

const card = (id: string) => container!.querySelector<HTMLButtonElement>(`.score-card[data-game-id="${id}"]`)

it('gives the globe exactly one Tab stop (nearest center or last focused, bare globe when empty) and moves between cards with arrows, panning at the edge', async () => {
  const { globe, map, container } = openGlobe({ longitude: 0, latitude: 0, zoom: 4 })
  globe.show([
    game('W', { longitude: -12, latitude: 0 }),
    game('C', { longitude: 0, latitude: 0 }),
    game('E', { longitude: 12, latitude: 0 }),
  ])
  await vi.waitFor(() => {
    expect(globe.stage()).toBe('ready')
    expect(globe.settled()).toBe(true)
    expect(card('W')).not.toBeNull()
    expect(card('C')).not.toBeNull()
    expect(card('E')).not.toBeNull()
  }, { timeout: 10_000 })

  // Exactly one Tab stop inside the globe: the center card (canvas is out of Tab order).
  const tabbables = () => [...container.querySelectorAll<HTMLElement>('[tabindex="0"]')]
  expect(tabbables()).toEqual([card('C')])
  expect(map.getCanvas().tabIndex).toBe(-1)

  // Focus the center card and move right to E, then left back to C and W.
  card('C')!.focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(document.activeElement).toBe(card('E'))
  expect(tabbables()).toEqual([card('E')])

  // At the right edge (no marker east of E), ArrowRight pans the globe east and keeps focus on E.
  const lngBeforePan = map.getCenter().lng
  await userEvent.keyboard('{ArrowRight}')
  await vi.waitFor(() => expect(map.getCenter().lng).toBeGreaterThan(lngBeforePan + 0.5), { timeout: 5_000 })
  expect(document.activeElement).toBe(card('E'))

  // Move left back to C, then remove all games -> bare globe canvas takes the single Tab stop and focus.
  await userEvent.keyboard('{ArrowLeft}')
  expect(document.activeElement).toBe(card('C'))
  globe.show([])
  await vi.waitFor(() => expect(card('C')).toBeNull(), { timeout: 5_000 })
  expect(document.activeElement).toBe(map.getCanvas())
  expect(map.getCanvas().tabIndex).toBe(0)
})

it('gives card clusters focusable controls that reveal their score cards on Enter, and moves focus to a cluster when its focused card joins one', async () => {
  // Small container so two games at the same spot gather into a card cluster.
  const { globe, container } = openGlobe({ longitude: 0, latitude: 0, zoom: 4 }, { width: 120, height: 60 })
  globe.show([game('A'), game('B')])
  const clusterButton = await vi.waitFor(() => {
    expect(globe.stage()).toBe('ready')
    const found = container.querySelector<HTMLButtonElement>('[data-marker-kind="cardCluster"]')
    expect(found).not.toBeNull()
    return found!
  }, { timeout: 10_000 })

  expect(clusterButton.getAttribute('aria-label')).toBe('Card cluster, 2 events')
  expect(clusterButton.tabIndex).toBe(0)

  // In a roomier container with 10 games at the same spot (so a cluster forms alongside visible cards), Enter reveals hidden cards.
  globe.destroy()
  container.remove()

  const wider = openGlobe({ longitude: 0, latitude: 0, zoom: 5 }, { width: 220, height: 110 })
  wider.globe.show(
    Array.from({ length: 10 }, (_, i) => game(`G${i}`, { longitude: 0 + i * 0.02, latitude: 0 })),
  )
  const cluster = await vi.waitFor(() => {
    expect(wider.globe.stage()).toBe('ready')
    const found = wider.container.querySelector<HTMLButtonElement>('[data-marker-kind="cardCluster"]')
    expect(found).not.toBeNull()
    return found!
  }, { timeout: 10_000 })

  const visibleCards = () => new Set(wider.globe.shownScoreCards().map(({ gameId }) => gameId))
  const before = visibleCards()
  cluster.focus()
  await userEvent.keyboard('{Enter}')
  // Pressing Enter on the card cluster reveals hidden games into the current view, just like clicking it does.
  await vi.waitFor(() => {
    expect([...visibleCards()].some((id) => !before.has(id))).toBe(true)
  }, { timeout: 5_000 })
})

it('moves focus to the card cluster when a focused score card joins one, and to the nearest marker when a focused card goes off screen', async () => {
  const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: 4 }, { width: 200, height: 120 })
  globe.show([game('A', { longitude: -3, latitude: 0 }), game('B', { longitude: 3, latitude: 0 })])
  await vi.waitFor(() => {
    expect(globe.stage()).toBe('ready')
    expect(globe.settled()).toBe(true)
    expect(card('A')).not.toBeNull()
    expect(card('B')).not.toBeNull()
  }, { timeout: 10_000 })

  // Pan east so A leaves the left edge while B stays on screen -> focus moves from A to B.
  card('A')!.focus()
  expect(document.activeElement).toBe(card('A'))
  map.jumpTo({ center: [6, 0] })
  await vi.waitFor(() => expect(card('A')).toBeNull(), { timeout: 5_000 })
  expect(document.activeElement).toBe(card('B'))

  globe.destroy()
  container!.remove()

  // Zoomed in, B (Final) is alone on screen and shows as its score card; zooming out brings H1 and H2
  // onto the same tight viewport so B joins a card cluster -> focus moves to that cluster.
  const tight = openGlobe({ longitude: 0, latitude: 0, zoom: 7 }, { width: 120, height: 60 })
  tight.globe.show([
    { ...game('B', { longitude: 0, latitude: 0 }), status: 'Final' },
    { ...game('H1', { longitude: 2, latitude: 0 }), hot: true },
    { ...game('H2', { longitude: -2, latitude: 0 }), hot: true },
  ])
  await vi.waitFor(() => {
    expect(tight.globe.stage()).toBe('ready')
    expect(tight.globe.settled()).toBe(true)
    expect(card('B')).not.toBeNull()
    expect(card('B')!.closest('[data-in-card-cluster]')).toBeNull()
  }, { timeout: 10_000 })

  card('B')!.focus()
  expect(document.activeElement).toBe(card('B'))
  tight.map.jumpTo({ center: [0, 0], zoom: 1 })
  await vi.waitFor(() => {
    const cluster = tight.container.querySelector<HTMLButtonElement>('[data-marker-kind="cardCluster"]')
    expect(cluster).not.toBeNull()
    expect(document.activeElement).toBe(cluster)
  }, { timeout: 5_000 })
})

it('gives a lone small pin a focusable control and reveals its score card on Enter', async () => {
  // With cardCount='fewer' (20 on a wider screen) and 21 spaced games, the 21st (Final) shows as a small pin.
  const { globe, map, container } = openGlobe({ longitude: 0, latitude: 0, zoom: 3 }, { width: 800, height: 500 })
  globe.setDisplay(globeDisplay({ zoomSettings, cardCount: 'fewer' }))
  const games = Array.from({ length: 21 }, (_, index) => {
    const { lng: longitude, lat: latitude } = map.unproject([90 + (index % 7) * 100, 115 + Math.floor(index / 7) * 120])
    return {
      ...game(`G${index}`, { longitude, latitude }),
      status: (index === 20 ? 'Final' : index === 19 ? 'Upcoming' : 'Live') as Game['status'],
    }
  })
  globe.show(games)
  const pinButton = await vi.waitFor(() => {
    expect(globe.stage()).toBe('ready')
    const found = container.querySelector<HTMLButtonElement>('[data-marker-kind="smallPin"]')
    expect(found).not.toBeNull()
    return found!
  }, { timeout: 10_000 })

  expect(pinButton.getAttribute('aria-label')).toContain('Small pin')
  expect(pinButton.getAttribute('aria-label')).toContain('Home G20')

  // Focus the small pin and press Enter -> reveals G20's score card and moves focus onto it.
  pinButton.focus()
  await userEvent.keyboard('{Enter}')
  await vi.waitFor(() => {
    expect(globe.shownScoreCards().some(({ gameId }) => gameId === 'G20')).toBe(true)
    expect(document.activeElement).toBe(card('G20'))
  }, { timeout: 5_000 })
})

it('does not stop Orbit on Escape when no layer is open', async () => {
  const onOrbitChange = vi.fn()
  const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: 3 }, { onOrbitChange })
  globe.show([game('A'), game('B', { longitude: 40, latitude: 10 })])
  await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })

  globe.startOrbit()
  expect(onOrbitChange).toHaveBeenLastCalledWith(true)
  await userEvent.keyboard('{Escape}')
  expect(onOrbitChange).toHaveBeenLastCalledWith(true)
  globe.stopOrbit()
})

it('writes nothing to the markers on a frame where none of them changed', async () => {
  // Ten games at one spot: a card cluster alongside score cards, as in the card cluster test above.
  const { globe, container } = openGlobe({ longitude: 0, latitude: 0, zoom: 5 }, { width: 220, height: 110 })
  globe.show(Array.from({ length: 10 }, (_, i) => game(`G${i}`, { longitude: i * 0.02, latitude: 0 })))
  const cluster = await vi.waitFor(() => {
    expect(globe.stage()).toBe('ready')
    expect(globe.settled()).toBe(true)
    const found = container.querySelector<HTMLButtonElement>('[data-marker-kind="cardCluster"]')
    expect(found).not.toBeNull()
    return found!
  }, { timeout: 10_000 })
  cluster.focus()

  const writes: string[] = []
  const observer = new MutationObserver((records) => {
    for (const record of records) writes.push(`${record.attributeName} on ${(record.target as Element).className}`)
  })
  observer.observe(container, { subtree: true, attributeFilter: ['tabindex'] })
  observer.observe(container.querySelector('.globe-markers')!, { subtree: true, attributeFilter: ['aria-label', 'style'] })
  const cards = (globe as unknown as { cards: { sync(): void } }).cards
  cards.sync()
  cards.sync()
  await Promise.resolve()
  observer.disconnect()

  expect(writes).toEqual([])
  expect(document.activeElement).toBe(cluster)
  expect([...container.querySelectorAll('[tabindex="0"]')]).toEqual([cluster])
})
