import { describe, expect, it, vi } from 'vitest'
import type { PlacedGame } from '../games/placedGames'
import { globeFonts } from '../theme/globeFonts'
import { theme as builtInTheme, type Theme } from '../theme/tokens'
import { cityLabelSettings, type ListedCity } from './cityLabels'
import cityList from './cityList.json'
import {
  addPlaceNames,
  bigCityNameLayer,
  cityNameLook,
  gameCityNameLayer,
  placeNameLayers,
  showStateNames,
  stateNamesLayer,
} from './placeNames'
import { atZoom, type LabelItem } from './renderer/layers'
import type { RendererMap } from './renderer/rendererMap'

const layer = (id: string, theme: Theme = builtInTheme) => placeNameLayers(theme).find((l) => l.id === id)!

const zooms = [2, 3, 4, 4.5, 5.5, 7, 8.25, 11, 12.9]

describe('cityNameLook', () => {
  it('predicts the size the map writes a city name at, at every zoom', () => {
    for (const id of [bigCityNameLayer, gameCityNameLayer]) {
      for (const zoom of zooms) {
        expect(cityNameLook(zoom, builtInTheme).size, `${id} at ${zoom}`).toBeCloseTo(atZoom(layer(id).size, zoom), 6)
      }
    }
  })

  it("predicts how far right of its dot the map writes a city's name, at every zoom", () => {
    for (const zoom of zooms) {
      const look = cityNameLook(zoom, builtInTheme)
      const [ems] = layer(bigCityNameLayer).offset!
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
    const size = (id: string, zoom: number) => atZoom(layer(id, theme).size, zoom)
    expect(size(bigCityNameLayer, 1)).toBeCloseTo(10, 6)
    expect(size(bigCityNameLayer, 2)).toBeCloseTo(10, 6)
    expect(size(bigCityNameLayer, 4)).toBeGreaterThan(10)
    expect(size(bigCityNameLayer, 4)).toBeLessThan(20)
    expect(size(bigCityNameLayer, 6)).toBeCloseTo(20, 6)
    expect(size(bigCityNameLayer, 9)).toBeCloseTo(20, 6)
    expect(cityNameLook(9, theme).size).toBeCloseTo(20, 6)
    expect(size(stateNamesLayer, 3)).toBe(14)
    expect(size(stateNamesLayer, 7)).toBe(14)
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
    expect(layer(bigCityNameLayer, theme).font).toEqual({ family: 'Open Sans Variable', weight: 700 })
    expect(layer(gameCityNameLayer, theme).font).toEqual({ family: 'Open Sans Variable', weight: 700 })
    expect(cityNameLook(5, theme).font).toMatch(/^normal 700 [\d.]+px "Open Sans Variable", sans-serif$/)
  })
})

describe('showStateNames', () => {
  it("fetches the states' full names only when told to, once the globe is ready, starting with none", () => {
    expect(layer(stateNamesLayer).itemsUrl).toBeUndefined()
    const setLabelsUrl = vi.fn()
    showStateNames({ setLabelsUrl })
    expect(setLabelsUrl).toHaveBeenCalledWith(stateNamesLayer, expect.stringContaining('naturalEarth/states'))
  })
})

describe('addPlaceNames', () => {
  function mapWithCityNames() {
    const byLayer = new Map<string, readonly LabelItem[]>()
    let spread = 10
    let given = 0
    const map = {
      setLabels(id: string, items: readonly LabelItem[]) {
        byLayer.set(id, items)
        given++
        return map
      },
      // Zoom 12+ so behindGlobeTest treats everything on our flat test projection as facing the viewer.
      getZoom: () => 12,
      project: ([longitude, latitude]: [number, number]) => ({ x: (longitude + 130) * spread, y: (50 - latitude) * spread }),
    } as unknown as RendererMap
    const gameCities = () => (byLayer.get(gameCityNameLayer) ?? []).map((i) => i.text)
    const bigCities = () => (byLayer.get(bigCityNameLayer) ?? []).map((i) => i.text)
    const writtenCities = () => [...gameCities(), ...bigCities()]
    const dotShown = (city: string) => {
      const item = [...(byLayer.get(gameCityNameLayer) ?? []), ...(byLayer.get(bigCityNameLayer) ?? [])].find((i) => i.text === city)
      return item?.dot !== undefined
    }
    return {
      map,
      gameCities,
      writtenCities,
      given: () => given,
      spreadTo: (pixels: number) => (spread = pixels),
      dotShown,
    }
  }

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

  it("writes the more populous of two games' cities whose names overlap, sticking through small moves, and gives only written names for cards to keep clear of", () => {
    const { map, writtenCities, given, spreadTo } = mapWithCityNames()
    const names = addPlaceNames(map, builtInTheme, cityLabelSettings, cityList)
    const losAngeles = { id: 'la', venue: { longitude: -118.1819, latitude: 33.9919 } } as PlacedGame
    const sanDiego = { id: 'sd', venue: { longitude: -117.1819, latitude: 32.822 } } as PlacedGame
    names.showGames([losAngeles, sanDiego])
    expect(writtenCities()).toEqual(expect.arrayContaining(['Los Angeles', 'San Diego']))

    spreadTo(10)
    const close = names.layOutCityNames().length
    expect(writtenCities()).toContain('Los Angeles')
    expect(writtenCities()).not.toContain('San Diego')

    spreadTo(10.5)
    names.layOutCityNames()
    expect(writtenCities()).not.toContain('San Diego')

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
    const roseBowl = { id: 'rose-bowl', venue: { longitude: -118.1675, latitude: 34.1613 } } as PlacedGame
    names.showGames([roseBowl])
    spreadTo(10)
    names.layOutCityNames()
    expect(dotShown('Los Angeles')).toBe(false)
    spreadTo(200)
    names.layOutCityNames()
    expect(dotShown('Los Angeles')).toBe(true)
  })

  it("writes Big cities' names with games' cities', the more populous of two that overlap, and gives cards all the names written", () => {
    const { map, writtenCities, spreadTo } = mapWithCityNames()
    const names = addPlaceNames(map, builtInTheme, cityLabelSettings, cityList)
    names.showGames([{ id: 'la', venue: { longitude: -118.1819, latitude: 33.9919 } } as PlacedGame])
    spreadTo(10)
    const boxes = names.layOutCityNames()
    expect(writtenCities()).toEqual(expect.arrayContaining(['Los Angeles', 'Seattle']))
    expect(boxes.length).toBe(writtenCities().length)
  })

  it('names cities at every zoom, as score cards show at every zoom', () => {
    for (const l of placeNameLayers(builtInTheme).filter((l) => l.id.startsWith('city_names'))) {
      expect(l.minZoom, l.id).toBeUndefined()
      expect(l.maxZoom, l.id).toBeUndefined()
    }
  })
})
