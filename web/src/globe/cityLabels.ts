import type { GameVenue } from '../games/game'
import { kmApart, type GlobePoint } from './geo'
import cityListUrl from './cityList.json?url'
import settings from './cityLabelSettings.json'

/** A city in the city list labels are chosen from (see docs/city-labels.md). */
export interface ListedCity {
  /** Its English name, one line. */
  name: string
  country: string
  longitude: number
  latitude: number
  /** Its metro population. */
  population: number
  /** Whether it's a national capital. */
  capital: boolean
}

/** A city added to Big by hand, by its name and country as the city list has them. */
export interface BigListEntry {
  name: string
  country: string
}

/** What decides which cities are labeled (see docs/city-labels.md). */
export interface CityLabelSettings {
  /** A city of at least this metro population is Big. */
  bigCityPopulation: number
  /** A game is labeled by a city at most this far from it, in kilometers. */
  gameCityKm: number
  /** Cities that are Big whatever their population. */
  bigList: readonly BigListEntry[]
}

/** The settings the app labels cities by, from cityLabelSettings.json. */
export const cityLabelSettings: CityLabelSettings = settings

let cityList: Promise<readonly ListedCity[]> | undefined

/**
 * The city list included with the app, from cityList.json (made by `npm run city-list`), most
 * populous first. It's fetched as an asset of its own, apart from the app's code, the first time
 * it's asked for; if it can't be had, there are no cities to label.
 */
export function loadCityList(): Promise<readonly ListedCity[]> {
  cityList ??= fetch(cityListUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
      return response.json() as Promise<ListedCity[]>
    })
    .catch((error: unknown) => {
      console.error('The city list failed to load, so no cities are labeled:', error)
      return []
    })
  return cityList
}

/** Where a game is, and the town the feed gives for it, named when no listed city is near (see cityLabels). */
export type LabeledVenue = GlobePoint & Partial<Pick<GameVenue, 'city' | 'country'>>

/** The cities to label, by why. */
export interface CityLabels {
  /**
   * Cities labeled for games: Big cities with a game near, the Small cities games need, and the venues'
   * own towns for games with no listed city near. Always drawn.
   */
  gameCities: ListedCity[]
  /** Big cities with no game near, drawn where they have room. */
  otherBigCities: ListedCity[]
}

/**
 * Which cities to label for games at these venues (see docs/city-labels.md). Every Big city is
 * labeled. Then, going down the Small cities from most populous to least, a Small city is labeled
 * when some game within reach of it has no label within reach yet. A game left with none is labeled
 * with its venue's town, at the venue, unless another game's town already labeled is within reach. The
 * outcome depends only on the venues, not their order.
 */
export function cityLabels(venues: readonly LabeledVenue[], cities: readonly ListedCity[], settings: CityLabelSettings): CityLabels {
  const reach = settings.gameCityKm
  const near = (a: GlobePoint, b: GlobePoint) => Math.abs(a.latitude - b.latitude) <= reach / kmPerDegree && kmApart(a, b) <= reach
  const big = new Set(bigListCities(settings.bigList, cities))
  for (const city of cities) if (city.population >= settings.bigCityPopulation) big.add(city)

  const gameCities: ListedCity[] = []
  const otherBigCities: ListedCity[] = []
  for (const city of big) (venues.some((venue) => near(venue, city)) ? gameCities : otherBigCities).push(city)
  let unlabeled = venues.filter((venue) => !gameCities.some((city) => near(venue, city)))
  for (const city of byPopulationOf(cities)) {
    if (unlabeled.length === 0) break
    if (big.has(city) || !unlabeled.some((venue) => near(venue, city))) continue
    gameCities.push(city)
    unlabeled = unlabeled.filter((venue) => !near(venue, city))
  }
  for (const venue of [...unlabeled].sort(byPlace)) {
    if (!venue.city || gameCities.some((city) => near(venue, city))) continue
    gameCities.push({ name: venue.city, country: venue.country ?? '', longitude: venue.longitude, latitude: venue.latitude, population: 0, capital: false })
  }
  return { gameCities, otherBigCities }
}

// Kilometers per degree of latitude, roughly: a quick check that rules out most cities before
// working out how far apart they are.
const kmPerDegree = 110

/** Most populous first; cities as populous by name and country, so the order never depends on the list's. */
const byPopulation = (a: ListedCity, b: ListedCity) =>
  b.population - a.population || a.name.localeCompare(b.name) || a.country.localeCompare(b.country) || a.longitude - b.longitude

/** Venues west to east, then south to north, so which town of two near each other is named never depends on the games' order. */
const byPlace = (a: GlobePoint, b: GlobePoint) => a.longitude - b.longitude || a.latitude - b.latitude

// Each list sorted once (see byPopulation), not on every relabeling.
const sortedLists = new WeakMap<readonly ListedCity[], readonly ListedCity[]>()
function byPopulationOf(cities: readonly ListedCity[]): readonly ListedCity[] {
  let sorted = sortedLists.get(cities)
  if (!sorted) sortedLists.set(cities, (sorted = [...cities].sort(byPopulation)))
  return sorted
}

/** The cities on the Big list: every listed city of each entry's name and country. */
function bigListCities(bigList: readonly BigListEntry[], cities: readonly ListedCity[]): ListedCity[] {
  return cities.filter((city) => bigList.some((entry) => isEntry(city, entry)))
}

const isEntry = (city: ListedCity, { name, country }: BigListEntry) => city.name === name && city.country === country

/** The Big list entries that match no city in the list. */
export function notInList(bigList: readonly BigListEntry[], cities: readonly ListedCity[]): BigListEntry[] {
  return bigList.filter((entry) => !cities.some((city) => isEntry(city, entry)))
}
