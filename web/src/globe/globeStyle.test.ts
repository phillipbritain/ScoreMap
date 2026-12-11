import {
  createExpression,
  featureFilter,
  type ExpressionSpecification,
  type FilterSpecification,
} from '@maplibre/maplibre-gl-style-spec'
import { describe, expect, it, vi } from 'vitest'
import { globeFonts, textFont } from '../theme/globeFonts'
import { theme as builtInTheme, type Theme } from '../theme/tokens'
import { globeStyle, showStateLines } from './globeStyle'
import type { ListedCity } from './cityLabels'
import { cityDotImage, cityNameFeatures, cityNameSource, countryNameSource, firstPlaceNameLayer, stateFullNameSource, stateNameSource } from './placeNames'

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
      outline: outline('#200001', 2.5, 0.25),
      font: font('Open Sans Variable Bold'),
      letterSpacing: 0.03,
      dot: { radius: 1.75, ring: 0.5 },
    },
    state: { ...builtInTheme.placeNames.state, color: '#100003', outline: outline('#200003', 1.5, 0), font: font('Open Sans Variable Regular'), letterSpacing: 0.3 },
    country: { ...builtInTheme.placeNames.country, color: '#100004', outline: outline('#200004', 1, 1), font: font('Open Sans Variable Bold'), letterSpacing: 0.2 },
  },
}

function outline(color: string, width: number, blur: number) {
  return { color, width, blur }
}

const style = () => globeStyle(theme)
const layer = (id: string) => style().layers.find((l) => l.id === id)
const paint = (id: string) => layer(id)?.paint as Record<string, unknown>
const layout = (id: string) => layer(id)?.layout as Record<string, unknown>

/** What a zoom-dependent paint value is at a zoom level, as MapLibre works it out. */
function atZoom(value: unknown, zoom: number): number {
  const parsed = createExpression(value as ExpressionSpecification, 'test')
  if (parsed.result !== 'success') throw new Error(parsed.value.map((e) => e.message).join('; '))
  return parsed.value.evaluate({ zoom }) as number
}

describe('globeStyle', () => {
  it('draws the land, sea, lines and place names, the city names on top', () => {
    expect(style().layers.map((l) => l.id)).toEqual([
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

  it('names no tiles, sprite or font server: every source is a GeoJSON file or data of its own', () => {
    const globe = style()
    expect(globe).not.toHaveProperty('sprite')
    expect(globe).not.toHaveProperty('glyphs')
    for (const [id, source] of Object.entries(globe.sources)) expect(source.type, id).toBe('geojson')
  })

  it("draws the land, lakes, coastlines and country borders from Natural Earth's files", () => {
    const data = (id: string) => (style().sources[id] as { data: unknown }).data
    for (const id of ['land', 'lakes']) expect(layer(id)).toMatchObject({ type: 'fill', source: 'land' })
    expect(layer('coastline')).toMatchObject({ type: 'line', source: 'land' })
    expect(data('land')).toEqual(expect.stringContaining('naturalEarth/land'))
    expect(layer('country_borders')).toMatchObject({ type: 'line', source: 'borders' })
    expect(layer('disputed_borders')).toMatchObject({ type: 'line', source: 'borders' })
    expect(data('borders')).toEqual(expect.stringContaining('naturalEarth/borders'))
  })

  it('draws disputed borders apart from the others, dashed', () => {
    const drawnBy = (disputed: boolean) =>
      ['country_borders', 'disputed_borders'].filter((id) =>
        featureFilter((layer(id) as { filter: FilterSpecification }).filter, id).filter({ zoom: 4 }, { type: 2, properties: { disputed } } as never),
      )
    expect(drawnBy(false)).toEqual(['country_borders'])
    expect(drawnBy(true)).toEqual(['disputed_borders'])
  })

  it('outlines the land, and Antarctica only along its coast, not where Natural Earth cuts it', () => {
    const drawnBy = (properties: Record<string, unknown>, type = 3) =>
      ['land', 'lakes', 'coastline'].filter((id) =>
        featureFilter((layer(id) as { filter: FilterSpecification }).filter, id).filter({ zoom: 4 }, { type, properties } as never),
      )
    expect(drawnBy({ kind: 'land' })).toEqual(['land', 'coastline'])
    expect(drawnBy({ kind: 'land', cut: true })).toEqual(['land'])
    expect(drawnBy({ kind: 'coast' }, 2)).toEqual(['coastline'])
    expect(drawnBy({ kind: 'lake' })).toEqual(['lakes'])
  })

  it("draws the land in the theme's globe surface and the sea and lakes in its sea color", () => {
    expect(paint('land')['fill-color']).toBe('#000001')
    expect(paint('background')['background-color']).toBe('#000006')
    expect(paint('lakes')['fill-color']).toBe('#000006')
  })

  it("draws coastlines, country borders, state lines and disputed borders in the theme's colors", () => {
    expect(paint('coastline')['line-color']).toBe('#000002')
    expect(paint('country_borders')['line-color']).toBe('#000003')
    expect(paint('state-lines')['line-color']).toBe('#000004')
    expect(paint('disputed_borders')['line-color']).toBe('#000005')
  })

  it("draws each kind of line at the theme's widths as the map zooms", () => {
    const width = (id: string, zoom: number) => atZoom(paint(id)['line-width'], zoom)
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
    const setData = vi.fn()
    showStateLines({ getSource: ((id: string) => (id === 'state-lines' ? { setData } : undefined)) as never })
    expect(setData).toHaveBeenCalledWith(expect.stringContaining('stateLines'))
    expect(() => showStateLines({ getSource: (() => undefined) as never })).not.toThrow()
  })

  it("draws the globe's own state lines at every zoom, starting with none, under the lakes", () => {
    expect(layer('state-lines')).toMatchObject({ type: 'line', source: 'state-lines' })
    expect(layer('state-lines')).not.toHaveProperty('minzoom')
    expect(layer('state-lines')).not.toHaveProperty('maxzoom')
    expect(style().sources['state-lines']).toEqual({ type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  })

  const tokyo: ListedCity = { name: 'Tokyo', country: 'Japan', longitude: 139.75, latitude: 35.69, population: 35_676_000, capital: true }
  const osaka: ListedCity = { name: 'Osaka', country: 'Japan', longitude: 135.46, latitude: 34.75, population: 11_294_000, capital: false }
  const kobe: ListedCity = { name: 'Kobe', country: 'Japan', longitude: 135.17, latitude: 34.68, population: 1_528_000, capital: false }
  /** A city's properties in the city name source, labeled for a game or not. */
  const properties = (city: ListedCity, game: boolean) =>
    cityNameFeatures(game ? { gameCities: [city], otherBigCities: [] } : { gameCities: [], otherBigCities: [city] }).features[0].properties
  /** The layers that name this city, labeled for a game or not. */
  const namedBy = (city: ListedCity, game: boolean) =>
    style()
      .layers.filter((l) => l.type === 'symbol' && l.source === cityNameSource)
      .filter((l) =>
        featureFilter((l as { filter: FilterSpecification }).filter, 'f').filter({ zoom: 5 }, {
          type: 1,
          properties: properties(city, game),
        } as never),
      )
      .map((l) => l.id)

  it("names each city from the city list in one layer, by whether it's a game's, a national capital like any other", () => {
    expect(style().sources[cityNameSource]).toMatchObject({ type: 'geojson' })
    expect(namedBy(osaka, false)).toEqual(['city_names'])
    expect(namedBy(tokyo, false)).toEqual(['city_names'])
    expect(namedBy(kobe, true)).toEqual(['city_names_game'])
    expect(namedBy(tokyo, true)).toEqual(['city_names_game'])
  })

  it('names cities at every zoom, as score cards show at every zoom', () => {
    for (const id of ['city_names', 'city_names_game']) {
      expect(layer(id)?.minzoom, id).toBeUndefined()
      expect(layout(id)['text-field'], id).toEqual(['get', 'name'])
    }
  })

  it("places the more populous of two cities first, Big or games', so a nearby smaller one gives way", () => {
    for (const id of ['city_names', 'city_names_game']) {
      const parsed = createExpression(layout(id)['symbol-sort-key'] as ExpressionSpecification, id)
      if (parsed.result !== 'success') throw new Error(parsed.value.map((e) => e.message).join('; '))
      const key = (city: ListedCity) => parsed.value.evaluate({ zoom: 5 }, { type: 'Point', properties: properties(city, false) } as never)
      expect(key(osaka), id).toBeLessThan(key(kobe) as number)
    }
  })

  it("writes every city's name in one spot, right of its dot and level with it, never moving to another side", () => {
    for (const id of ['city_names', 'city_names_game']) {
      expect(layout(id)['text-anchor'], id).toBe('left')
      expect(layout(id)['text-justify'], id).toBe('left')
      expect((layout(id)['text-offset'] as number[])[0], id).toBeGreaterThan(0)
      expect((layout(id)['text-offset'] as number[])[1], id).toBe(0)
      expect(layout(id), id).not.toHaveProperty('text-variable-anchor-offset')
      expect(layout(id), id).not.toHaveProperty('text-variable-anchor')
    }
    // The app picks which cities' names are written; the map writes them whatever's there.
    for (const id of ['city_names', 'city_names_game']) expect(layout(id)['text-allow-overlap'], id).toBe(true)
  })

  it("writes only the cities' names the app picks, Big cities' and games' alike", () => {
    const picked = (city: ListedCity) => city === tokyo
    const features = [
      ...cityNameFeatures({ gameCities: [tokyo, kobe], otherBigCities: [osaka] }, picked).features,
      ...cityNameFeatures({ gameCities: [], otherBigCities: [tokyo] }, picked).features,
    ]
    const writtenBy = (id: string) => {
      const filter = featureFilter((layer(id) as { filter: FilterSpecification }).filter, 'f').filter
      return features.filter((f) => filter({ zoom: 5 }, { type: 1, properties: f.properties } as never)).map((f) => f.properties!.name)
    }
    expect(writtenBy('city_names_game')).toEqual(['Tokyo'])
    expect(writtenBy('city_names')).toEqual(['Tokyo'])
  })

  it('places the city names before every other name, so state and country names give way to them', () => {
    const names = style().layers.filter((l) => l.type === 'symbol').map((l) => l.id)
    // MapLibre places the top layer first.
    expect(names.slice(-2)).toEqual(['city_names', 'city_names_game'])
  })

  it("puts a dot at each named city as its name's icon, in its name's color ringed in its outline color at the theme's sizes, shown and hidden with its name", () => {
    for (const id of ['city_names', 'city_names_game']) {
      expect(layout(id)['icon-image'], id).toBe(cityDotImage.name)
      // The image's circle scaled to the theme's radius.
      expect((layout(id)['icon-size'] as number) * cityDotImage.radius, id).toBeCloseTo(1.75, 6)
      expect(paint(id)['icon-color'], id).toBe('#100001')
      expect(paint(id)['icon-halo-color'], id).toBe('#200001')
      expect(paint(id)['icon-halo-width'], id).toBe(0.5)
      const parsed = createExpression(paint(id)['icon-opacity'] as ExpressionSpecification, id)
      if (parsed.result !== 'success') throw new Error(parsed.value.map((e) => e.message).join('; '))
      const opacity = (state: Record<string, unknown>) => parsed.value.evaluate({ zoom: 5 }, { type: 'Point', properties: {} } as never, state)
      expect(opacity({}), id).toBe(1)
      expect(opacity({ horizonFade: 0.5 }), id).toBe(0.5)
      // A venue's pin on it: hidden whole, not peeking out beside the pin, while its name stays.
      expect(opacity({ covered: true }), id).toBe(0)
    }
    expect(layer('city_dots')).toBeUndefined()
  })

  /** Whether MapLibre draws a layer at a zoom: from its minzoom, up to but not at its maxzoom. */
  const showsAt = (id: string, zoom: number) => {
    const { minzoom = 0, maxzoom = 24 } = layer(id) ?? {}
    return zoom >= minzoom && zoom < maxzoom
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
    const states = style().sources[stateNameSource] as unknown as { type: string; data: { features: { properties: { postal: string } }[] } }
    expect(states.type).toBe('geojson')
    const postal = states.data.features.map((f) => f.properties.postal)
    expect(postal).toHaveLength(63)
    expect(postal).toEqual(expect.arrayContaining(['WA', 'TX', 'HI', 'ON', 'BC', 'NU']))
    expect(postal).not.toContain('DC')
    expect(layer('state_abbreviations')).toMatchObject({ type: 'symbol', source: stateNameSource })
    expect(layout('state_abbreviations')['text-field']).toEqual(['get', 'postal'])
  })

  it('finds the first place-name layer, for pins to go beneath', () => {
    const globe = style()
    const first = firstPlaceNameLayer(globe)
    expect(first).toBe('state_abbreviations')
    const beneath = globe.layers.slice(0, globe.layers.findIndex((l) => l.id === first))
    expect(beneath.every((l) => l.type !== 'symbol')).toBe(true)
  })

  it("writes each kind of place name in the theme's color, outline (its color, width and blur) and font", () => {
    const kinds = {
      city_names: 'city',
      city_names_game: 'city',
      state_abbreviations: 'state',
      state_names: 'state',
      country_names: 'country',
    } as const
    for (const [id, kind] of Object.entries(kinds)) {
      const look = theme.placeNames[kind]
      expect(paint(id)['text-color'], id).toBe(look.color)
      expect(paint(id)['text-halo-color'], id).toBe(look.outline.color)
      expect(paint(id)['text-halo-width'], id).toBe(look.outline.width)
      expect(paint(id)['text-halo-blur'], id).toBe(look.outline.blur)
      expect(layout(id)['text-font'], id).toEqual(textFont(look.font))
    }
  })

  it("names states and countries from Natural Earth's names, each from its own zoom, the more important placed first", () => {
    expect(layer('state_names')).toMatchObject({ source: stateFullNameSource })
    expect(layer('country_names')).toMatchObject({ source: countryNameSource })
    for (const id of ['state_names', 'country_names']) {
      expect(layout(id)['text-field'], id).toEqual(['get', 'name'])
      expect(layout(id)['symbol-sort-key'], id).toEqual(['get', 'rank'])
      const { filter } = featureFilter((layer(id) as { filter: FilterSpecification }).filter, id)
      const shownAt = (zoom: number, minZoom: number) => filter({ zoom }, { type: 1, properties: { name: 'X', minZoom, rank: 1 } } as never)
      expect(shownAt(3, 2), id).toBe(true)
      expect(shownAt(3, 3), id).toBe(true)
      expect(shownAt(3, 4), id).toBe(false)
    }
  })

  it('writes state and country names in capitals, city names as they are', () => {
    for (const id of ['state_abbreviations', 'state_names', 'country_names']) expect(layout(id)['text-transform'], id).toBe('uppercase')
    for (const id of ['city_names', 'city_names_game']) expect(layout(id)['text-transform'], id).toBe('none')
  })

  it("spaces each kind of place's name out as far as the theme says", () => {
    expect(layout('city_names')['text-letter-spacing']).toBe(0.03)
    expect(layout('city_names_game')['text-letter-spacing']).toBe(0.03)
    expect(layout('state_names')['text-letter-spacing']).toBe(0.3)
    expect(layout('country_names')['text-letter-spacing']).toBe(0.2)
  })

  it("dashes disputed borders in the theme's pattern", () => {
    expect(paint('disputed_borders')['line-dasharray']).toEqual([3, 1])
  })

  it("turns off MapLibre's one-sided atmosphere", () => {
    expect(style().sky).toEqual({ 'atmosphere-blend': 0 })
  })
})
