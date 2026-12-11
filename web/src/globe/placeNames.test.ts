import { createExpression, type ExpressionSpecification } from '@maplibre/maplibre-gl-style-spec'
import type { GeoJSONSource, RendererMap } from './renderer/rendererMap'
import type { SymbolLayerSpecification } from './renderer/styleSpec'
import type { FeatureCollection } from 'geojson'
import { describe, expect, it, vi } from 'vitest'
import type { PlacedGame } from '../games/placedGames'
import { globeFonts } from '../theme/globeFonts'
import { theme as builtInTheme, type Theme } from '../theme/tokens'
import { cityLabelSettings, type ListedCity } from './cityLabels'
import cityList from './cityList.json'
import {
  addPlaceNames,
  cityDotImage,
  cityDotImageData,
  cityNameLook,
  placeNameLayers,
  showStateNames,
  stateFullNameSourceSpec,
} from './placeNames'

const layout = (id: string, theme: Theme = builtInTheme) =>
  (placeNameLayers(theme).find((l) => l.id === id) as SymbolLayerSpecification).layout as Record<string, unknown>

/** What a layer's zoom-dependent layout value is at a zoom level, as MapLibre works it out. */
function atZoom(value: unknown, zoom: number): number {
  const parsed = createExpression(value as ExpressionSpecification, 'test')
  if (parsed.result !== 'success') throw new Error(parsed.value.map((e) => e.message).join('; '))
  return parsed.value.evaluate({ zoom }) as number
}

const zooms = [2, 3, 4, 4.5, 5.5, 7, 8.25, 11, 12.9]

describe('cityNameLook', () => {
  it('predicts the size the map writes a city name at, at every zoom', () => {
    for (const id of ['city_names', 'city_names_game']) {
      for (const zoom of zooms) {
        expect(cityNameLook(zoom, builtInTheme).size, `${id} at ${zoom}`).toBeCloseTo(atZoom(layout(id)['text-size'], zoom), 6)
      }
    }
  })

  it("predicts how far right of its dot the map writes a city's name, at every zoom", () => {
    for (const zoom of zooms) {
      const look = cityNameLook(zoom, builtInTheme)
      const [ems] = layout('city_names')['text-offset'] as number[]
      expect(look.offset, `at ${zoom}`).toBeCloseTo(ems * look.size, 6)
    }
  })

  it('wraps a name wider than 8 ems', () => {
    const { size, maxWidth } = cityNameLook(6, builtInTheme)
    expect(maxWidth).toBeCloseTo(8 * size, 6)
  })

  it("writes each kind of place's name at the theme's text sizes as the map zooms", () => {
    const theme: Theme = {
      ...builtInTheme,
      placeNames: {
        ...builtInTheme.placeNames,
        city: { ...builtInTheme.placeNames.city, size: { '2': 10, '6': 20 } },
        state: { ...builtInTheme.placeNames.state, size: { '5': 14 } },
      },
    }
    const size = (id: string, zoom: number) => atZoom(layout(id, theme)['text-size'], zoom)
    expect(size('city_names', 1)).toBeCloseTo(10, 6)
    expect(size('city_names', 2)).toBeCloseTo(10, 6)
    expect(size('city_names', 4)).toBeGreaterThan(10)
    expect(size('city_names', 4)).toBeLessThan(20)
    expect(size('city_names', 6)).toBeCloseTo(20, 6)
    expect(size('city_names', 9)).toBeCloseTo(20, 6)
    expect(cityNameLook(9, theme).size).toBeCloseTo(20, 6)
    expect(size('state_names', 3)).toBe(14)
    expect(size('state_names', 7)).toBe(14)
  })

  it("measures a name in the family, weight and style of the theme's font the map writes it in", () => {
    const font = (name: string) => globeFonts.get(name)!
    const theme: Theme = {
      ...builtInTheme,
      placeNames: {
        ...builtInTheme.placeNames,
        city: { ...builtInTheme.placeNames.city, font: font('Open Sans Variable Bold') },
      },
    }
    expect(layout('city_names', theme)['text-font']).toEqual(['Open Sans Variable Bold', 'Open Sans Variable'])
    expect(layout('city_names_game', theme)['text-font']).toEqual(['Open Sans Variable Bold', 'Open Sans Variable'])
    expect(cityNameLook(5, theme).font).toMatch(/^normal 700 [\d.]+px "Open Sans Variable", sans-serif$/)
  })
})

describe('showStateNames', () => {
  it("fetches the states' full names only when told to, once the globe is ready, the style starting with none", () => {
    expect(stateFullNameSourceSpec).toEqual({ type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    const setData = vi.fn()
    showStateNames({ getSource: ((id: string) => (id === 'stateFullNames' ? { setData } : undefined)) as never })
    expect(setData).toHaveBeenCalledWith(expect.stringContaining('naturalEarth/states'))
    expect(() => showStateNames({ getSource: (() => undefined) as never })).not.toThrow()
  })
})

describe('addPlaceNames', () => {
  // A map with just the city name source, keeping the features last given to it.
  // A map with just the city name source, keeping the features last given to it, writing the names
  // it's told to, and keeping the cities' feature states.
  function mapWithCityNames() {
    let features: FeatureCollection | null = null
    let names: string[] = []
    const handlers = new Map<string, () => void>()
    const states = new Map<string | number, Record<string, unknown>>()
    const images = new Map<string, { image: unknown; options: unknown }>()
    const source = { setData: (data: FeatureCollection) => (features = data) } as unknown as GeoJSONSource
    const idOf = (name: string) => features!.features.find((f) => f.properties!.name === name)?.id
    let spread = 10
    const map = {
      getSource: () => source,
      getLayer: () => ({}),
      hasImage: (id: string) => images.has(id),
      addImage: (id: string, image: unknown, options: unknown) => images.set(id, { image, options }),
      getZoom: () => 3,
      // A flat screen, `spread` pixels a degree, everything facing the viewer.
      project: ([longitude, latitude]: [number, number]) => ({ x: (longitude + 130) * spread, y: (50 - latitude) * spread }),
      getProjection: () => undefined,
      on: (event: string, handler: () => void) => (handlers.set(event, handler), map),
      off: () => map,
      queryRenderedFeatures: () => names.map((name) => ({ id: idOf(name), properties: { name } })),
      setFeatureState: ({ id }: { id: string | number }, state: Record<string, unknown>) => states.set(id, { ...states.get(id), ...state }),
    } as unknown as RendererMap
    const gameCities = () => features!.features.filter((f) => f.properties!.game).map((f) => f.properties!.name as string)
    const writtenCities = () => features!.features.filter((f) => f.properties!.written).map((f) => f.properties!.name as string)
    let given = 0
    const setData = source.setData
    source.setData = ((data: FeatureCollection) => (given++, setData(data))) as typeof source.setData
    return {
      map,
      gameCities,
      writtenCities,
      given: () => given,
      spreadTo: (pixels: number) => (spread = pixels),
      written: (cities: string[]) => (names = cities),
      emit: (event: string, data?: unknown) => (handlers.get(event) as ((data?: unknown) => void) | undefined)?.(data),
      images,
      dotShown: (city: string) => states.get(idOf(city)!)?.covered !== true,
    }
  }
  // Everglades City, about 100 km from Miami.
  const evergladesGame = { id: 'everglades', venue: { longitude: -81.3851, latitude: 25.8573 } } as PlacedGame

  it('names the shown games afresh by new settings', () => {
    const { map, gameCities } = mapWithCityNames()
    const names = addPlaceNames(map, builtInTheme, { ...cityLabelSettings, gameCityKm: 50 }, cityList)
    names.showGames([evergladesGame])
    expect(gameCities()).toEqual([])

    names.setSettings({ ...cityLabelSettings, gameCityKm: 150 })
    expect(gameCities()).toEqual(['Miami'])
  })

  it('names no cities until the city list arrives, then names them for the games shown and says so', async () => {
    const { map, gameCities, writtenCities } = mapWithCityNames()
    let arrive!: (cities: readonly ListedCity[]) => void
    const arriving = new Promise<readonly ListedCity[]>((resolve) => (arrive = resolve))
    let told = 0
    const names = addPlaceNames(map, builtInTheme, { ...cityLabelSettings, gameCityKm: 150 }, arriving, () => told++)
    names.showGames([evergladesGame])
    expect(names.hasCities()).toBe(false)
    expect(writtenCities()).toEqual([])
    expect(names.layOutCityNames()).toEqual([])

    arrive(cityList)
    await arriving
    expect(names.hasCities()).toBe(true)
    expect(gameCities()).toEqual(['Miami'])
    expect(told).toBe(1)
  })

  it('keeps a game’s city whole near the horizon, wherever the view is centered, as its game has a score card', () => {
    const { map, gameCities } = mapWithCityNames()
    const names = addPlaceNames(map, builtInTheme, { ...cityLabelSettings, gameCityKm: 150 }, cityList)
    names.showGames([evergladesGame])
    expect(gameCities()).toEqual(['Miami'])
    const miami = 0
    expect(names.namesAGame(miami)).toBe(true)
    // A Big city with no game near names no game.
    expect(names.namesAGame(1)).toBe(false)
  })

  it("writes the more populous of two games' cities whose names overlap, sticking through small moves, and gives only written names for cards to keep clear of", () => {
    const { map, writtenCities, given, spreadTo } = mapWithCityNames()
    const names = addPlaceNames(map, builtInTheme, cityLabelSettings, cityList)
    const losAngeles = { id: 'la', venue: { longitude: -118.1819, latitude: 33.9919 } } as PlacedGame
    const sanDiego = { id: 'sd', venue: { longitude: -117.1819, latitude: 32.822 } } as PlacedGame
    names.showGames([losAngeles, sanDiego])
    expect(writtenCities()).toEqual(expect.arrayContaining(['Los Angeles', 'San Diego']))

    // Close together, San Diego's name, under Los Angeles', gives way.
    spreadTo(10)
    const close = names.layOutCityNames().length
    expect(writtenCities()).toContain('Los Angeles')
    expect(writtenCities()).not.toContain('San Diego')
    // Brought apart a little, it stays out.
    spreadTo(10.5)
    names.layOutCityNames()
    expect(writtenCities()).not.toContain('San Diego')
    // Well apart, it's written again, and cards keep clear of it too.
    spreadTo(30)
    const before = given()
    const apart = names.layOutCityNames().length
    expect(writtenCities()).toContain('San Diego')
    expect(given()).toBeGreaterThan(before)
    expect(apart).toBeGreaterThanOrEqual(close + 1)
  })

  it("hides a city's dot whole where a game's venue on screen is near enough for its pin to touch it, showing it once clear", () => {
    const { map, dotShown, spreadTo } = mapWithCityNames()
    const names = addPlaceNames(map, builtInTheme, cityLabelSettings, cityList)
    // The Rose Bowl, about 15 km from the middle of Los Angeles.
    const roseBowl = { id: 'rose-bowl', venue: { longitude: -118.1675, latitude: 34.1613 } } as PlacedGame
    names.showGames([roseBowl])
    // Zoomed out, the venue's pin is on the dot: hidden.
    spreadTo(10)
    names.layOutCityNames()
    expect(dotShown('Los Angeles')).toBe(false)
    // Zoomed in, the venue's pin is well clear: shown.
    spreadTo(200)
    names.layOutCityNames()
    expect(dotShown('Los Angeles')).toBe(true)
  })

  it("writes Big cities' names with games' cities', the more populous of two that overlap, and gives cards all the names written", () => {
    const { map, writtenCities, spreadTo } = mapWithCityNames()
    const names = addPlaceNames(map, builtInTheme, cityLabelSettings, cityList)
    // A game in Los Angeles; Seattle is Big by the Big list, with no game near.
    names.showGames([{ id: 'la', venue: { longitude: -118.1819, latitude: 33.9919 } } as PlacedGame])
    spreadTo(10)
    const boxes = names.layOutCityNames()
    expect(writtenCities()).toEqual(expect.arrayContaining(['Los Angeles', 'Seattle']))
    expect(boxes.length).toBe(writtenCities().length)
  })

  it("gives the map the cities' dot, a circle it can color, once its style loads, or when it finds the dot missing", () => {
    const { map, emit, images } = mapWithCityNames()
    addPlaceNames(map, builtInTheme, cityLabelSettings, cityList)
    emit('style.load')
    expect(images.get(cityDotImage.name)?.options).toEqual({ sdf: true })
    images.clear()
    emit('styleimagemissing', { id: 'something-else' })
    expect(images.size).toBe(0)
    emit('styleimagemissing', { id: cityDotImage.name })
    expect(images.has(cityDotImage.name)).toBe(true)
  })

  it("draws the dot as a circle of the image's radius: solid inside, at MapLibre's edge on it, gone well outside", () => {
    const { width, data } = cityDotImageData()
    const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3]
    const middle = width / 2
    expect(alpha(middle, middle)).toBe(255)
    expect(Math.abs(alpha(middle + cityDotImage.radius, middle) - 191)).toBeLessThan(20)
    expect(alpha(width - 1, middle)).toBeLessThan(60)
  })

  it('names cities at every zoom, as score cards show at every zoom', () => {
    for (const layer of placeNameLayers(builtInTheme).filter((l) => l.id.startsWith('city_names'))) {
      expect(layer.minzoom, layer.id).toBeUndefined()
      expect(layer.maxzoom, layer.id).toBeUndefined()
    }
  })
})
