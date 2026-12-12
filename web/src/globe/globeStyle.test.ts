import { describe, expect, it, vi } from 'vitest'
import { globeFonts } from '../theme/globeFonts'
import { theme as builtInTheme, type Theme } from '../theme/tokens'
import { globeLayers, showStateLines, stateLinesLayer } from './globeStyle'
import { atZoom, type FillLayer, type LabelsLayer, type LineLayer, type SeaLayer } from './renderer/layers'
import type { ListedCity } from './cityLabels'
import { cityLabelItems, firstPlaceNameLayer } from './placeNames'

const font = (name: string) => globeFonts.get(name)!

/** A theme with a color and font of its own for everything the globe draws, to tell them apart. */
const theme: Theme = {
  ...builtInTheme,
  globe: {
    surface: '#000001',
    sea: '#000006',
    coastlines: { color: '#000002', width: { '1': 0.5, '9': 2 } },
    countryBorders: { color: '#000003', width: { '2': 0.7, '6': 1.5 } },
    stateLines: { color: '#000004', width: { '4': 0.4, '7': 1.1 } },
    disputedBorders: { color: '#000005', width: { '0': 0.9 }, dash: [3, 1] },
    halo: builtInTheme.globe.halo,
  },
  placeNames: {
    city: {
      ...builtInTheme.placeNames.city,
      color: '#100001',
      outline: { color: '#200001', width: 2.5, blur: 0.25 },
      font: font('Open Sans Variable Bold'),
      letterSpacing: 0.03,
      dot: { radius: 1.75, ring: 0.5 },
    },
    state: { ...builtInTheme.placeNames.state, color: '#100003', outline: { color: '#200003', width: 1.5, blur: 0 }, font: font('Open Sans Variable Regular'), letterSpacing: 0.3 },
    country: { ...builtInTheme.placeNames.country, color: '#100004', outline: { color: '#200004', width: 1, blur: 1 }, font: font('Open Sans Variable Bold'), letterSpacing: 0.2 },
  },
}

const layers = () => globeLayers(theme)
const layer = (id: string) => layers().find((l) => l.id === id)

describe('globeLayers', () => {
  it('draws the land, sea, lines and place names, the city names on top', () => {
    expect(layers().map((l) => l.id)).toEqual([
      'background',
      'land',
      'state-lines',
      'lakes',
      'coastline',
      'country_borders',
      'disputed_borders',
      'state_abbreviations',
      'state_names',
      'country_names',
      'city_names',
      'city_names_game',
    ])
  })

  it("draws the land, lakes, coastlines and country borders from Natural Earth's mesh files", () => {
    for (const id of ['land', 'lakes']) {
      expect(layer(id)).toMatchObject({ kind: 'fill', meshUrl: expect.stringContaining('naturalEarth/land') })
    }
    expect(layer('coastline')).toMatchObject({ kind: 'line', meshUrl: expect.stringContaining('naturalEarth/land') })
    expect(layer('country_borders')).toMatchObject({ kind: 'line', meshUrl: expect.stringContaining('naturalEarth/borders') })
    expect(layer('disputed_borders')).toMatchObject({ kind: 'line', meshUrl: expect.stringContaining('naturalEarth/borders'), dash: [3, 1] })
  })

  it('draws disputed borders apart from the others, dashed', () => {
    const drawnBy = (disputed: boolean) =>
      (['country_borders', 'disputed_borders'] as const).filter((id) => (layer(id) as LineLayer).filter!({ disputed }))
    expect(drawnBy(false)).toEqual(['country_borders'])
    expect(drawnBy(true)).toEqual(['disputed_borders'])
  })

  it('outlines the land, and Antarctica only along its coast, not where Natural Earth cuts it', () => {
    const drawnBy = (properties: Record<string, unknown>) =>
      (['land', 'lakes', 'coastline'] as const).filter((id) => (layer(id) as FillLayer | LineLayer).filter!(properties))
    expect(drawnBy({ kind: 'land' })).toEqual(['land', 'coastline'])
    expect(drawnBy({ kind: 'land', cut: true })).toEqual(['land'])
    expect(drawnBy({ kind: 'coast' })).toEqual(['coastline'])
    expect(drawnBy({ kind: 'lake' })).toEqual(['lakes'])
  })

  it("draws the land in the theme's globe surface and the sea and lakes in its sea color", () => {
    expect((layer('land') as FillLayer).color).toBe('#000001')
    expect((layer('background') as SeaLayer).color).toBe('#000006')
    expect((layer('lakes') as FillLayer).color).toBe('#000006')
  })

  it("draws coastlines, country borders, state lines and disputed borders in the theme's colors", () => {
    expect((layer('coastline') as LineLayer).color).toBe('#000002')
    expect((layer('country_borders') as LineLayer).color).toBe('#000003')
    expect((layer('state-lines') as LineLayer).color).toBe('#000004')
    expect((layer('disputed_borders') as LineLayer).color).toBe('#000005')
  })

  it("draws each kind of line at the theme's widths as the map zooms", () => {
    const width = (id: string, zoom: number) => atZoom((layer(id) as LineLayer).width, zoom)
    expect(width('coastline', 0)).toBeCloseTo(0.5, 6)
    expect(width('coastline', 5)).toBeCloseTo(1.25, 6)
    expect(width('coastline', 12)).toBeCloseTo(2, 6)
    expect(width('country_borders', 2)).toBeCloseTo(0.7, 6)
    expect(width('country_borders', 6)).toBeCloseTo(1.5, 6)
    expect(width('state-lines', 5.5)).toBeCloseTo(0.75, 6)
    expect(width('disputed_borders', 3)).toBeCloseTo(0.9, 6)
    expect(width('disputed_borders', 10)).toBeCloseTo(0.9, 6)
  })

  it('fetches the state lines only when told to, once the globe is ready', () => {
    const setMeshUrl = vi.fn()
    showStateLines({ setMeshUrl })
    expect(setMeshUrl).toHaveBeenCalledWith(stateLinesLayer, expect.stringContaining('stateLines'))
  })

  it("draws the globe's own state lines at every zoom, starting with no mesh, under the lakes", () => {
    const stateLines = layer('state-lines') as LineLayer
    expect(stateLines.kind).toBe('line')
    expect(stateLines.meshUrl).toBeUndefined()
    expect(stateLines.minZoom).toBeUndefined()
    expect(stateLines.maxZoom).toBeUndefined()
  })

  const tokyo: ListedCity = { name: 'Tokyo', country: 'Japan', longitude: 139.75, latitude: 35.69, population: 35_676_000, capital: true }
  const osaka: ListedCity = { name: 'Osaka', country: 'Japan', longitude: 135.46, latitude: 34.75, population: 11_294_000, capital: false }
  const kobe: ListedCity = { name: 'Kobe', country: 'Japan', longitude: 135.17, latitude: 34.68, population: 1_528_000, capital: false }

  it('places the more populous of two cities first, so a nearby smaller one gives way', () => {
    const items = cityLabelItems([osaka, kobe], theme)
    expect(items[0].rank!).toBeLessThan(items[1].rank!)
  })

  it("writes every city's name in one spot, right of its dot and level with it", () => {
    for (const id of ['city_names', 'city_names_game']) {
      const city = layer(id) as LabelsLayer
      expect(city.anchor, id).toBe('left')
      expect(city.justify, id).toBe('left')
      expect(city.offset![0], id).toBeGreaterThan(0)
      expect(city.offset![1], id).toBe(0)
      expect(city.allowOverlap, id).toBe(true)
    }
  })

  it("writes only the cities' names the app picks, and gives each a dot unless covered", () => {
    const items = cityLabelItems([tokyo, kobe], theme, (c) => c === tokyo, () => false)
    expect(items.map((i) => i.text)).toEqual(['Tokyo'])
    expect(items[0].dot).toEqual({ radius: 1.75, color: '#100001', haloColor: '#200001', haloWidth: 0.5 })
    const covered = cityLabelItems([tokyo], theme, () => true, () => true)
    expect(covered[0].dot).toBeUndefined()
  })

  it('places the city names before every other name, so state and country names give way to them', () => {
    const names = layers().filter((l) => l.kind === 'labels').map((l) => l.id)
    expect(names.slice(-2)).toEqual(['city_names', 'city_names_game'])
  })

  it('fades big cities near the horizon, but keeps games’ cities whole', () => {
    expect((layer('city_names') as LabelsLayer).fadeNearHorizon).toBe(true)
    expect((layer('city_names_game') as LabelsLayer).fadeNearHorizon).toBe(false)
  })

  const showsAt = (id: string, zoom: number) => {
    const { minZoom = 0, maxZoom = 24 } = (layer(id) as LabelsLayer | undefined) ?? {}
    return zoom >= minZoom && zoom < maxZoom
  }

  it('names no states fully zoomed out, then abbreviates US states and Canadian provinces from zoom 3.25, then writes every state in full from zoom 4.25', () => {
    const shown = (zoom: number) => ['state_abbreviations', 'state_names'].filter((id) => showsAt(id, zoom))
    expect(shown(2)).toEqual([])
    expect(shown(3.2)).toEqual([])
    expect(shown(3.25)).toEqual(['state_abbreviations'])
    expect(shown(4.2)).toEqual(['state_abbreviations'])
    expect(shown(4.25)).toEqual(['state_names'])
    expect(shown(6)).toEqual(['state_names'])
  })

  it('abbreviates US states and Canadian provinces and territories to their postal codes', () => {
    const abbrevs = layer('state_abbreviations') as LabelsLayer
    const postal = abbrevs.items!.map((item) => item.text)
    expect(postal).toHaveLength(63)
    expect(postal).toEqual(expect.arrayContaining(['WA', 'TX', 'HI', 'ON', 'BC', 'NU']))
    expect(postal).not.toContain('DC')
  })

  it('finds the first place-name layer, for pins to go beneath', () => {
    const globe = layers()
    const first = firstPlaceNameLayer(globe)
    expect(first).toBe('state_abbreviations')
    const beneath = globe.slice(0, globe.findIndex((l) => l.id === first))
    expect(beneath.every((l) => l.kind !== 'labels')).toBe(true)
  })

  it("writes each kind of place name in the theme's color, outline and font", () => {
    const kinds = {
      city_names: 'city',
      city_names_game: 'city',
      state_abbreviations: 'state',
      state_names: 'state',
      country_names: 'country',
    } as const
    for (const [id, kind] of Object.entries(kinds)) {
      const look = theme.placeNames[kind]
      const l = layer(id) as LabelsLayer
      expect(l.color, id).toBe(look.color)
      expect(l.haloColor, id).toBe(look.outline.color)
      expect(l.haloWidth, id).toBe(look.outline.width)
      expect(l.font, id).toEqual({ family: look.font.family, weight: look.font.weight })
    }
  })

  it('writes state and country names in capitals, city names as they are', () => {
    for (const id of ['state_abbreviations', 'state_names', 'country_names']) expect((layer(id) as LabelsLayer).uppercase, id).toBe(true)
    for (const id of ['city_names', 'city_names_game']) expect((layer(id) as LabelsLayer).uppercase, id).toBe(false)
  })
})
