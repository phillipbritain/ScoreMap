import type { FeatureCollection } from 'geojson'
import type { PlacedGame } from '../games/placedGames'
import type { GlobeFont } from '../theme/globeFonts'
import { theme as defaultTheme, zoomStops, type Theme } from '../theme/tokens'
import { cityLabels, type CityLabelSettings, type CityLabels, type LabeledVenue, type ListedCity } from './cityLabels'
import { cityNameBox, type ScreenBox } from './cityNameBox'
import { behindGlobeTest } from './horizon'
import { atZoom, type GlobeLayer, type LabelDot, type LabelItem, type LabelsLayer, type ZoomValue } from './renderer/layers'
import type { RendererMap } from './renderer/rendererMap'
import { writtenNames, type NameOnScreen } from './writtenNames'
import stateNames from './stateNames.json'
import countryNamesUrl from './naturalEarth/countries.json?url'
import stateFullNamesUrl from './naturalEarth/states.json?url'

/** Layer ids for the globe's place names. */
export const stateAbbreviationsLayer = 'state_abbreviations'
export const stateNamesLayer = 'state_names'
export const countryNamesLayer = 'country_names'
export const bigCityNameLayer = 'city_names'
export const gameCityNameLayer = 'city_names_game'

const placeNameLayerIds = new Set([stateAbbreviationsLayer, stateNamesLayer, countryNamesLayer, bigCityNameLayer, gameCityNameLayer])

/** The zoom states' abbreviations show from: further out they'd only crowd the score cards. */
export const stateAbbreviationsFrom = 3.25

/** The zoom states' full names (every country's) show from, in place of the abbreviations. */
export const stateNamesFrom = 4.25

/** Fetches the states' and provinces' full names into the globe, which starts with none. */
export function showStateNames(map: Pick<RendererMap, 'setLabelsUrl'>): void {
  map.setLabelsUrl(stateNamesLayer, stateFullNamesUrl)
}

/**
 * The globe's first place-name layer id in `layers`. Game layers are added beneath it, so place
 * names always draw over pins and trails and stay readable.
 */
export function firstPlaceNameLayer(layers: readonly { id: string }[]): string | undefined {
  return layers.find((layer) => placeNameLayerIds.has(layer.id))?.id
}

/** Converts a Natural Earth place-name GeoJSON FeatureCollection into typed LabelItems. */
export function rankedNameItems(collection: FeatureCollection): LabelItem[] {
  const items: LabelItem[] = []
  for (const feature of collection.features) {
    if (feature.geometry.type !== 'Point') continue
    const props = feature.properties ?? {}
    const text = typeof props.name === 'string' ? props.name : ''
    if (!text) continue
    items.push({
      lngLat: [feature.geometry.coordinates[0], feature.geometry.coordinates[1]],
      text,
      minZoom: typeof props.minZoom === 'number' ? props.minZoom : undefined,
      rank: typeof props.rank === 'number' ? props.rank : 0,
    })
  }
  return items
}

const zoomBase = 1.2

/** The kinds of place the globe names, each with its own look in the theme. */
type PlaceKind = keyof Theme['placeNames']

const capitals: ReadonlySet<PlaceKind> = new Set(['state', 'country'])

const sizeZoom = (kind: PlaceKind, theme: Theme): ZoomValue => ({
  stops: zoomStops(theme.placeNames[kind].size),
  base: zoomBase,
})

function placeNameLook(kind: PlaceKind, theme: Theme) {
  const look = theme.placeNames[kind]
  return {
    font: { family: look.font.family, weight: look.font.weight },
    size: sizeZoom(kind, theme),
    color: look.color,
    haloColor: look.outline.color,
    haloWidth: look.outline.width,
    letterSpacing: look.letterSpacing,
    uppercase: capitals.has(kind),
  }
}

/**
 * The globe's place-name layers in draw order (bottom to top): state abbreviations, state full
 * names, country names, big cities, and games' cities. Collision placement runs top-down, so
 * cities come first, then countries, then states.
 */
export function placeNameLayers(theme: Theme = defaultTheme): LabelsLayer[] {
  const stateAbbrevs: LabelsLayer = {
    id: stateAbbreviationsLayer,
    kind: 'labels',
    minZoom: stateAbbreviationsFrom,
    maxZoom: stateNamesFrom,
    items: stateNames.map(({ name, postal, longitude, latitude }) => ({
      id: name,
      lngLat: [longitude, latitude],
      text: postal,
    })),
    ...placeNameLook('state', theme),
  }

  const stateFull: LabelsLayer = {
    id: stateNamesLayer,
    kind: 'labels',
    minZoom: stateNamesFrom,
    mapFeatures: rankedNameItems,
    maxWidth: 9,
    ...placeNameLook('state', theme),
  }

  const countries: LabelsLayer = {
    id: countryNamesLayer,
    kind: 'labels',
    itemsUrl: countryNamesUrl,
    mapFeatures: rankedNameItems,
    maxWidth: 6.25,
    ...placeNameLook('country', theme),
  }

  const cityLayer = (id: string, fadeNearHorizon: boolean): LabelsLayer => ({
    id,
    kind: 'labels',
    maxWidth: cityNameMaxWidth,
    anchor: 'left',
    justify: 'left',
    offset: [cityNameOffset, 0],
    allowOverlap: true,
    fadeNearHorizon,
    ...placeNameLook('city', theme),
  })

  return [stateAbbrevs, stateFull, countries, cityLayer(bigCityNameLayer, true), cityLayer(gameCityNameLayer, false)]
}

// How far a city's name sits right of its dot, in ems: clear of the dot and its ring.
const cityNameOffset = 0.5
const cityNameMaxWidth = 8

/** Where and how big a city's name is written right of its dot, so cards can keep clear of it. */
export interface CityNameLook {
  font: string
  size: number
  offset: number
  maxWidth: number
  letterSpacing: number
  clearance: number
}

/** How a city's name looks at a zoom level, worked out from the same theme the map draws it with. */
export function cityNameLook(zoom: number, theme: Theme = defaultTheme): CityNameLook {
  const look = theme.placeNames.city
  const size = atZoom(sizeZoom('city', theme), zoom)
  return {
    font: cssFont(look.font, size),
    size,
    offset: cityNameOffset * size,
    maxWidth: cityNameMaxWidth * size,
    letterSpacing: look.letterSpacing,
    clearance: theme.scoreCard.size.nameClearance,
  }
}

const cssFont = ({ family, weight, style }: GlobeFont, size: number) => `${style} ${weight} ${size}px "${family}", sans-serif`

/** Builds typed LabelItems for a list of cities, omitting dots that are covered by a nearby venue marker. */
export function cityLabelItems(
  cities: readonly ListedCity[],
  theme: Theme,
  written: (city: ListedCity) => boolean = () => true,
  covered: (city: ListedCity) => boolean = () => false,
): LabelItem[] {
  const look = theme.placeNames.city
  const dot: LabelDot = {
    radius: look.dot.radius,
    color: look.color,
    haloColor: look.outline.color,
    haloWidth: look.dot.ring,
  }
  const items: LabelItem[] = []
  for (const city of cities) {
    if (!written(city)) continue
    items.push({
      id: nameKey(city),
      lngLat: [city.longitude, city.latitude],
      text: city.name,
      rank: -city.population,
      dot: covered(city) ? undefined : dot,
    })
  }
  return items
}

/** The place names on a map with the globe's layers. */
export interface PlaceNames {
  showGames(games: readonly PlacedGame[]): void
  setSettings(settings: CityLabelSettings): void
  hasCities(): boolean
  layOutCityNames(): ScreenBox[]
  remove(): void
}

/**
 * Keeps the city names on a map up to date with the games shown: the Big cities, and the cities
 * labeled for the games (see cityLabels) by `settings`, hiding a city's dot while a game's venue
 * is near enough for its pin to touch it.
 */
export function addPlaceNames(
  map: RendererMap,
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
  let venuesKey = ''

  let written = new Map<string, boolean>()
  let covered = new Set<string>()

  const pushLabels = () => {
    const isWritten = (city: ListedCity) => written.get(nameKey(city)) !== false
    const isCovered = (city: ListedCity) => covered.has(nameKey(city))
    map.setLabels(bigCityNameLayer, cityLabelItems(labels.otherBigCities, theme, isWritten, isCovered))
    map.setLabels(gameCityNameLayer, cityLabelItems(labels.gameCities, theme, isWritten, isCovered))
  }

  pushLabels()

  if (!cityList) {
    void Promise.resolve(cities).then((arrived) => {
      if (removed) return
      cityList = arrived
      relabel()
      pushLabels()
      onCitiesArrived()
    })
  }

  return {
    showGames(games) {
      const key = games.map(({ venue }) => `${venue.longitude},${venue.latitude},${venue.city}`).sort().join(';')
      if (key === venuesKey) return
      venuesKey = key
      venues = games.map((game) => game.venue)
      relabel()
      pushLabels()
    },
    setSettings(changed) {
      if (changed === settings) return
      settings = changed
      relabel()
      pushLabels()
    },
    hasCities: () => cityList !== null,
    layOutCityNames() {
      const look = cityNameLook(map.getZoom(), theme)
      const behindGlobe = behindGlobeTest(map)
      const allCities = [...labels.gameCities, ...labels.otherBigCities]
      const onScreen = allCities
        .filter((city) => !behindGlobe([city.longitude, city.latitude]))
        .map((city) => ({ city, dot: map.project([city.longitude, city.latitude]) }))
      const names = onScreen.map(({ city, dot }): NameOnScreen => ({
        key: nameKey(city),
        population: city.population,
        box: cityNameBox(city.name, dot, { ...look, clearance: 0 }, measureText),
      }))
      const nowWritten = new Map([...written, ...writtenNames(names, written, nameStickiness)])
      const writtenChanged = [...nowWritten].some(([key, shown]) => (written.get(key) ?? true) !== shown)
      written = nowWritten

      // Hide a city's dot when a game's venue marker on screen is close enough to touch it.
      const { dot } = theme.placeNames.city
      const reach = venueMarkerReach(theme) + dot.radius + dot.ring
      const venuesOnScreen = venues
        .filter((venue) => !behindGlobe([venue.longitude, venue.latitude]))
        .map((venue) => map.project([venue.longitude, venue.latitude]))
      const nowCovered = new Set<string>()
      for (const { city, dot: at } of onScreen) {
        if (venuesOnScreen.some((venue) => Math.hypot(venue.x - at.x, venue.y - at.y) < reach)) {
          nowCovered.add(nameKey(city))
        }
      }
      const coveredChanged = nowCovered.size !== covered.size || [...nowCovered].some((k) => !covered.has(k))
      covered = nowCovered

      if (writtenChanged || coveredChanged) pushLabels()
      return onScreen.filter(({ city }) => nowWritten.get(nameKey(city))).map(({ city, dot: at }) => cityNameBox(city.name, at, look, measureText))
    },
    remove() {
      removed = true
    },
  }
}

function venueMarkerReach(theme: Theme): number {
  const { pin, trail } = theme
  const pins = [pin.live, pin.upcoming, pin.final].map(({ core }) => core.radius + core.ring)
  return Math.max(...pins, trail.venue.ring.radius + trail.venue.ring.width / 2)
}

const nameKey = (city: ListedCity) => `${city.name}@${city.longitude},${city.latitude}`
const nameStickiness = 4

let measuring: CanvasRenderingContext2D | null | undefined

function measureText(text: string, font: string, size: number): number {
  const measuredFont = font.replace(`${size}px`, `${measuredSize}px`)
  const key = `${measuredFont}|${text}`
  const known = measured.get(key)
  if (known !== undefined) return (known * size) / measuredSize
  measuring ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!measuring) return text.length * fallbackLetterWidth * size
  measuring.font = measuredFont
  if (measured.size >= measuredKept) measured.clear()
  const width = measuring.measureText(text).width
  measured.set(key, width)
  return (width * size) / measuredSize
}
const measured = new Map<string, number>()
const measuredKept = 2000
const measuredSize = 100
const fallbackLetterWidth = 0.6

export type { GlobeLayer }
