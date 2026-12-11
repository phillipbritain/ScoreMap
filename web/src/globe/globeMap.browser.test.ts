import type { RendererMap } from './renderer/rendererMap'
import type { StyleSpecification } from './renderer/styleSpec'
import type { Feature, FeatureCollection, Point } from 'geojson'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { commands, userEvent } from 'vitest/browser'
import '../index.css'
import type { Game, GameStatus } from '../games/game'
import type { GameChangeKind } from '../games/gameChange'
import { noneJustHappened, recordJustHappened, type JustHappened } from '../games/justHappened'
import type { PlacedGame } from '../games/placedGames'
import { pinnedEvents, type PinnedEvents } from '../games/pinnedEvents'
import { gameColor } from '../settings/gameColor'
import { theme } from '../theme/tokens'
import type { Camera } from './camera'
import { cardJump } from './cardLayout'
import { cardMoveDuration } from './cardMoves'
import { cardClusterLayer, cardLayoutSource, selectedPinLayer, smallPinLayer } from './gameLayers'
import { cityLabelSettings } from './cityLabels'
import { globeDisplay, type GlobeDisplaySettings } from './globeDisplay'
import { GlobeMap, type LoadingStage } from './globeMap'
import { zoomStep } from './zoomGestures'
import { hotIndicatorImage } from './hotIndicator'
import { itUntilOurRendererFixes } from './testedRenderer'
import { isMapLibreMap } from './renderer/mapLibre'
import { trailLayerId, type TrailLayer, type TrailOnScreen } from './trailLayer'
import { isBehindGlobe } from './horizon'
import { cityNameSource, cityNameSourceSpec, type PlaceNames } from './placeNames'
import { dimmedColor } from './statusLook'
import { fieldOfView, fittedZoomSettings, zoomAtEquator, zoomSettings } from './zoomLevels'

// About one country on screen: a zoom the tests look closer at the cards from.
const countryZoom = 3

// Looking 50° west of 0°, 0°: a game at 0°, 0° is far from the center of the view, but on screen.
const awayFromGames = { longitude: -50, latitude: 0 }

/**
 * When set, every layout of the score cards nudges each card (and its trail) that many pixels the
 * other way from the last, so the cards never steady. A fraction of a pixel leaves the layout the map
 * draws (to the pixel) the same; a whole pixel changes it every frame.
 */
const layout = vi.hoisted(() => ({ shift: 0, layOuts: 0 }))
vi.mock('./cardLayout', async (importOriginal) => {
  const original = await importOriginal<typeof import('./cardLayout')>()
  return {
    ...original,
    cardLayout: (): import('./cardLayout').CardLayout => {
      const real = original.cardLayout()
      let sign = 1
      let nudge = 0
      return {
        ...real,
        layOut: (...args) => {
          // How many times the score cards were laid out, for counting the frames that lay them out.
          layout.layOuts++
          const changed = real.layOut(...args)
          if (!layout.shift) {
            nudge = 0
            return changed
          }
          sign = -sign
          nudge = sign * layout.shift
          return true
        },
        shows: (gameId) => {
          const showing = real.shows(gameId)
          if (showing.as !== 'card' || !nudge) return showing
          return {
            ...showing,
            offset: { ...showing.offset, dx: showing.offset.dx + nudge },
            trail: { ...showing.trail, x1: showing.trail.x1 + nudge },
          }
        },
      }
    },
  }
})

/** When set, the city list the globe asks for arrives only once this does (see loadCityList). */
const cities = vi.hoisted(() => ({ held: null as Promise<void> | null }))
vi.mock('./cityLabels', async (importOriginal) => {
  const original = await importOriginal<typeof import('./cityLabels')>()
  return {
    ...original,
    loadCityList: async () => {
      const list = await original.loadCityList()
      await cities.held
      return list
    },
  }
})

/**
 * A plain style with nothing to fetch: no map and no place names (the tests look for the clusters
 * themselves, not their counts). The place-name test adds a stand-in.
 */
const plainStyle: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#0b1526' } }],
}

interface GameAt {
  longitude?: number
  latitude?: number
  status?: GameStatus
  home?: string | null
  away?: string | null
  clock?: string | null
}

function game(id: string, { longitude = 0, latitude = 0, status = 'Live', home = '0', away = '0', clock = null }: GameAt = {}): PlacedGame {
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

/** A game whose venue lookup is pending, or found nothing: the server sends it with no position. */
function unplaced(id: string): Game {
  const placed = game(id)
  return { ...placed, venue: { ...placed.venue, latitude: null, longitude: null } }
}

const opened: GlobeMap[] = []
let container: HTMLElement

afterEach(() => {
  layout.shift = 0
  for (const globe of opened.splice(0)) globe.destroy()
  container?.remove()
})

// The app's zoom limits, but zooming out to 2, the whole globe, wherever the app's furthest out is set.
const testZoom = { ...zoomSettings, minZoom: Math.min(zoomSettings.minZoom, 2) }

/** Opens a globe on the page, 800 × 600 unless given a size, looking at the given place. */
function openGlobe(
  startCamera: Camera,
  {
    width = 800,
    height = 600,
    scoreCardPins,
    display: displayOverrides,
    style = plainStyle,
  }: {
    width?: number
    height?: number
    scoreCardPins?: PinnedEvents
    display?: Partial<GlobeDisplaySettings>
    style?: StyleSpecification
  } = {},
) {
  container = document.createElement('div')
  container.style.cssText = `position: relative; width: ${width}px; height: ${height}px`
  document.body.append(container)
  const onSelect = vi.fn<(gameId: string) => void>()
  const onCameraMove = vi.fn<(camera: Camera) => void>()
  const onStage = vi.fn<(stage: LoadingStage) => void>()
  const display = globeDisplay({ zoomSettings: testZoom, ...displayOverrides })
  const globe = new GlobeMap(container, { style, display, startCamera, onSelect, onCameraMove, onStage, scoreCardPins })
  opened.push(globe)
  // The renderer's own map, to see what it draws; the tests drive the globe only through GlobeMap.
  const map = (globe as unknown as { map: RendererMap }).map
  return { globe, map, display, onSelect, onCameraMove, onStage }
}

/**
 * What the map has drawn in a layer at a game's venue. Asked of a box around it: asked of no box or
 * the whole canvas, the globe projection leaves out circle layers.
 */
function drawnAt(map: RendererMap, layer: string, { venue }: PlacedGame) {
  // Nothing yet, until the style has loaded and the pins' layers are added.
  if (!map.getLayer(layer)) return []
  const { x, y } = map.project([venue.longitude, venue.latitude])
  return map.queryRenderedFeatures(
    [
      [x - 10, y - 10],
      [x + 10, y + 10],
    ],
    { layers: [layer] },
  )
}

/** Waits until the map has drawn these games' small pins in a layer. */
async function pinsDrawn(map: RendererMap, layer: string, ...games: PlacedGame[]) {
  await vi.waitFor(() => expect(games.every((game) => drawnAt(map, layer, game).length > 0)).toBe(true), {
    timeout: 10_000,
  })
}

const card = (gameId: string) => container.querySelector<HTMLElement>(`.score-card[data-game-id="${gameId}"]`)

async function cardShown(gameId: string) {
  await vi.waitFor(() => expect(card(gameId)).not.toBeNull(), { timeout: 10_000 })
  return card(gameId)!
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** What the map has been given to draw of the score cards' layout (see cardLayoutLayers): card clusters or footprints. */
async function laidOut(map: RendererMap, kind: 'cardCluster' | 'footprint') {
  const source = map.getSource(cardLayoutSource)
  if (!source) return []
  const { features } = (await source.getData()) as FeatureCollection
  return features.filter((feature) => feature.properties?.kind === kind)
}

/** The moved cards' trails the map draws, where they are on screen now (see trailLayer). */
function trailsDrawn(map: RendererMap): TrailOnScreen[] {
  // MapLibre wraps a custom layer in its own, the layer given as its implementation; ours gives back the layer itself.
  const layer = map.getLayer(trailLayerId) as unknown as ({ implementation?: TrailLayer } & Partial<TrailLayer>) | undefined
  return layer ? (layer.implementation ?? (layer as TrailLayer)).drawn() : []
}

/** Where on the map a card cluster is drawn, once there is one. */
async function cardClusterDrawn(map: RendererMap) {
  let at = { x: 0, y: 0 }
  await vi.waitFor(
    async () => {
      const [cardCluster] = (await laidOut(map, 'cardCluster')) as Feature<Point>[]
      expect(cardCluster).toBeDefined()
      const { x, y } = map.project(cardCluster.geometry.coordinates as [number, number])
      const drawn = map.queryRenderedFeatures(
        [
          [x - 10, y - 10],
          [x + 10, y + 10],
        ],
        { layers: [cardClusterLayer] },
      )
      expect(drawn).not.toEqual([])
      at = { x, y }
    },
    { timeout: 10_000 },
  )
  return at
}

// Small enough that a few dozen games' cards can't all find room.
const smallGlobe = { width: 400, height: 300 }

/** Where a game's venue is on the page. */
function venueOnPage(map: RendererMap, { venue }: PlacedGame) {
  const { x, y } = map.project([venue.longitude, venue.latitude])
  const { left, top } = container.getBoundingClientRect()
  return { x: left + x, y: top + y }
}

/** A event panel's box on the page, as the app's sits across the bottom of the globe. */
function panelAcrossBottom() {
  const { left, top, width, height } = container.getBoundingClientRect()
  return { left: left + 100, top: top + height - 140, right: left + width - 100, bottom: top + height - 12 }
}

/** How many pixels apart two positions on screen are. */
const offBy = (a: number, b: number) => Math.abs(a - b)

/** A computed CSS color's red, green, blue (0 to 255) and alpha (0 to 1), as rgb(…) or color(srgb …). */
function channels(color: string): [number, number, number, number] {
  const srgb = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)$/.exec(color)
  if (srgb) return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255, Number(srgb[4] ?? 1)]
  const rgb = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(color)
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), Number(rgb[4] ?? 1)]
  throw new Error(`Not a computed color: ${color}`)
}

const hexChannels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** Whether a color lies between two others, strictly, in each channel that differs (to within rounding). */
function between(color: string, from: string, to: string): boolean {
  const [a, b, c] = [channels(color), hexChannels(from), hexChannels(to)]
  const channelsBetween = [0, 1, 2].every((i) =>
    b[i] === c[i] ? Math.abs(a[i] - b[i]) < 1 : a[i] > Math.min(b[i], c[i]) + 0.5 && a[i] < Math.max(b[i], c[i]) - 0.5,
  )
  return channelsBetween && [0, 1, 2].some((i) => b[i] !== c[i])
}

it('draws on the renderer its test run is for', ({ task }) => {
  const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: 2 })
  // The run on our renderer (see vite.config.ts) is named for it; every other run is MapLibre's.
  const ours = task.file.projectName?.startsWith('browser-our-renderer') === true
  expect(isMapLibreMap(map)).toBe(!ours)
})

describe('score cards', () => {
  it('fades a Final game’s card by color into its fill, not by opacity', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    // Far enough apart that neither is moved aside.
    globe.show([game('L'), game('F', { longitude: 6, status: 'Final' })])
    const [live, final] = await Promise.all(['L', 'F'].map(cardShown))
    const { scoreCard: look, palette } = theme

    // Every card's fill as opaque as its glass's frost, whatever its status.
    const fillOpacity = look.frost
    for (const shown of [live, final]) {
      expect(getComputedStyle(shown).opacity, shown.dataset.gameId).toBe('1')
      expect(channels(getComputedStyle(shown).backgroundColor)[3], shown.dataset.gameId).toBeCloseTo(fillOpacity, 2)
    }
    expect(channels(getComputedStyle(live).color).slice(0, 3).map(Math.round)).toEqual(hexChannels(look.text))
    expect(between(getComputedStyle(final).color, look.text, look.fill)).toBe(true)
    expect(between(getComputedStyle(final).borderTopColor, palette.accent, look.fill)).toBe(true)
  })
})

describe('score cards coming in and going out', () => {
  const marker = (gameId: string) => card(gameId)?.parentElement ?? null

  /**
   * Whether the game's card is seen coming in at any time from now. Its class is there only for
   * cardComingDuration, which a poll on a busy machine can miss; a MutationObserver sees every change.
   */
  const watchComing = (gameId: string) => {
    let came = false
    const watching = new MutationObserver(() => {
      came ||= marker(gameId)?.classList.contains('score-card-coming') ?? false
    })
    watching.observe(container, { childList: true, subtree: true, attributeFilter: ['class'] })
    onTestFinished(() => watching.disconnect())
    return () => came
  }

  it('brings in the card of a game arriving on the board, but not those there when it opened', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    const aCame = watchComing('A')
    globe.show([game('A')])
    await cardShown('A')
    expect(aCame()).toBe(false)
    const bCame = watchComing('B')
    globe.show([game('A'), game('B', { longitude: 6 })])
    await cardShown('B')
    expect(bCame()).toBe(true)
    // Once in, it's left as it is.
    await vi.waitFor(() => expect(marker('B')!.classList.contains('score-card-coming')).toBe(false))
  })

  it('takes out the card of a game gone from the board, with its trail, holding no room in the layout meanwhile', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A'), game('B', { longitude: 6 })])
    await cardShown('B')
    await vi.waitFor(() => expect(trailsDrawn(map).map(({ gameId }) => gameId)).toContain('B'))
    globe.show([game('A')])
    expect(marker('B')!.classList.contains('score-card-going')).toBe(true)
    expect(globe.shownScoreCards().map(({ gameId }) => gameId)).toEqual(['A'])
    expect(trailsDrawn(map).find(({ gameId }) => gameId === 'B')!.opacity).toBeLessThanOrEqual(1)
    // Laid out without it while it's still going: only A's card keeps names out.
    expect(await laidOut(map, 'footprint')).toHaveLength(1)
    expect(card('B')).not.toBeNull()
    await vi.waitFor(() => expect(card('B')).toBeNull())
    expect(trailsDrawn(map).map(({ gameId }) => gameId)).toEqual(['A'])
  })

  it('brings a card back in when its game is shown again while it is going out', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A'), game('B', { longitude: 6 })])
    await cardShown('B')
    await vi.waitFor(() => expect(marker('B')!.classList.contains('score-card-coming')).toBe(false))
    const cameBack = watchComing('B')
    globe.show([game('A')])
    globe.show([game('A'), game('B', { longitude: 6 })])
    await vi.waitFor(() => expect(cameBack()).toBe(true))
    expect(container.querySelectorAll('.score-card[data-game-id="B"]')).toHaveLength(1)
  })
})

describe('shown score cards', () => {
  it('gives each card on the page with its game, named as its button is, where it is and its two rows', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom })
    globe.show([game('A', { home: '21', away: '17' })])
    const drawn = await cardShown('A')

    await vi.waitFor(() => expect(globe.shownScoreCards()).toHaveLength(1))
    const [shown] = globe.shownScoreCards()
    expect(shown.gameId).toBe('A')
    expect(shown.label).toBe(drawn.getAttribute('aria-label'))
    expect(shown.label).toContain('Buffalo Bills 17 vs Kansas City Chiefs 21')
    expect(shown.element).toBe(drawn)
    expect(shown.box.toJSON()).toEqual(drawn.getBoundingClientRect().toJSON())
    // Each starts with its team's mark, as these teams have no logo.
    expect(shown.rows.map((row) => row.textContent)).toEqual(['BBUF17', 'KKC21'])
  })

  it('leaves out the games counted in a card cluster, whose cards a viewer cannot see', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom }, smallGlobe)
    globe.show(Array.from({ length: 40 }, (_, i) => game(`V${i}`)))
    await cardClusterDrawn(map)

    await vi.waitFor(() => expect(globe.shownScoreCards().length).toBeGreaterThan(0))
    const shown = globe.shownScoreCards()
    expect(shown.length).toBeLessThan(40)
    for (const { element } of shown) expect(element.checkVisibility({ visibilityProperty: true })).toBe(true)
  })

  // Games some 25° from the center, as the US west coast is from the Midwest: in view zoomed all the
  // way out, with room for their cards, and under the card count.
  const farGames = () => [game('A'), game('EAST', { longitude: 23, latitude: 10 }), game('WEST', { longitude: -24, latitude: 8 })]

  it('gives a card to a game far from the center of the view, its venue on screen', async () => {
    const { globe } = openGlobe({ ...awayFromGames, zoom: 2 })
    globe.show([game('A')])
    await cardShown('A')

    await vi.waitFor(() => expect(globe.shownScoreCards().map((shown) => shown.gameId)).toEqual(['A']))
  })

  it('gives a card zoomed all the way out to every game on screen with room, not only those near the center', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: testZoom.minZoom })
    globe.show(farGames())

    await vi.waitFor(() => expect(globe.shownScoreCards().map((shown) => shown.gameId).sort()).toEqual(['A', 'EAST', 'WEST']), {
      timeout: 10_000,
    })
  })

  for (const phone of [
    { width: 390, height: 844 },
    { width: 390, height: 664 },
    { width: 844, height: 390 },
  ]) {
    it(`gives a card zoomed all the way out on a phone ${phone.width} × ${phone.height} to every game on screen with room`, async () => {
      const { globe, map, display } = openGlobe({ longitude: 0, latitude: 0, zoom: 0 }, phone)
      globe.setDisplay({ ...display, zoomSettings: fittedZoomSettings(zoomSettings, phone) })
      map.jumpTo({ zoom: 0 })
      globe.show(farGames())

      await vi.waitFor(() => expect(globe.shownScoreCards().map((shown) => shown.gameId).sort()).toEqual(['A', 'EAST', 'WEST']), {
        timeout: 10_000,
      })
    })
  }
})

describe('the furthest out', () => {
  it('is fitted to the field of view MapLibre draws the globe with', () => {
    const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: 3 })
    expect(map.getVerticalFieldOfView()).toBeCloseTo(fieldOfView)
  })
})

describe('selection', () => {
  it('selects a named score card with Enter and Space, including after a live update', async () => {
    const { globe, onSelect } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom })
    globe.show([game('A')])
    const button = await cardShown('A')
    expect(button.tagName).toBe('BUTTON')
    expect(button.getAttribute('aria-label')).toContain('Buffalo Bills')
    expect(button.getAttribute('aria-label')).toContain('Kansas City Chiefs')
    button.focus()
    await userEvent.keyboard('{Enter}')
    expect(onSelect).toHaveBeenLastCalledWith('A')
    globe.show([game('A', { home: '7' })])
    await vi.waitFor(() => expect(button.textContent).toContain('7'))
    expect(document.activeElement).toBe(button)
    await userEvent.keyboard(' ')
    expect(onSelect.mock.calls).toEqual([['A'], ['A']])
  })


  it('moves focus to the map when a focused card is removed or its venue goes out of view', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A')])
    const first = await cardShown('A')
    first.focus()
    globe.show([])
    await vi.waitFor(() => expect(card('A')).toBeNull())
    expect(document.activeElement).toBe(map.getCanvas())
    globe.show([game('B')])
    const second = await cardShown('B')
    second.focus()
    map.jumpTo({ center: [60, 0] })
    await vi.waitFor(() => expect(card('B')).toBeNull())
    expect(document.activeElement).toBe(map.getCanvas())
  })

  it("gives no score card to a game whose venue is off screen, but the selected game's", async () => {
    // A map 400 px wide: B's venue, 10° east, is off its right edge, A's in the middle.
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 }, { width: 400, height: 300 })
    globe.show([game('A'), game('B', { longitude: 10 })])
    await cardShown('A')
    expect(map.project([10, 0]).x).toBeGreaterThan(400)
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })
    expect(card('B')).toBeNull()

    globe.select('B')
    await cardShown('B')
    globe.select(null)
    await vi.waitFor(() => expect(card('B')).toBeNull())

    // Brought into view, it has its card.
    map.jumpTo({ center: [6, 0] })
    await cardShown('B')
  })

  it('highlights the selected game’s score card, zoomed in', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A'), game('B', { longitude: 2 })])
    const a = await cardShown('A')

    globe.select('A')
    expect(a.classList).toContain('score-card--selected')
    expect(card('B')!.classList).not.toContain('score-card--selected')

    globe.select(null)
    expect(container.querySelector('.score-card--selected')).toBeNull()
  })

  it('leaves a score card moved aside for its neighbors where it is when it is selected', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    // Close enough that some cards are moved aside, not so close that any is in a card cluster.
    globe.show(Array.from({ length: 4 }, (_, i) => game(`G${i}`, { longitude: i * 0.4, status: i === 0 ? 'Live' : 'Final' })))
    await vi.waitFor(() => expect(container.querySelector('[data-moved] .score-card')).not.toBeNull(), { timeout: 10_000 })
    const moved = container.querySelector<HTMLElement>('[data-moved] .score-card')!
    const before = JSON.stringify(moved.getBoundingClientRect())
    const placed = () => [...container.querySelectorAll('.score-card')].map((c) => JSON.stringify(c.getBoundingClientRect()))
    const everyCard = placed()

    globe.select(moved.dataset.gameId!)
    await pause(500)

    expect(JSON.stringify(moved.getBoundingClientRect())).toBe(before)
    expect(placed()).toEqual(everyCard)
  })

  it('leaves the globe where it is when the panel covers the selected score card’s venue', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    const a = game('A', { latitude: -8 })
    globe.show([a])
    await cardShown('A')
    const panel = panelAcrossBottom()
    expect(venueOnPage(map, a).y).toBeGreaterThan(panel.top)
    let moved = false
    map.on('movestart', () => (moved = true))

    globe.select('A', panel)
    await pause(500)

    expect(moved).toBe(false)
  })

  // easeTo with an offset ends at another zoom on our renderer (#622).
  itUntilOurRendererFixes(622)('centers a game picked from the list above the panel, the globe the same size', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: 2 })
    const a = game('A', { longitude: 30, latitude: 10 })
    globe.show([a])
    await cardShown('A')
    const panel = panelAcrossBottom()

    const moved = new Promise((resolve) => map.once('moveend', resolve))
    globe.select('A', panel, 'center')
    await moved

    const page = container.getBoundingClientRect()
    expect(offBy(venueOnPage(map, a).y, (page.top + panel.top) / 2)).toBeLessThan(2)
    // Picked, its card shows wherever it lands.
    await cardShown('A')
    expect(offBy(venueOnPage(map, a).x, page.left + page.width / 2)).toBeLessThan(2)
    expect(zoomAtEquator({ zoom: map.getZoom(), latitude: map.getCenter().lat })).toBeCloseTo(2)
    await cardShown('A')
  })

  // easeTo with an offset ends at another zoom on our renderer (#622).
  itUntilOurRendererFixes(622)('centers a game far from the equator above the panel, the globe the same size', async () => {
    // Zoomed in far enough that turning south stays clear of the furthest out.
    const { globe, map } = openGlobe({ longitude: 0, latitude: 30, zoom: countryZoom })
    const sizeBefore = zoomAtEquator({ zoom: countryZoom, latitude: 30 })
    const a = game('A', { longitude: 10, latitude: 55 })
    globe.show([a])
    await cardShown('A')
    const panel = panelAcrossBottom()

    const moved = new Promise((resolve) => map.once('moveend', resolve))
    globe.select('A', panel, 'center')
    await moved

    // The view's center is south of the game, where MapLibre's zoom keeps the globe the size it was,
    // near enough: the center's latitude is worked out before the move (see centerLatitude).
    expect(map.getCenter().lat).toBeLessThan(55)
    expect(Math.abs(zoomAtEquator({ zoom: map.getZoom(), latitude: map.getCenter().lat }) - sizeBefore)).toBeLessThan(0.05)
    await cardShown('A')
  })

  it('keeps the zoom for a game picked from the list when zoomed in', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    const a = game('A', { longitude: 3, latitude: 1 })
    globe.show([a])
    await cardShown('A')

    const moved = new Promise((resolve) => map.once('moveend', resolve))
    globe.select('A', null, 'center')
    await moved

    expect(map.getCenter().lng).toBeCloseTo(3)
    expect(map.getZoom()).toBeCloseTo(countryZoom + 1)
  })

  it('centers the game already selected when it is picked from the list again', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: 2 })
    const a = game('A', { longitude: 30, latitude: 10 })
    globe.show([a])
    await cardShown('A')
    globe.select('A')
    await pause(500)
    expect(map.getCenter().lng).toBeCloseTo(0)

    const moved = new Promise((resolve) => map.once('moveend', resolve))
    globe.select('A', null, 'center')
    await moved

    expect(map.getCenter().lng).toBeCloseTo(30)
    expect(map.getCenter().lat).toBeCloseTo(10)
  })
})

describe('camera movement lifetime', () => {
  const crowdedGames = () => [
    game('NE', { longitude: 0.5, latitude: 0.5 }),
    game('SW', { longitude: -0.5, latitude: -0.5 }),
    ...Array.from({ length: 40 }, (_, i) => game(`V${i}`)),
  ]

  // easeTo with an offset ends at another zoom on our renderer (#622).
  itUntilOurRendererFixes(622)('opens a list pick before turning to center it with the rendered panel at the same zoom, and centers a repeated pick', async () => {
    const { globe, map, onSelect } = openGlobe({ longitude: 0, latitude: 0, zoom: 2 })
    const a = game('A', { longitude: 30, latitude: 10 })
    globe.show([a])
    await cardShown('A')

    globe.pickGame('A', null)
    expect(onSelect).toHaveBeenCalledWith('A')
    expect(map.isMoving()).toBe(false)
    // The same notification as Globe's effect, after React has opened the panel.
    const panel = panelAcrossBottom()
    globe.select('A', panel)
    await new Promise((resolve) => map.once('idle', resolve))
    const page = container.getBoundingClientRect()
    expect(offBy(venueOnPage(map, a).y, (page.top + panel.top) / 2)).toBeLessThan(2)
    expect(map.getZoom()).toBeCloseTo(2)
    map.jumpTo({ center: [0, 0] })

    globe.pickGame('A', panel)
    await new Promise((resolve) => map.once('idle', resolve))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(offBy(venueOnPage(map, a).y, (page.top + panel.top) / 2)).toBeLessThan(2)
  })

  it('zooms in on a list pick in a card cluster, in one move, until its pin shows apart', async () => {
    const { globe, map, display } = openGlobe({ longitude: 0, latitude: 0, zoom: 2 })
    // Split view: no score cards, so only pins that would overlap gather.
    globe.setDisplay({ ...display, cardEvents: [] })
    globe.show([game('A'), game('B', { longitude: 0.3 })])
    await cardClusterDrawn(map)
    let moves = 0
    map.on('movestart', () => moves++)

    globe.pickGame('A', null)
    globe.select('A', null)

    await vi.waitFor(async () => {
      expect(map.isMoving()).toBe(false)
      expect(await laidOut(map, 'cardCluster')).toEqual([])
    }, { timeout: 15_000 })
    expect(map.getZoom()).toBeGreaterThan(2.5)
    expect(map.getCenter().lng).toBeCloseTo(0)
    expect(moves).toBe(1)
  })

  it('retires the earlier move when another game is picked during an ease', async () => {
    // A little off the crowded games, so centering them moves the camera.
    const { globe, map } = openGlobe({ longitude: -10, latitude: 0, zoom: 2 }, smallGlobe)
    const b = game('B', { longitude: -20 })
    globe.show([...crowdedGames(), b])
    await cardClusterDrawn(map)

    globe.select('V0', null, 'center')
    expect(map.isMoving()).toBe(true)
    globe.select('B', null, 'center')
    await new Promise((resolve) => map.once('idle', resolve))

    expect(map.getCenter().lng).toBeCloseTo(-20)
    expect(map.getCenter().lat).toBeCloseTo(0)
    expect(map.getZoom()).toBeCloseTo(2)
    await cardShown('B')
  })

  it('leaves the viewer where they move during a selected-game ease, even at its intended zoom', async () => {
    const { globe, map } = openGlobe({ longitude: -10, latitude: 0, zoom: 2 }, smallGlobe)
    globe.show(crowdedGames())
    await cardClusterDrawn(map)

    globe.select('V0', null, 'center')
    expect(map.isMoving()).toBe(true)
    // A pan away at the same zoom must retire the retry, not recenter the selected game on idle.
    map.jumpTo({ center: [20, 0], zoom: 2 })
    await new Promise((resolve) => map.once('idle', resolve))

    expect(map.getCenter().lng).toBeCloseTo(20)
    expect(map.getZoom()).toBeCloseTo(2)
  })

  it('retires a pending retry when the zoom limit changes during the move', async () => {
    const { globe, map, display } = openGlobe({ longitude: -10, latitude: 0, zoom: 2 }, smallGlobe)
    globe.show(crowdedGames())
    await cardClusterDrawn(map)
    const starts = vi.fn()
    map.on('movestart', starts)

    globe.select('V0', null, 'center')
    expect(map.isMoving()).toBe(true)
    globe.setDisplay({ ...display, zoomSettings: { ...testZoom, maxZoom: 2.5 } })
    await new Promise((resolve) => map.once('idle', resolve))

    expect(map.getMaxZoom()).toBe(2.5)
    expect(map.getZoom()).toBeCloseTo(2)
    expect(starts).toHaveBeenCalledTimes(1)
  })

})

describe('games not placed yet', () => {
  // Where the server used to put a game before its venue was placed.
  const nullIsland = game('NULL ISLAND')

  it('draws nothing for a game not placed yet, then its card at its venue once it is placed', async () => {
    const { globe, map } = openGlobe({ ...awayFromGames, zoom: 2 })
    const b = game('B', { longitude: 0, latitude: 20 })
    globe.show([unplaced('A'), b])
    await cardShown('B')

    expect(card('A')).toBeNull()
    for (const layer of [smallPinLayer, cardClusterLayer]) expect(drawnAt(map, layer, nullIsland)).toEqual([])

    const a = game('A', { longitude: 0, latitude: -20 })
    globe.show([a, b])

    await cardShown('A')
    for (const layer of [smallPinLayer, cardClusterLayer]) expect(drawnAt(map, layer, nullIsland)).toEqual([])
  })

  it('gives a game not placed yet no score card, then gives it one once it is placed', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([unplaced('A'), game('B', { longitude: 2 })])
    await cardShown('B')
    await pause(300)

    expect(card('A')).toBeNull()

    globe.show([game('A', { longitude: -2 }), game('B', { longitude: 2 })])
    await cardShown('A')
  })

  it('leaves the globe where it is when a game not placed yet is selected, even once it is placed under the panel', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 30, zoom: 2 })
    // Under the panel, as 0°, 0° is too.
    const a = game('A', { latitude: -5 })
    globe.show([unplaced('A')])

    globe.select('A', panelAcrossBottom())
    await pause(500)
    expect(map.getCenter().lng).toBeCloseTo(0)
    expect(map.getCenter().lat).toBeCloseTo(30)

    globe.show([a])
    await cardShown('A')
    await pause(500)
    expect(map.getCenter().lng).toBeCloseTo(0)
    expect(map.getCenter().lat).toBeCloseTo(30)
  })
})

describe('zoom gestures', () => {
  it('zooms in when the viewer double-clicks the globe', async () => {
    const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom })
    await new Promise((resolve) => map.once('load', resolve))

    await userEvent.dblClick(map.getCanvas(), { position: { x: 400, y: 300 } })

    await vi.waitFor(() => expect(map.getZoom()).toBeCloseTo(countryZoom + zoomStep))
  })

  it('zooms in and out a whole zoom step from the rail', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom })
    await new Promise((resolve) => map.once('load', resolve))

    globe.zoomIn()
    await vi.waitFor(() => expect(map.getZoom()).toBeCloseTo(countryZoom + zoomStep))
    globe.zoomOut()
    await vi.waitFor(() => expect(map.getZoom()).toBeCloseTo(countryZoom))
  })

  it('ignores a double-click that spans more than 12 pixels', async () => {
    const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom })
    await new Promise((resolve) => map.once('load', resolve))
    const canvas = map.getCanvas()
    const { left, top } = canvas.getBoundingClientRect()
    const fire = (type: string, x: number) =>
      canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: left + x, clientY: top + 300, button: 0 }))
    fire('click', 400)
    fire('click', 420)
    fire('dblclick', 420)

    expect(map.isZooming()).toBe(false)
    expect(map.getZoom()).toBe(countryZoom)
  })

  it('zooms in when the viewer double-taps the globe', async () => {
    const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom })
    await new Promise((resolve) => map.once('load', resolve))
    const canvas = map.getCanvas()
    const { left, top } = canvas.getBoundingClientRect()
    const tap = (x: number) => {
      const touch = new Touch({ identifier: 0, target: canvas, clientX: left + x, clientY: top + 300 })
      canvas.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [touch], changedTouches: [touch] }))
      canvas.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, changedTouches: [touch] }))
    }
    tap(400)
    tap(420)
    expect(map.isZooming()).toBe(false)
    expect(map.getZoom()).toBe(countryZoom)

    tap(430)
    await vi.waitFor(() => expect(map.getZoom()).toBeCloseTo(countryZoom + zoomStep))
  })

  it('zooms out when the viewer double-clicks the globe with Shift held', async () => {
    const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + zoomStep })
    await new Promise((resolve) => map.once('load', resolve))

    const canvas = map.getCanvas()
    const { left, top } = canvas.getBoundingClientRect()
    for (const type of ['click', 'click', 'dblclick'])
      canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: left + 400, clientY: top + 300, button: 0, shiftKey: true }))

    await vi.waitFor(() => expect(map.getZoom()).toBeCloseTo(countryZoom))
  })

  it('zooms out when the viewer taps the globe with two fingers', async () => {
    const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + zoomStep })
    await new Promise((resolve) => map.once('load', resolve))
    const canvas = map.getCanvas()
    const { left, top } = canvas.getBoundingClientRect()
    const touches = [350, 450].map((x, identifier) => new Touch({ identifier, target: canvas, clientX: left + x, clientY: top + 300 }))
    canvas.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches, changedTouches: touches }))
    canvas.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, changedTouches: touches }))

    await vi.waitFor(() => expect(map.getZoom()).toBeCloseTo(countryZoom))
  })

  it('zooms out on two nearby right-clicks and ignores a single right-click', async () => {
    const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + zoomStep })
    await new Promise((resolve) => map.once('load', resolve))
    const canvas = map.getCanvas()
    const position = { x: 400, y: 300 }

    await userEvent.click(canvas, { button: 'right', position })
    expect(map.isZooming()).toBe(false)
    expect(map.getZoom()).toBe(countryZoom + zoomStep)
    await userEvent.dblClick(canvas, { button: 'right', position: { x: 500, y: 300 } })

    await vi.waitFor(() => expect(map.getZoom()).toBeCloseTo(countryZoom))
  })
})

describe('revealing score cards', () => {
  it('reveals games from a card cluster at the current camera without opening a panel', async () => {
    const { globe, map, onSelect } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom }, smallGlobe)
    // A grid of games a tenth of a degree apart: far too close for their cards to fit at countryZoom.
    const games = Array.from({ length: 36 }, (_, i) =>
      game(`G${i}`, { longitude: (i % 6) * 0.1, latitude: Math.floor(i / 6) * 0.1 }),
    )
    globe.show(games)
    const cardCluster = await cardClusterDrawn(map)
    const before = new Set(globe.shownScoreCards().map(({ gameId }) => gameId))

    await userEvent.click(map.getCanvas(), { position: cardCluster })

    await vi.waitFor(() => expect(globe.shownScoreCards().some(({ gameId }) => !before.has(gameId))).toBe(true))
    expect(map.getCenter().toArray()).toEqual([0, 0])
    expect(map.getZoom()).toBe(countryZoom)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('reveals a small pin in place of the lowest-priority visible card when the count is full', async () => {
    const { globe, map, display, onSelect } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom })
    globe.setDisplay({ ...display, cardCount: 'fewer' })
    const games = Array.from({ length: 21 }, (_, index) => {
      const { lng: longitude, lat: latitude } = map.unproject([90 + (index % 7) * 100, 115 + Math.floor(index / 7) * 120])
      return game(`G${index}`, { longitude, latitude, status: index === 20 ? 'Final' : index === 19 ? 'Upcoming' : 'Live' })
    })
    globe.show(games)
    await pinsDrawn(map, smallPinLayer, games[20])
    const visible = () => globe.shownScoreCards().map(({ gameId }) => gameId)
    expect(visible()).toHaveLength(20)
    expect(visible()).toContain('G19')
    const { x, y } = map.project([games[20].venue.longitude, games[20].venue.latitude])

    await userEvent.click(map.getCanvas(), { position: { x, y } })

    await vi.waitFor(() => expect(visible()).toContain('G20'))
    expect(visible()).toHaveLength(20)
    expect(visible()).not.toContain('G19')
    expect(map.getZoom()).toBe(countryZoom)
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('score cards', () => {
  it('pins a card from its context menu without selecting the game and cleans up with the globe', async () => {
    const pins = pinnedEvents()
    const { globe, onSelect } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom }, { scoreCardPins: pins })
    globe.show([game('A')])
    const scoreCard = await cardShown('A')
    scoreCard.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    const action = document.querySelector<HTMLButtonElement>('.card-pin-menu__action')!
    expect(action.textContent).toBe('Pin Card')
    await userEvent.click(action)

    expect(pins.games()).toEqual(['A'])
    expect(scoreCard.hasAttribute('data-pinned')).toBe(true)
    expect(onSelect).not.toHaveBeenCalled()
    globe.destroy()
    expect(document.querySelector('.card-pin-menu')).toBeNull()
  })

  it('shows each change to a game straight away, however often games change', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A', { clock: '15:00' })])
    await cardShown('A')

    // Changes coming faster than the map draws mustn't hold cards back.
    for (let second = 59; second >= 40; second--) {
      const clock = `14:${second}`
      globe.show([game('A', { clock })])
      expect(card('A')!.textContent).toContain(clock)
      await pause(20)
    }
  })

  // Looking at 0°, 0° at countryZoom, the horizon is about 65° away: a game 100° east is behind the
  // globe, yet on screen, about where one 37° east is.
  it('shows no card for a game on the far side of the globe', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom })
    globe.show([game('NEAR'), game('FAR', { longitude: 100 })])
    await cardShown('NEAR')
    await pause(500)

    expect(card('FAR')).toBeNull()
  })

  it('does not move a card aside for a game on the far side', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom })
    const near = game('NEAR', { longitude: 37 })
    const far = game('FAR', { longitude: 100 })
    globe.show([near, far])
    const nearCard = await cardShown('NEAR')
    await pause(500)
    // The test only means something while the far game would sit under the near one's card.
    const [a, b] = [near, far].map(({ venue }) => map.project([venue.longitude, venue.latitude]))
    expect(Math.abs(a.x - b.x)).toBeLessThan(20)

    expect(nearCard.parentElement!.hasAttribute('data-moved')).toBe(false)
    expect(await laidOut(map, 'cardCluster')).toEqual([])
    // Only the near card's own trail, down to its venue.
    expect(trailsDrawn(map)).toHaveLength(1)
  })

  it('has the map draw a trail from a card to its venue, and a ringed point on the venue', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    const a = game('A')
    globe.show([a])

    await vi.waitFor(() => expect(trailsDrawn(map)).not.toEqual([]), { timeout: 10_000 })
    const [trail] = trailsDrawn(map)
    const venue = map.project([0, 0])
    expect(Math.hypot(trail.to.x - venue.x, trail.to.y - venue.y)).toBeLessThan(0.5)
    expect(trail.dot).toBe(true)
  })

  it('has the trails of cards at one venue meet at a venue cluster there', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    const [a, b] = [game('A'), game('B')]
    globe.show([a, b])

    await vi.waitFor(() => expect(drawnAt(map, 'venue-clusters', a)).not.toEqual([]), { timeout: 10_000 })
    expect(trailsDrawn(map).map(({ dot }) => dot)).toEqual([false, false])
  })
})

// Big enough to show the whole globe at countryZoom, about 440 pixels from its center to its rim.
const wideGlobe = { width: 1000, height: 740 }

describe('score cards across the view', () => {
  it('gives a game far from the center of the view its score card, as one near it, its venue on screen', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom }, wideGlobe)
    // About 44° from 0°, 0°, on screen in a wide globe.
    globe.show([game('INNER', { longitude: 20 }), game('OUTER', { longitude: 38, latitude: 25 })])

    await cardShown('INNER')
    await cardShown('OUTER')
  })
})

describe('loading stage', () => {
  it('is waiting for games until it is given some, however long it has been open', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    expect(globe.stage()).toBe('waitingForGames')

    await new Promise((resolve) => map.once('idle', resolve))
    globe.show(null)
    await pause(300)
    expect(globe.stage()).toBe('waitingForGames')
  })

  it('is drawing the games it is given until it settles, then ready', async () => {
    const { globe, onStage } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    let settledAtReady: boolean | undefined
    // Ready is permanent, but a later render can make the globe unsettled again.
    onStage.mockImplementation((stage) => {
      if (stage === 'ready') settledAtReady ??= globe.settled()
    })

    const crowd = ['A', 'B', 'C', 'D'].map((id, i) => game(id, { longitude: i * 0.3 }))
    globe.show(crowd)
    expect(globe.stage()).toBe('drawing')
    expect(globe.settled()).toBe(false)

    await vi.waitFor(() => expect(onStage).toHaveBeenCalledWith('ready'), { timeout: 10_000 })
    expect(settledAtReady).toBe(true)
    expect(container.querySelectorAll('.score-card')).toHaveLength(crowd.length)
  })

  it('is not ready until the city list has arrived, as score cards are laid out around the names', async () => {
    let arrive!: () => void
    cities.held = new Promise((resolve) => (arrive = resolve))
    onTestFinished(() => void (cities.held = null))
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A')])
    await cardShown('A')
    // The map may have gone idle already, drawing nothing more: a frame asked for brings idle again.
    const idle = new Promise((resolve) => map.once('idle', resolve))
    map.triggerRepaint()
    await idle
    await pause(300)
    expect(globe.stage()).toBe('drawing')

    arrive()
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
    expect((globe as unknown as { names: PlaceNames }).names.hasCities()).toBe(true)
  })

  it('tells its owner each time its stage moves on, without being asked', async () => {
    const { globe, map, onStage } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    await new Promise((resolve) => map.once('idle', resolve))
    globe.show(null)
    expect(onStage).not.toHaveBeenCalled()

    globe.show([game('A'), game('B', { longitude: 0.3 })])
    expect(onStage.mock.calls).toEqual([['drawing']])
    await vi.waitFor(() => expect(onStage).toHaveBeenLastCalledWith('ready'), { timeout: 10_000 })

    map.easeTo({ center: [10, 5], duration: 300 })
    globe.show([game('A', { home: '7' })])
    globe.show(null)
    globe.show([game('A')])
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })
    expect(onStage.mock.calls).toEqual([['drawing'], ['ready']])
  })

  it('becomes ready given no games at all', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: 2 })
    globe.show([])
    expect(globe.stage()).toBe('drawing')

    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
  })

  it('becomes ready once its score cards stop trying to settle, though their layout never steadies', async () => {
    layout.shift = 0.25
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A'), game('B', { longitude: 0.3 })])

    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
    expect(container.querySelectorAll('.score-card')).toHaveLength(2)
    expect(globe.cardsSteady()).toBe(false)
    expect(globe.settled()).toBe(false)
  })

  it('becomes ready and stops drawing once its score cards stop trying to settle, though they jump a pixel every frame', async () => {
    layout.shift = 1
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A'), game('B', { longitude: 0.3 })])

    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
    expect(container.querySelectorAll('.score-card')).toHaveLength(2)
    expect(globe.settled()).toBe(false)
    // The map may draw a frame or two more, for card layout tiles it was still loading: when reloads
    // of a tile overlap, MapLibre counts it loaded once the first ends, and goes idle before the
    // last. Then it draws nothing more, as nothing asks it to.
    await vi.waitFor(
      async () => {
        const drawn = vi.fn()
        map.on('render', drawn)
        await pause(500)
        map.off('render', drawn)
        expect(drawn).not.toHaveBeenCalled()
      },
      { timeout: 5_000 },
    )
  })

  it('keeps every trail on its card through a long pan after its score cards give up settling', async () => {
    layout.shift = 1
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    // Close enough together that their cards have to move aside for each other, with trails.
    globe.show(['A', 'B', 'C', 'D'].map((id, i) => game(id, { longitude: i * 0.3 })))
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })

    // How far each trail's end at its card is from the nearest moved card's edge, in pixels.
    const trailsOffCards = async () => {
      const page = map.getContainer().getBoundingClientRect()
      const cards = [...container.querySelectorAll<HTMLElement>(':not([data-in-card-cluster]) > .score-card')].map((element) =>
        element.getBoundingClientRect(),
      )
      const trails = trailsDrawn(map)
      expect(trails).not.toEqual([])
      return trails.map(({ from: { x, y } }) => {
        const [px, py] = [page.x + x, page.y + y]
        return Math.min(
          ...cards.map(({ left, right, top, bottom }) => {
            const outside = Math.hypot(Math.max(left - px, 0, px - right), Math.max(top - py, 0, py - bottom))
            return outside > 0 ? outside : Math.min(px - left, right - px, py - top, bottom - py)
          }),
        )
      })
    }
    for (const off of await trailsOffCards()) expect(off).toBeLessThan(1)

    // Whether the map has gone idle since the camera last moved.
    let idleSinceMoving = false
    map.on('move', () => (idleSinceMoving = false))
    map.on('idle', () => (idleSinceMoving = true))
    // Over a pole on the glow's edge, as the glow test's is.
    map.easeTo({ center: [12, 8], duration: 2000 })
    await vi.waitFor(() => expect(!map.isMoving() && idleSinceMoving).toBe(true), { timeout: 10_000 })
    expect(globe.settled()).toBe(false)
    for (const off of await trailsOffCards()) expect(off).toBeLessThan(1)
  })

  it('takes no keyboard input until it is ready, then takes it', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: 3 })
    await new Promise((resolve) => map.once('idle', resolve))
    map.getCanvas().focus()

    await userEvent.keyboard('{ArrowRight}+')
    await pause(500)
    expect(map.getCenter().lng).toBe(0)
    expect(map.getZoom()).toBe(3)

    globe.show([game('A')])
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
    map.getCanvas().focus()
    await userEvent.keyboard('+')
    await vi.waitFor(() => expect(map.getZoom()).toBeGreaterThan(3), { timeout: 5_000 })
  })

  it('stays ready through a pan, a change of games and a fresh snapshot', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A'), game('B', { longitude: 0.3 })])
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })

    // Its stage in every frame from here on.
    const stages = new Set<string>()
    const record = () => stages.add(globe.stage())
    map.on('render', record)

    map.easeTo({ center: [10, 5], duration: 300 })
    expect(globe.stage()).toBe('ready')
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })

    globe.show([game('A', { home: '7' }), game('B', { longitude: 0.3 }), game('C', { longitude: 10, latitude: 5 })])
    expect(globe.settled()).toBe(false)
    expect(globe.stage()).toBe('ready')
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })

    // A fresh snapshot, as after a reconnection: no games yet, then the games again.
    globe.show(null)
    globe.show([game('D', { longitude: 10, latitude: 5 })])
    expect(globe.stage()).toBe('ready')
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })

    map.off('render', record)
    expect([...stages]).toEqual(['ready'])
  })
})

describe('settling', () => {
  /** Each score card on the page, by game, and where it is. */
  const cardsOnPage = () =>
    [...container.querySelectorAll<HTMLElement>('.score-card')]
      .map((element) => {
        const { x, y } = element.getBoundingClientRect()
        return `${element.dataset.gameId} at ${Math.round(x)}, ${Math.round(y)}`
      })
      .sort()

  // Close enough together that their cards have to move aside for each other, which takes frames.
  const crowd = ['A', 'B', 'C', 'D'].map((id, i) => game(id, { longitude: i * 0.3 }))

  it('settles once the games it was shown have their score cards, each where it stays', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show(crowd)
    expect(globe.settled()).toBe(false)

    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
    expect(globe.settled()).toBe(true)
    const settled = cardsOnPage()
    expect(settled).toHaveLength(crowd.length)
    await pause(500)
    expect(cardsOnPage()).toEqual(settled)
    expect(globe.settled()).toBe(true)
  })

  it('settles however many frames the map draws for other reasons as the cards are laid out', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    // More frames than a layout gets to settle in, drawn as the map draws them for other reasons: the
    // card layout source given new data on each frame the cards move doesn't hold back their settling.
    const otherFrames = 90
    let framesAsked = 0
    const askForFrame = () => {
      map.triggerRepaint()
      if (++framesAsked < otherFrames) requestAnimationFrame(askForFrame)
    }
    globe.show(crowd)
    requestAnimationFrame(askForFrame)

    await vi.waitFor(() => expect(framesAsked).toBe(otherFrames), { timeout: 10_000 })
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })
    expect(cardsOnPage()).toHaveLength(crowd.length)
  })

  it('becomes ready with every score card and trail landed, and the card layout loaded', async () => {
    const { globe, map, onStage } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    let atReady: { cards: string[]; trails: string[]; layoutLoaded: boolean } | undefined
    onStage.mockImplementation((stage) => {
      if (stage === 'ready') atReady ??= { cards: cardsOnPage(), trails: trailsDrawn(map).map(({ gameId }) => gameId), layoutLoaded: map.isSourceLoaded(cardLayoutSource) }
    })
    globe.show(crowd)

    await vi.waitFor(() => expect(atReady).toBeDefined(), { timeout: 10_000 })
    expect(atReady!.cards).toHaveLength(crowd.length)
    expect(atReady!.trails).not.toEqual([])
    expect(atReady!.layoutLoaded).toBe(true)
    await pause(500)
    expect(cardsOnPage()).toEqual(atReady!.cards)
    expect(trailsDrawn(map).map(({ gameId }) => gameId)).toEqual(atReady!.trails)
  })

  it('is unsettled by a change of games until the change has been shown and has settled', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show(crowd.slice(0, 2))
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })

    globe.show(crowd)
    expect(globe.settled()).toBe(false)

    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })
    expect(cardsOnPage()).toHaveLength(crowd.length)
  })

  it('keeps cards from jumping as they settle after the globe stops panning across a crowd', async () => {
    const { globe, map } = openGlobe({ longitude: 14, latitude: 0, zoom: countryZoom + 1 })
    // Fifty venues packed in a spiral, far too close for their cards to sit over them.
    const statuses: GameStatus[] = ['Live', 'Upcoming', 'Final']
    const games = new Map(
      Array.from({ length: 50 }, (_, i) => {
        const r = 0.15 * Math.sqrt(i)
        const angle = i * 2.39996
        const id = `G${String(i).padStart(2, '0')}`
        return [id, game(id, { longitude: r * Math.cos(angle), latitude: r * Math.sin(angle), status: statuses[i % 3] })]
      }),
    )
    globe.show([...games.values()])
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })

    // Where each card is from its venue, by game, leaving out those in a card cluster.
    type Frame = Map<string, { dx: number; dy: number }>
    const cardsFromVenues = (layoutOnly = false): Frame =>
      new Map(
        [...container.querySelectorAll<HTMLElement>('.score-card')]
          .filter((element) => !element.parentElement!.hasAttribute('data-in-card-cluster'))
          .map((element) => {
            const gameId = element.dataset.gameId!
            const { x, y } = (layoutOnly ? element.parentElement! : element).getBoundingClientRect()
            const venue = venueOnPage(map, games.get(gameId)!)
            return [gameId, { dx: x - venue.x, dy: y - venue.y }]
          }),
      )
    // The games whose cards jumped from one frame to the next: the same cap as cardLayout's "keeps
    // cards anchored as the globe pans across a crowd of venues".
    const jumped = (was: Frame, now: Frame) =>
      [...now].flatMap(([gameId, { dx, dy }]) => {
        const before = was.get(gameId)
        return before && Math.hypot(dx - before.dx, dy - before.dy) > cardJump ? [gameId] : []
      })

    // Panned a step a frame, as a drag pans it (about 6 px), bringing the crowd in from the left edge
    // to near the middle, and on until a frame changes the layout: so the cards are still settling as
    // it stops.
    let longitude = 14
    while (longitude > 3 || (globe.cardsSteady() && longitude > -3)) {
      longitude -= 0.25
      map.jumpTo({ center: [longitude, 0] })
      await new Promise((resolve) => map.once('render', resolve))
    }
    expect(globe.cardsSteady(), 'the pan stopped as the cards settled').toBe(false)
    // A glide started on the pan's last frame may finish, but must not start again. Measure the
    // marker's layout position separately: render events can be 16 ms or 33 ms apart, so even one
    // smooth glide can cross the jump threshold, fall below it, then cross it again.
    const glidesOnPage = () =>
      new Map(
        [...container.querySelectorAll<HTMLElement>('.score-card')]
          .filter((element) => !element.parentElement!.hasAttribute('data-in-card-cluster'))
          .map((element) => [
            element.dataset.gameId!,
            element.getAnimations().filter((animation) =>
              animation.effect instanceof KeyframeEffect && animation.effect.getKeyframes().some((frame) => frame.translate !== undefined),
            ),
          ]),
      )
    const frames = [cardsFromVenues(true)]
    const glides = [glidesOnPage()]
    const record = () => {
      frames.push(cardsFromVenues(true))
      glides.push(glidesOnPage())
    }
    map.on('render', record)
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })
    map.off('render', record)

    frames.slice(1).forEach((now, i) => {
      expect(jumped(frames[i], now), `layout jumps in frame ${i + 1}`).toEqual([])
      for (const [gameId, animations] of glides[i + 1]) {
        const before = glides[i].get(gameId)
        if (before) expect(animations.filter((animation) => !before.includes(animation)), `${gameId} started another glide in frame ${i + 1}`).toEqual([])
      }
    })

    // Any glide over, the cards stay where they are.
    await pause(cardMoveDuration)
    const settled = cardsFromVenues()
    expect(settled.size).toBeGreaterThan(0)
    await pause(500)
    expect(cardsFromVenues()).toEqual(settled)
  })
})

describe('place names', () => {
  // The test style has no place names, so a layer of plain squares stands in for them: MapLibre
  // places both the same way. Unlike the other tests, this one adds to the map itself, as GlobeMap
  // has no place names of its own to show here.
  it('stops writing a name the moment the globe turns it over the horizon', async () => {
    const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: 2.5 })
    const standIn = 'place-name-stand-in'
    const place: [number, number] = [50, 0]
    await new Promise((resolve) => map.once('load', resolve))
    map.addImage(standIn, { width: 8, height: 8, data: new Uint8Array(8 * 8 * 4).fill(255) })
    map.addSource(standIn, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: place } } })
    map.addLayer({ id: standIn, type: 'symbol', source: standIn, layout: { 'icon-image': standIn } })
    const written = () => map.queryRenderedFeatures({ layers: [standIn] })
    await vi.waitFor(() => expect(written()).toHaveLength(1))

    // Turned a step a frame, as a drag turns it: from just this side of the horizon, so it crosses
    // on the very next frame, well within a fade (the time names were left where they were placed).
    const turnTo = async (longitude: number) => {
      map.jumpTo({ center: [longitude, 0] })
      await new Promise((resolve) => map.once('render', resolve))
    }
    await turnTo(-20)
    expect(isBehindGlobe(map, place)).toBe(false)
    expect(written()).toHaveLength(1)
    for (const longitude of [-25, -30, -35, -40, -45]) {
      await turnTo(longitude)
      expect(isBehindGlobe(map, place), `turned to ${longitude}°`).toBe(true)
      expect(written(), `turned to ${longitude}°`).toEqual([])
    }
  })
})

describe('animations', () => {
  /** What the server said changed in these games, as the live connection keeps it. */
  const changed = (kind: GameChangeKind, ...games: Game[]): JustHappened =>
    games.reduce((changes, g) => recordJustHappened(changes, undefined, { kind, game: g }, 0), noneJustHappened)

  /** Every pin pulse that starts from now, kept even after it has played and removed itself. */
  const watchPulses = () => {
    const pulses = new Set<Element>()
    const watching = new MutationObserver(() => container.querySelectorAll('.pin-pulse').forEach((pulse) => pulses.add(pulse)))
    watching.observe(container, { childList: true, subtree: true })
    return { pulses, stop: () => watching.disconnect() }
  }

  it.each([
    ['score', 'ScoreChanged', 'Live', game('A', { home: '0' }), game('A', { home: '7' })],
    ['start', 'Started', 'Upcoming', game('A', { status: 'Upcoming', home: null, away: null }), game('A', { home: '0' })],
  ] as const)('plays %s on a game’s score card, for %s from %s', async (animation, kind, _from, before, after) => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([before])
    await cardShown('A')

    globe.show([after], changed(kind, after))

    await vi.waitFor(() => expect(card('A')!.classList).toContain(`score-card--animate-${animation}`))
  })

  // A strip of globe with room for one card, CARD's: A beside it is left its small pin.
  const besideCard = game('CARD')
  const openStrip = () => openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 }, { width: 400, height: 40 })
  const pinned = (overrides: Parameters<typeof game>[1] = {}) => game('A', { longitude: 3, ...overrides })

  it('plays nothing as a game finishes on its score card', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A', { home: '21' })])
    await cardShown('A')
    const watching = watchPulses()

    globe.show([game('A', { status: 'Final', home: '21' })], changed('Finished', game('A', { status: 'Final', home: '21' })))
    await vi.waitFor(() => expect(card('A')!.className).toContain('score-card--final'))
    await pause(300)
    watching.stop()

    expect(card('A')!.className).not.toMatch(/score-card--animate/)
    expect([...watching.pulses]).toEqual([])
  })

  it('plays over a game’s small pin, when it has no room for its card', async () => {
    const { globe, map } = openStrip()
    globe.show([besideCard, pinned({ home: '0' })])
    await pinsDrawn(map, smallPinLayer, pinned())

    globe.show([besideCard, pinned({ home: '7' })], changed('ScoreChanged', pinned()))

    await vi.waitFor(() => expect(container.querySelector('.pin-pulse--pin.pin-pulse--score')).not.toBeNull())
  })

  it('plays over the card cluster a game is in', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom }, smallGlobe)
    const games = Array.from({ length: 40 }, (_, i) => game(`V${i}`, { home: '0' }))
    globe.show(games)
    await cardClusterDrawn(map)
    const shown = new Set(globe.shownScoreCards().map(({ gameId }) => gameId))
    const clustered = games.find(({ id }) => !shown.has(id))!

    const after = games.map((g) => (g === clustered ? game(g.id, { home: '7' }) : g))
    globe.show(after, changed('ScoreChanged', clustered))

    await vi.waitFor(() => expect(container.querySelector('.pin-pulse--cluster.pin-pulse--score')).not.toBeNull())
  })

  // Looking 50° west of 0°, 0° zoomed out, a game 90° east is behind the globe, but still projects
  // on screen.
  it('does not play over a game on the far side of the globe', async () => {
    const { globe } = openGlobe({ ...awayFromGames, zoom: 2 })
    const near = game('NEAR', { home: '0' })
    globe.show([near, game('FAR', { longitude: 90, home: '0' })])
    await cardShown('NEAR')
    const watching = watchPulses()

    globe.show([near, game('FAR', { longitude: 90, home: '7' })], changed('ScoreChanged', game('FAR')))
    await pause(500)
    watching.stop()

    expect([...watching.pulses]).toEqual([])
  })

  it('does not animate a change the globe did not show, while the game was hidden', async () => {
    const { globe, map } = openStrip()
    globe.show([besideCard, pinned({ home: '0' })])
    await pinsDrawn(map, smallPinLayer, pinned())
    const watching = watchPulses()

    // Hidden by the viewer's settings as its score changes, then shown again. Straight after, so the
    // map still has its pin and could animate it: only what the globe last showed rules it out.
    const changes = changed('ScoreChanged', pinned())
    globe.show([besideCard], changes)
    globe.show([besideCard, pinned({ home: '7' })], changes)
    await pinsDrawn(map, smallPinLayer, pinned())
    await pause(500)
    watching.stop()

    expect([...watching.pulses]).toEqual([])
  })

  it('does not animate games shown without changes, as a snapshot brings them', async () => {
    const { globe, map } = openStrip()
    globe.show([besideCard, pinned({ status: 'Upcoming', home: null, away: null })])
    await pinsDrawn(map, smallPinLayer, pinned())
    const watching = watchPulses()

    globe.show([besideCard, pinned({ status: 'Final', home: '7' })])
    await pause(500)
    watching.stop()

    expect([...watching.pulses]).toEqual([])
  })

  it('plays a change once, however often the games are shown again (a redraw for the viewer’s settings)', async () => {
    const { globe, map } = openStrip()
    globe.show([besideCard, pinned({ home: '0' })])
    await pinsDrawn(map, smallPinLayer, pinned())
    const watching = watchPulses()

    const changes = changed('ScoreChanged', pinned())
    globe.show([besideCard, pinned({ home: '7' })], changes)
    await vi.waitFor(() => expect(watching.pulses.size).toBe(1))
    globe.show([besideCard], changes)
    globe.show([besideCard, pinned({ home: '7' })], changes)
    await pause(500)
    watching.stop()

    expect(watching.pulses.size).toBe(1)
  })

  it('does not animate a change that only redraws the game', async () => {
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A', { clock: '12:00' })])
    await cardShown('A')

    globe.show([game('A', { clock: '11:42' })], changed('Updated', game('A')))
    await vi.waitFor(() => expect(card('A')!.textContent).toContain('11:42'))
    await pause(300)

    expect(card('A')!.className).not.toContain('score-card--animate')
  })
})

describe('glow', () => {
  it('keeps drawing and lets the camera stop when the globe is eased to where a pole is a whole number of degrees away', async () => {
    const { map } = openGlobe({ longitude: 0, latitude: 0, zoom: 4 })
    await new Promise((resolve) => map.once('idle', resolve))
    const thrown: unknown[] = []
    const onError = (event: ErrorEvent) => {
      thrown.push(event.error)
      event.preventDefault()
    }
    window.addEventListener('error', onError)
    try {
      let stopped = false
      map.once('moveend', () => (stopped = true))
      // 82° north of 8°N is the North Pole.
      map.easeTo({ center: [12, 8], duration: 300 })
      await vi.waitFor(() => expect(stopped).toBe(true), { timeout: 5_000 })
    } finally {
      window.removeEventListener('error', onError)
    }

    expect(thrown).toEqual([])
    const glow = container.querySelector<HTMLElement>('.globe-glow')!
    expect(Number.isFinite(parseFloat(glow.style.width))).toBe(true)
  })
})

describe('hot indicator', () => {
  const hot = (id: string, at: GameAt) => ({ ...game(id, at), hot: true })

  it('animates a used hot indicator image in place, and stops and resumes with reduce motion', async () => {
    await commands.reduceMotion(false)
    try {
      // A small pin's hot indicator: a score card's is drawn by the page. A strip of globe with room for one
      // card: A beside it is left its small pin.
      const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 }, { width: 400, height: 40 })
      // Around a Live small pin's core and ring (see smallPinLayers).
      const { core } = theme.pin.live
      const id = hotIndicatorImage(theme, theme.pin.hotIndicator, core.radius + core.ring)
      globe.show([game('CARD'), hot('A', { longitude: 3 })])
      await vi.waitFor(() => expect(map.hasImage(id)).toBe(true), { timeout: 10_000 })
      // The map's own image store: MapLibre's keeps the image given it as its userImage, and its pixels
      // in an image of its own; ours keeps them, in one image, as long as the image is in the style.
      const images = map as unknown as { getImage(id: string): { data: Uint8Array | { data: Uint8Array }; userImage?: unknown } }
      const stored = () => images.getImage(id)
      const pixels = () => {
        const { data } = stored()
        return Array.from('data' in data ? data.data : data)
      }
      const kept = () => stored().userImage ?? stored()
      const first = pixels()
      await vi.waitFor(() => expect(pixels()).not.toEqual(first))
      const image = kept()

      await commands.reduceMotion(true)
      // Let the media-change repaint settle before checking that the pixels stay still.
      await new Promise((resolve) => setTimeout(resolve, 160))
      const still = pixels()
      await new Promise((resolve) => setTimeout(resolve, 200))
      expect(pixels()).toEqual(still)

      await commands.reduceMotion(false)
      await vi.waitFor(() => expect(pixels()).not.toEqual(still))
      expect(kept()).toBe(image)
    } finally {
      await commands.reduceMotion(false)
    }
  })

  it('lays out no score cards for frames drawn only to animate a hot indicator, but does once the camera moves', async () => {
    // A strip of globe with room for one card: A beside it is left its small pin, its hot indicator animated by the map.
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 }, { width: 400, height: 40 })
    globe.show([game('CARD'), hot('A', { longitude: 3 })])
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })

    let frames = 0
    const frameDrawn = () => frames++
    map.on('render', frameDrawn)
    onTestFinished(() => {
      map.off('render', frameDrawn)
    })
    const layOuts = layout.layOuts
    await pause(500)
    expect(frames).toBeGreaterThan(3)
    expect(layout.layOuts).toBe(layOuts)

    map.panBy([20, 0], { duration: 0 })
    await vi.waitFor(() => expect(layout.layOuts).toBeGreaterThan(layOuts))
  })

  it('shows on a hot game’s score card, only while they are on', async () => {
    const { globe, display } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([hot('A', {}), game('B', { longitude: 2 })])
    const a = await cardShown('A')
    await vi.waitFor(() => expect(a.querySelector('.score-card__hot-indicator')).not.toBeNull())
    expect(card('B')!.querySelector('.score-card__hot-indicator')).toBeNull()

    globe.setDisplay({ ...display, hotIndicator: false })
    await vi.waitFor(() => expect(card('A')!.querySelector('.score-card__hot-indicator')).toBeNull())

    globe.setDisplay({ ...display, hotIndicator: true })
    await vi.waitFor(() => expect(card('A')!.querySelector('.score-card__hot-indicator')).not.toBeNull())
  })

  it('shows on a card cluster holding a hot game, only while they are on', async () => {
    const { globe, map, display } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom }, smallGlobe)
    // As in zooming in to a card cluster: far too close for their cards to fit.
    const games = Array.from({ length: 36 }, (_, i) => ({
      ...game(`G${i}`, { longitude: (i % 6) * 0.1, latitude: Math.floor(i / 6) * 0.1 }),
      hot: true,
    }))
    globe.show(games)
    const { x, y } = await cardClusterDrawn(map)

    await vi.waitFor(
      () =>
        expect(
          map.queryRenderedFeatures(
            [
              [x - 30, y - 30],
              [x + 30, y + 30],
            ],
            { layers: ['card-cluster-hot-indicator'] },
          ),
        ).not.toEqual([]),
      { timeout: 10_000 },
    )

    // Switched off, the cluster's indicator goes with its games'.
    globe.setDisplay({ ...display, hotIndicator: false })
    await vi.waitFor(
      () =>
        expect(
          map.queryRenderedFeatures(
            [
              [x - 30, y - 30],
              [x + 30, y + 30],
            ],
            { layers: ['card-cluster-hot-indicator'] },
          ),
        ).toEqual([]),
      { timeout: 10_000 },
    )
  })
})

describe('the card layout', () => {
  it('shows the score cards of games given before the style loaded, once it has', async () => {
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A')])
    globe.show([game('A'), game('B', { longitude: 3 })])
    expect(map.getSource(cardLayoutSource)).toBeUndefined()

    await cardShown('A')
    await cardShown('B')
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
  })

  it('redraws a small pin for a change of status, which it shows, but not for a change of score or clock alone', async () => {
    // A strip of globe with room for one card: the game beside it is left its small pin.
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 }, { width: 400, height: 40 })
    const b = game('B', { longitude: 3, clock: '15:00' })
    globe.show([game('A'), b])
    await cardShown('A')
    await pinsDrawn(map, smallPinLayer, b)
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })
    const setData = vi.spyOn(map.getSource(cardLayoutSource)!, 'setData')

    globe.show([game('A'), game('B', { longitude: 3, clock: '14:59', home: '7' })])
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })
    expect(setData).not.toHaveBeenCalled()

    globe.show([game('A'), game('B', { longitude: 3, status: 'Final', home: '7' })])
    await vi.waitFor(() => expect(drawnAt(map, smallPinLayer, b).map((pin) => pin.properties.status)).toEqual(['Final']), { timeout: 10_000 })
  })

  it('rings the selected game’s small pin when it has no room for its score card', async () => {
    // A strip of globe with room for one card: the game beside it is left its small pin.
    const { globe, map } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 }, { width: 400, height: 40 })
    const b = game('B', { longitude: 3 })
    globe.show([game('A'), b])
    await cardShown('A')
    await pinsDrawn(map, smallPinLayer, b)

    globe.select('B')

    await vi.waitFor(() => expect(drawnAt(map, selectedPinLayer, b).map((f) => f.properties.gameId)).toEqual(['B']))
  })
})

describe('display settings', () => {
  const withSituation = (id: string, at: GameAt = {}): PlacedGame => ({
    ...game(id, at),
    situation: {
      lastPlay: null,
      downAndDistance: '3rd & 7 at KC 34',
      possession: 'KC',
      balls: null,
      strikes: null,
      outs: null,
      onFirst: false,
      onSecond: false,
      onThird: false,
    },
  })

  it('applies cardEvents, scoreCardDetail and pastEvents given at construction without a follow-up update', async () => {
    const a = { ...withSituation('A'), status: 'Live' as const }
    const f = game('F', { longitude: 6, status: 'Final' })
    const { globe, map } = openGlobe(
      { longitude: 0, latitude: 0, zoom: countryZoom + 1 },
      { display: { cardEvents: ['A'], scoreCardDetail: 'detailed', pastEvents: true } },
    )
    globe.show([a, f])
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
    await pinsDrawn(map, smallPinLayer, f)

    expect(globe.shownScoreCards().map(({ gameId }) => gameId)).toEqual(['A'])
    expect(card('A')!.querySelector('.score-card__situation')?.textContent).toContain('3rd & 7')
    expect(drawnAt(map, smallPinLayer, f)[0].properties.color).toBe(gameColor(f, theme))
  })

  it('toggles Detailed score cards on and off through setDisplay', async () => {
    const { globe, display } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([withSituation('A')])
    const a = await cardShown('A')
    expect(a.querySelector('.score-card__situation')).toBeNull()

    globe.setDisplay({ ...display, scoreCardDetail: 'detailed' })
    await vi.waitFor(() => expect(a.querySelector('.score-card__situation')?.textContent).toContain('3rd & 7'))

    globe.setDisplay({ ...display, scoreCardDetail: 'compact' })
    await vi.waitFor(() => expect(a.querySelector('.score-card__situation')).toBeNull())
  })

  it('toggles Past events undimmed pins on and off through setDisplay', async () => {
    const finalGame = game('F', { status: 'Final' })
    const { globe, map, display } = openGlobe(
      { longitude: 0, latitude: 0, zoom: countryZoom + 1 },
      { display: { cardEvents: [] } },
    )
    globe.show([finalGame])
    await pinsDrawn(map, smallPinLayer, finalGame)
    const sportColor = gameColor(finalGame, theme)
    const dimmed = dimmedColor(theme, sportColor, 'Final')
    expect(drawnAt(map, smallPinLayer, finalGame)[0].properties.color).toBe(dimmed)

    globe.setDisplay({ ...display, pastEvents: true })
    await vi.waitFor(() => expect(drawnAt(map, smallPinLayer, finalGame)[0].properties.color).toBe(sportColor))

    globe.setDisplay({ ...display, pastEvents: false })
    await vi.waitFor(() => expect(drawnAt(map, smallPinLayer, finalGame)[0].properties.color).toBe(dimmed))
  })

  it('switches cardEvents between restricted and unrestricted through setDisplay', async () => {
    const { globe, display } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A'), game('B', { longitude: 6 })])
    await vi.waitFor(() => expect(globe.shownScoreCards().map(({ gameId }) => gameId).sort()).toEqual(['A', 'B']), { timeout: 10_000 })

    globe.setDisplay({ ...display, cardEvents: ['A'] })
    await vi.waitFor(() => expect(globe.shownScoreCards().map(({ gameId }) => gameId)).toEqual(['A']))

    globe.setDisplay({ ...display, cardEvents: null })
    await vi.waitFor(() => expect(globe.shownScoreCards().map(({ gameId }) => gameId).sort()).toEqual(['A', 'B']))
  })

  it('updates card placement priority through setDisplay', async () => {
    const { globe, map, display } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    const a = game('A')
    const b = game('B')
    globe.show([a, b])
    await vi.waitFor(() => {
      expect(globe.stage()).toBe('ready')
      expect(container.querySelector('[data-moved] .score-card')).not.toBeNull()
    }, { timeout: 10_000 })
    const movedId = container.querySelector<HTMLElement>('[data-moved] .score-card')!.dataset.gameId!
    const kept = movedId === 'A' ? a : b

    globe.setDisplay({ ...display, cardPositionPriority: 'fewer-adjustments' })
    globe.show([kept])
    map.panBy([10, 0], { duration: 0 })
    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })
    expect(card(kept.id)!.parentElement!.hasAttribute('data-moved')).toBe(true)

    globe.setDisplay({ ...display, cardPositionPriority: 'venue' })
    map.panBy([10, 0], { duration: 0 })
    await vi.waitFor(() => expect(card(kept.id)!.parentElement!.hasAttribute('data-moved')).toBe(false), { timeout: 10_000 })
  })

  it('updates city labels through setDisplay', async () => {
    const styleWithCities: StyleSpecification = {
      ...plainStyle,
      sources: { [cityNameSource]: cityNameSourceSpec },
    }
    const { globe, map, display } = openGlobe(
      { longitude: -0.13, latitude: 51.51, zoom: 4 },
      { style: styleWithCities },
    )
    globe.show([])
    await vi.waitFor(() => expect(globe.stage()).toBe('ready'), { timeout: 10_000 })
    const labeledCount = async () => {
      const source = map.getSource(cityNameSource)!
      return ((await source.getData()) as FeatureCollection).features.length
    }
    const before = await labeledCount()
    expect(before).toBeGreaterThan(0)

    globe.setDisplay({
      ...display,
      cityLabels: { ...cityLabelSettings, bigCityPopulation: 1_000_000_000, bigList: [] },
    })
    await vi.waitFor(async () => expect(await labeledCount()).toBe(0), { timeout: 10_000 })

    globe.setDisplay(display)
    await vi.waitFor(async () => expect(await labeledCount()).toBe(before), { timeout: 10_000 })
  })

  it('applies a combined display change in one immediate layout pass', async () => {
    const { globe, display } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([withSituation('A'), { ...game('B', { longitude: 6, status: 'Final' }), hot: true }])
    await vi.waitFor(() => {
      expect(globe.stage()).toBe('ready')
      expect(globe.settled()).toBe(true)
    }, { timeout: 10_000 })

    const before = layout.layOuts
    globe.setDisplay({
      ...display,
      cardCount: 'fewer',
      cardPositionPriority: 'fewer-adjustments',
      cardEvents: ['A'],
      hotIndicator: false,
      scoreCardDetail: 'detailed',
      pastEvents: true,
    })
    expect(layout.layOuts).toBe(before + 1)

    await vi.waitFor(() => expect(globe.settled()).toBe(true), { timeout: 10_000 })
    expect(globe.shownScoreCards().map(({ gameId }) => gameId)).toEqual(['A'])
    expect(card('A')!.querySelector('.score-card__situation')?.textContent).toContain('3rd & 7')
  })
})

describe('destroy', () => {
  it('saves the camera when the page closes, until it is destroyed', async () => {
    const { globe, onCameraMove } = openGlobe({ longitude: 12, latitude: 34, zoom: 2.5 })
    window.dispatchEvent(new Event('pagehide'))
    expect(onCameraMove).toHaveBeenLastCalledWith({ longitude: 12, latitude: 34, zoom: 2.5 })

    globe.destroy()
    opened.splice(0)
    onCameraMove.mockClear()
    window.dispatchEvent(new Event('pagehide'))

    expect(onCameraMove).not.toHaveBeenCalled()
  })

  it('removes everything it added to the page and the window', async () => {
    const added = vi.spyOn(window, 'addEventListener')
    const removed = vi.spyOn(window, 'removeEventListener')
    const { globe } = openGlobe({ longitude: 0, latitude: 0, zoom: countryZoom + 1 })
    globe.show([game('A')])
    await cardShown('A')

    globe.destroy()
    opened.splice(0)

    const listeners = (calls: typeof added.mock.calls) => calls.map(([type, listener]) => ({ type, listener }))
    // A listener added with a signal is removed by aborting it, as our renderer's are.
    const aborted = ([, , options]: (typeof added.mock.calls)[number]) => typeof options === 'object' && options.signal?.aborted === true
    expect(added.mock.calls.length).toBeGreaterThan(0)
    expect(listeners(removed.mock.calls)).toEqual(expect.arrayContaining(listeners(added.mock.calls.filter((call) => !aborted(call)))))
    expect(container.querySelector('canvas, .globe-glow, .score-card')).toBeNull()
    added.mockRestore()
    removed.mockRestore()
  })
})
