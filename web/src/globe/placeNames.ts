import type {
  DataDrivenPropertyValueSpecification,
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  GeoJSONSourceSpecification,
  LayerSpecification,
  Map as MapLibreMap,
  StyleSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl'
import type { Feature, FeatureCollection, Point } from 'geojson'
import type { PlacedGame } from '../games/placedGames'
import { textFont, type GlobeFont } from '../theme/globeFonts'
import { theme as defaultTheme, zoomStops, type Theme } from '../theme/tokens'
import { cityLabels, type CityLabelSettings, type CityLabels, type LabeledVenue, type ListedCity } from './cityLabels'
import { cityNameBox, type ScreenBox } from './cityNameBox'
import type { GlobePoint } from './geo'
import { behindGlobeTest, fadedByHorizon } from './horizon'
import { writtenNames, type NameOnScreen } from './writtenNames'
import stateNames from './stateNames.json'
import countryNamesUrl from './naturalEarth/countries.json?url'
import stateFullNamesUrl from './naturalEarth/states.json?url'

/** The source of the cities the globe names, from the city list (see cityLabels). */
export const cityNameSource = 'cityNames'

/** The city name source as the style starts it, empty until addPlaceNames fills it. */
export const cityNameSourceSpec: GeoJSONSourceSpecification = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }

/** The source of the US states' and Canadian provinces' and territories' abbreviations (see stateNameLayer). */
export const stateNameSource = 'stateNames'

/**
 * The state name source: the states, provinces and territories from stateNames.json (made by `npm run
 * state-names`), each with its postal code, at the point Natural Earth writes its name.
 */
export const stateNameSourceSpec: GeoJSONSourceSpecification = {
  type: 'geojson',
  data: {
    type: 'FeatureCollection',
    features: stateNames.map(({ name, postal, longitude, latitude }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: { name, postal },
    })),
  },
}

/**
 * The source of every country's name, from Natural Earth (made by `npm run natural-earth`): each with
 * where it's written, the zoom it starts showing at and its rank, the lower the more it matters.
 */
export const countryNameSource = 'countryNames'

export const countryNameSourceSpec: GeoJSONSourceSpecification = { type: 'geojson', data: countryNamesUrl }

/**
 * The source of every country's states' and provinces' full names, from Natural Earth as the countries'
 * are. They show only from zoom 4.25, so the style starts with none and they're fetched once the globe
 * is ready (see showStateNames), so they never hold up the first view.
 */
export const stateFullNameSource = 'stateFullNames'

export const stateFullNameSourceSpec: GeoJSONSourceSpecification = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }

/** Fetches the states' and provinces' full names into the globe's style (see stateFullNameSource). */
export function showStateNames(map: Pick<MapLibreMap, 'getSource'>): void {
  map.getSource<GeoJSONSource>(stateFullNameSource)?.setData(stateFullNamesUrl)
}

/**
 * The globe's place names: the countries' and every country's states' names, the US states' and
 * Canadian provinces' abbreviations zoomed out, and the city names from the city list (see
 * cityNameLayers), each in the theme's look for its kind of place, a city's name with its dot. MapLibre
 * places the top layer's names first, and each name after gives way to those placed before it: so the
 * cities come first, written whatever's there (the app picks which, see PlaceNames.layOutCityNames),
 * then countries, and states last, giving way to everything. Goes after the globe's lines.
 */
export function placeNameLayers(theme: Theme = defaultTheme): LayerSpecification[] {
  const states = rankedNames({ id: 'state_names', source: stateFullNameSource, minzoom: stateNamesFrom, maxWidth: 9 }, 'state', theme)
  const countries = rankedNames({ id: 'country_names', source: countryNameSource, maxWidth: 6.25 }, 'country', theme)
  const { big, game } = cityNameLayers(theme)
  return [stateNameLayer(theme), states, countries, big, game]
}

/**
 * Names from Natural Earth (see countryNameSource): each from its own zoom, which MapLibre reads at
 * whole zooms, the more important placed first, wrapped at `maxWidth` ems.
 */
function rankedNames(
  { id, source, minzoom, maxWidth }: { id: string; source: string; minzoom?: number; maxWidth: number },
  kind: PlaceKind,
  theme: Theme,
): LayerSpecification {
  const layer = placeName(
    {
      id,
      type: 'symbol',
      source,
      ...(minzoom === undefined ? {} : { minzoom }),
      filter: ['>=', ['zoom'], ['get', 'minZoom']],
      layout: { 'symbol-sort-key': ['get', 'rank'], 'text-max-width': maxWidth },
    },
    kind,
    theme,
  )
  return layer.type === 'symbol' ? { ...layer, layout: { ...layer.layout, 'text-field': ['get', 'name'] } } : layer
}

/**
 * The zoom states' abbreviations show from: further out they'd only crowd the score cards.
 */
export const stateAbbreviationsFrom = 3.25

/**
 * The zoom states' full names (every country's) show from, in place of the abbreviations.
 */
export const stateNamesFrom = 4.25

/**
 * The US states' and Canadian provinces' and territories' abbreviations, their postal codes (WA, ON),
 * zoomed out a little (see stateAbbreviationsFrom), until the full names show (see stateNamesFrom).
 */
function stateNameLayer(theme: Theme): LayerSpecification {
  const layer = placeName(
    { id: 'state_abbreviations', type: 'symbol', source: stateNameSource, minzoom: stateAbbreviationsFrom, maxzoom: stateNamesFrom },
    'state',
    theme,
  )
  return layer.type === 'symbol' ? { ...layer, layout: { ...layer.layout, 'text-field': ['get', 'postal'] } } : layer
}

/**
 * The globe's first place-name layer. Pins are added beneath it, so place names always draw over
 * them and stay readable.
 */
export function firstPlaceNameLayer(style: StyleSpecification): string | undefined {
  const placeSources = new Set([cityNameSource, stateNameSource, stateFullNameSource, countryNameSource])
  return style.layers.find((l) => l.type === 'symbol' && placeSources.has(l.source))?.id
}

const zoomBase = 1.2

const zoomed = (...stops: number[]): DataDrivenPropertyValueSpecification<number> => [
  'interpolate',
  ['exponential', zoomBase],
  ['zoom'],
  ...stops,
]

/** The kinds of place the globe names, each with its own look in the theme. */
type PlaceKind = keyof Theme['placeNames']

/**
 * States and countries in capitals; city names as they are. Their colors, outlines, fonts, sizes and
 * letter spacing come from the theme.
 */
const capitals: ReadonlySet<PlaceKind> = new Set(['state', 'country'])

/** A kind of place's text sizes in the theme, as zoom, size stops (see zoomed), by zoom. */
const sizeStops = (kind: PlaceKind, theme: Theme): number[] => zoomStops(theme.placeNames[kind].size).flat()

/** A place name in the theme's look for its kind of place, in capitals or not (see capitals). */
function placeName(layer: LayerSpecification, kind: PlaceKind, theme: Theme): LayerSpecification {
  const look = theme.placeNames[kind]
  return {
    ...layer,
    layout: {
      ...(layer.type === 'symbol' ? layer.layout : {}),
      'text-font': textFont(look.font),
      'text-size': zoomed(...sizeStops(kind, theme)),
      'text-transform': capitals.has(kind) ? 'uppercase' : 'none',
      'text-letter-spacing': look.letterSpacing,
    },
    paint: {
      ...(layer.type === 'symbol' ? layer.paint : {}),
      'text-color': look.color,
      'text-halo-color': look.outline.color,
      'text-halo-width': look.outline.width,
      'text-halo-blur': look.outline.blur,
    },
  } as LayerSpecification
}

/** The city name layers' ids: Big cities with no game near, and the games' cities. */
const cityNameLayerIds = { big: 'city_names', game: 'city_names_game' } as const

/**
 * The layer naming the games' cities, the first place names placed: the cards', small pins' and card
 * clusters' footprints go just beneath it (see GameLayers), so country and state names give way to
 * them, while a city's name is written whatever cards and pins are there. Which cities' names are
 * written is the app's choice, not MapLibre's (see PlaceNames.layOutCityNames).
 */
export const gameCityNameLayer = cityNameLayerIds.game

/** Which city names each layer writes: Big cities' with no game near, and games' cities', each those the app picks. */
const cityNameFilters = {
  big: ['all', ['==', ['get', 'game'], false], ['==', ['get', 'written'], true]],
  game: ['all', ['==', ['get', 'game'], true], ['==', ['get', 'written'], true]],
} satisfies Record<'big' | 'game', FilterSpecification>

/** The feature state saying a game's venue's pin or venue dot is on a city's dot, so it's hidden whole (see coverDots). */
const coveredState = 'covered'

/**
 * The image of a city's dot: a white circle, `radius` pixels across from its middle, as a signed
 * distance field, so the map colors it and rings it in the theme's colors at any size (see
 * cityNameLayers). Made by cityDotImageData.
 */
export const cityDotImage = { name: 'city-dot', size: 24, radius: 6 } as const

/**
 * The city dot's pixels as MapLibre reads a signed distance field: each pixel's alpha falls from 255
 * inside the circle through 191 at its edge to 0 eight pixels outside it.
 */
export function cityDotImageData(): { width: number; height: number; data: Uint8Array } {
  const { size, radius } = cityDotImage
  const data = new Uint8Array(size * size * 4)
  const middle = size / 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const outside = Math.hypot(x + 0.5 - middle, y + 0.5 - middle) - radius
      const i = (y * size + x) * 4
      data.set([255, 255, 255, Math.max(0, Math.min(255, Math.round(255 - 255 * (outside / sdfSpread + 0.25))))], i)
    }
  }
  return { width: size, height: size, data }
}
// How far, in pixels, a signed distance field's alpha reaches outside its shape, as MapLibre reads it.
const sdfSpread = 8

/**
 * The layers naming the cities in the city name source (see addPlaceNames), at every zoom as score
 * cards show at every zoom, all in the theme's city look, national capitals included, each with its
 * dot, which the map shows and hides with the name. Each name has one spot, right of its city's dot,
 * and never moves from it. Big cities' and games' cities' names are placed before every other name,
 * and written whatever is there: the app leaves out the less populous of two that overlap (see
 * PlaceNames.layOutCityNames), and cards are laid out around the rest. A city's dot is hidden while a
 * game's venue is near enough for its pin to touch it (see coverDots): a venue's pin comes first.
 */
function cityNameLayers(theme: Theme): { big: LayerSpecification; game: LayerSpecification } {
  const look = theme.placeNames.city
  const layer = (kind: 'big' | 'game'): LayerSpecification => {
    const city: SymbolLayerSpecification = {
      id: cityNameLayerIds[kind],
      type: 'symbol',
      source: cityNameSource,
      filter: cityNameFilters[kind],
      layout: {
        'text-field': ['get', 'name'],
        'text-max-width': cityNameMaxWidth,
        'text-anchor': 'left',
        'text-justify': 'left',
        'text-offset': [cityNameOffset, 0],
        'symbol-sort-key': ['-', ['get', 'population']],
        'icon-image': cityDotImage.name,
        'icon-size': look.dot.radius / cityDotImage.radius,
        'text-allow-overlap': true,
        'icon-allow-overlap': true,
      },
    }
    const named = placeName(city, 'city', theme)
    if (named.type !== 'symbol') return named
    // Faded out near the horizon (see fadeNearHorizon), where they'd crowd into a pile: all but a
    // game's city (see PlaceNames.namesAGame).
    const covered = ['boolean', ['feature-state', coveredState], false]
    named.paint = {
      ...named.paint,
      'text-opacity': fadedByHorizon(),
      'icon-color': look.color,
      'icon-halo-color': look.outline.color,
      'icon-halo-width': look.dot.ring,
      'icon-opacity': fadedByHorizon(['case', covered as ExpressionSpecification, 0, 1]),
    }
    return named
  }
  return { big: layer('big'), game: layer('game') }
}

// How far a city's name sits right of its dot, in ems: clear of the dot and its ring.
const cityNameOffset = 0.5

/** Where and how big a city's name is written right of its dot, so cards can keep clear of it. */
export interface CityNameLook {
  /** The font, as a CSS font for measuring the name. */
  font: string
  /** The text's size in pixels. */
  size: number
  /** How far the name's left edge sits right of the city's dot, in pixels. */
  offset: number
  /** The widest a line gets before the name wraps, in pixels. */
  maxWidth: number
  /** How far apart its letters are spaced, in ems. */
  letterSpacing: number
  /** How far score cards keep clear of its letters, in pixels. */
  clearance: number
}

/** How a city's name looks at a zoom level, worked out from the same theme the map draws it with. */
export function cityNameLook(zoom: number, theme: Theme = defaultTheme): CityNameLook {
  const look = theme.placeNames.city
  const size = atZoom(sizeStops('city', theme), zoom)
  return {
    font: cssFont(look.font, size),
    size,
    offset: cityNameOffset * size,
    maxWidth: cityNameMaxWidth * size,
    letterSpacing: look.letterSpacing,
    clearance: theme.scoreCard.size.nameClearance,
  }
}
/** A globe font as a CSS font at this size, for measuring text in it on the page. */
const cssFont = ({ family, weight, style }: GlobeFont, size: number) => `${style} ${weight} ${size}px "${family}", sans-serif`

// The base style wraps city names wider than this many ems.
const cityNameMaxWidth = 8

/** The value of a zoomed() expression at a zoom level, as MapLibre works it out. */
function atZoom(stops: readonly number[], zoom: number): number {
  if (zoom <= stops[0]) return stops[1]
  for (let i = 2; i < stops.length; i += 2) {
    const [z0, v0, z1, v1] = stops.slice(i - 2, i + 2)
    if (zoom > z1) continue
    const t = (zoomBase ** (zoom - z0) - 1) / (zoomBase ** (z1 - z0) - 1)
    return v0 + (v1 - v0) * t
  }
  return stops[stops.length - 1]
}

/** The place names on a map with the globe's style. */
export interface PlaceNames {
  /** Names the cities for these games, the games shown (see cityLabels). */
  showGames(games: readonly PlacedGame[]): void
  /** Names the cities for the games shown by these settings from now on. */
  setSettings(settings: CityLabelSettings): void
  /**
   * Whether the city name source's feature with this id is a game's city: every game on screen has a
   * score card (or is in a card cluster, or shows as its small pin), and its city's name is always
   * written with it, so the name doesn't fade near the horizon.
   */
  namesAGame(id: string | number): boolean
  /** Whether the city list has arrived: until it has, no cities are named. */
  hasCities(): boolean
  /**
   * Picks which cities' names to write where the globe is now, Big cities' and games' cities', and
   * gives where they're written on screen, for cards to keep clear of: those on the side of the globe
   * facing the viewer, as MapLibre writes no others. Of two names that overlap, the more populous
   * city's is written, each sticky by a few pixels (see writtenNames), so a pan never flips one.
   */
  layOutCityNames(): ScreenBox[]
  remove(): void
}

/**
 * Keeps the city names on a map up to date with the games shown: the Big cities, and the cities
 * labeled for the games (see cityLabels) by `settings` until they're changed, each city's dot hidden
 * while a game's venue's pin would touch it (see coverDots).
 *
 * The cities are named from `cities`, the city list. Given one still to arrive (see loadCityList),
 * no cities are named until it does; then they're named at once, and `onCitiesArrived` is told, as
 * the score cards, laid out around the names, have to settle afresh.
 */
export function addPlaceNames(
  map: MapLibreMap,
  theme: Theme,
  settings: CityLabelSettings,
  cities: readonly ListedCity[] | Promise<readonly ListedCity[]>,
  onCitiesArrived: () => void = () => {},
): PlaceNames {
  let venues: LabeledVenue[] = []
  let cityList: readonly ListedCity[] | null = 'then' in cities ? null : cities
  let labels: CityLabels
  const relabel = () => (labels = cityLabels(venues, cityList ?? [], settings))
  relabel()
  let removed = false
  // The venues the labels were chosen for, so games changing only their scores change nothing.
  let venuesKey = ''

  // Whether each game's city's name was written when last laid out, by its key (see nameKey).
  let written = new Map<string, boolean>()
  const covers = coverDots(map)
  // The cities numbered afresh only when the cities named change, not which of them are written.
  let numbered = ''
  const showLabels = () => {
    map.getSource<GeoJSONSource>(cityNameSource)?.setData(cityNameFeatures(labels, (city) => written.get(nameKey(city)) !== false))
    const numbering = [...labels.gameCities, ...labels.otherBigCities].map(nameKey).join(';')
    if (numbering !== numbered) covers.renumbered()
    numbered = numbering
  }
  const addDotImage = () => {
    if (!map.hasImage(cityDotImage.name)) map.addImage(cityDotImage.name, cityDotImageData(), { sdf: true })
  }
  // The style starts with no cities (see cityNameSourceSpec), and no dot image.
  const styleLoaded = () => {
    addDotImage()
    showLabels()
  }
  const imageMissing = ({ id }: { id: string }) => id === cityDotImage.name && addDotImage()
  map.on('style.load', styleLoaded)
  map.on('styleimagemissing', imageMissing)
  if (!cityList)
    void Promise.resolve(cities).then((arrived) => {
      if (removed) return
      cityList = arrived
      relabel()
      showLabels()
      onCitiesArrived()
    })

  return {
    showGames(games) {
      const key = games.map(({ venue }) => `${venue.longitude},${venue.latitude},${venue.city}`).sort().join(';')
      if (key === venuesKey) return
      venuesKey = key
      venues = games.map((game) => game.venue)
      relabel()
      showLabels()
    },
    setSettings(changed) {
      if (changed === settings) return
      settings = changed
      relabel()
      showLabels()
    },
    namesAGame(id) {
      return typeof id === 'number' && id < labels.gameCities.length
    },
    hasCities: () => cityList !== null,
    layOutCityNames() {
      const look = cityNameLook(map.getZoom(), theme)
      const behindGlobe = behindGlobeTest(map)
      const onScreen = [...labels.gameCities, ...labels.otherBigCities]
        .filter((city) => !behindGlobe([city.longitude, city.latitude]))
        .map((city) => ({ city, dot: map.project([city.longitude, city.latitude]) }))
      // Names keep clear of each other by their letters, cards by the theme's clearance around them too.
      const names = onScreen.map(({ city, dot }): NameOnScreen => ({
        key: nameKey(city),
        population: city.population,
        box: cityNameBox(city.name, dot, { ...look, clearance: 0 }, measureText),
      }))
      const now = new Map([...written, ...writtenNames(names, written, nameStickiness)])
      // A city not laid out before is written until it's picked otherwise (see cityNameFeatures).
      const changed = [...now].some(([key, shown]) => (written.get(key) ?? true) !== shown)
      written = now
      if (changed) showLabels()
      // After any relabeling, which numbers the cities afresh.
      covers.cover([...labels.gameCities, ...labels.otherBigCities], venues, theme)
      return onScreen.filter(({ city }) => now.get(nameKey(city))).map(({ city, dot }) => cityNameBox(city.name, dot, look, measureText))
    },
    remove() {
      removed = true
      map.off('style.load', styleLoaded)
      map.off('styleimagemissing', imageMissing)
    },
  }
}

/**
 * Hides a city's dot whole while a game's venue on screen is near enough for its small pin or venue
 * dot to touch it, so a dot never peeks out beside a pin, which comes first. Each city is marked on
 * its feature by its id (see cityNameFeatures), as they're given to cover.
 */
function coverDots(map: MapLibreMap): { cover(cities: readonly ListedCity[], venues: readonly GlobePoint[], theme: Theme): void; renumbered(): void } {
  let covered = new Set<number>()
  const mark = (id: number, on: boolean) => map.setFeatureState({ source: cityNameSource, id }, { [coveredState]: on })
  return {
    cover(cities, venues, theme) {
      const { dot } = theme.placeNames.city
      const reach = venueMarkerReach(theme) + dot.radius + dot.ring
      const behindGlobe = behindGlobeTest(map)
      const onScreen = venues
        .filter((venue) => !behindGlobe([venue.longitude, venue.latitude]))
        .map((venue) => map.project([venue.longitude, venue.latitude]))
      const now = new Set<number>()
      cities.forEach((city, id) => {
        if (behindGlobe([city.longitude, city.latitude])) return
        const at = map.project([city.longitude, city.latitude])
        if (onScreen.some((venue) => Math.hypot(venue.x - at.x, venue.y - at.y) < reach)) now.add(id)
      })
      for (const id of covered) if (!now.has(id)) mark(id, false)
      for (const id of now) if (!covered.has(id)) mark(id, true)
      covered = now
    },
    renumbered() {
      for (const id of covered) mark(id, false)
      covered = new Set()
    },
  }
}

/** How far a game's marker at its venue reaches on screen, in pixels: the largest small pin's core and ring, or a score card's venue dot's ring. */
function venueMarkerReach(theme: Theme): number {
  const { pin, trail } = theme
  const pins = [pin.live, pin.upcoming, pin.final].map(({ core }) => core.radius + core.ring)
  return Math.max(...pins, trail.venue.ring.radius + trail.venue.ring.width / 2)
}

/** A city, the same from frame to frame whatever else is named, for remembering whether its name was written. */
const nameKey = (city: ListedCity) => `${city.name}@${city.longitude},${city.latitude}`

// How far, in pixels, two games' cities' names overlap before the less populous gives way, and clear
// each other before it comes back (see writtenNames).
const nameStickiness = 4

/**
 * The labeled cities as the city name source's features, marking the games' cities, and which of
 * them have their names written (see PlaceNames.layOutCityNames): all of them unless `written` says.
 */
export function cityNameFeatures({ gameCities, otherBigCities }: CityLabels, written: (city: ListedCity) => boolean = () => true): FeatureCollection<Point> {
  // Each with an id, for fading it near the horizon (see fadeNearHorizon) and hiding its dot under a pin (see coverDots).
  const feature = (city: ListedCity, game: boolean, id: number): Feature<Point> => ({
    type: 'Feature',
    id,
    geometry: { type: 'Point', coordinates: [city.longitude, city.latitude] },
    properties: { name: city.name, population: city.population, game, written: written(city) },
  })
  return {
    type: 'FeatureCollection',
    features: [...gameCities.map((city) => ({ city, game: true })), ...otherBigCities.map((city) => ({ city, game: false }))].map(
      ({ city, game }, id) => feature(city, game, id),
    ),
  }
}

// Made when first needed, so the module loads where there's no page (in tests, say).
let measuring: CanvasRenderingContext2D | null | undefined

/**
 * A line's width in a CSS font of `size` pixels, in pixels (see MeasureText): the page's own font, which
 * the map draws its names in (see GlobeFont). A line is as wide as its font is big, so it's
 * measured at one size and kept, as the same names are measured every frame while the globe moves:
 * on the globe the zoom, and so the size, shifts a little with every move.
 */
function measureText(text: string, font: string, size: number): number {
  // The font at the size measured at (see cssFont).
  const measuredFont = font.replace(`${size}px`, `${measuredSize}px`)
  const key = `${measuredFont}|${text}`
  const known = measured.get(key)
  if (known !== undefined) return (known * size) / measuredSize
  measuring ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!measuring) return text.length * fallbackLetterWidth * size
  measuring.font = measuredFont
  // Many names in many fonts (themes changing, say): the oldest are let go.
  if (measured.size >= measuredKept) measured.clear()
  const width = measuring.measureText(text).width
  measured.set(key, width)
  return (width * size) / measuredSize
}
const measured = new Map<string, number>()
const measuredKept = 2000
// The size, in pixels, names are measured at.
const measuredSize = 100
// A letter's width in ems, roughly, where there's no canvas to measure with.
const fallbackLetterWidth = 0.6
