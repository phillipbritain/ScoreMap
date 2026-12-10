/**
 * Makes the globe's map from Natural Earth (public domain), in place of map tiles (ADR-0041): the sea
 * (its oceans and lakes), the coastlines, the country borders, and the countries' and states' names,
 * each a file in `src/globe/naturalEarth/` (see globeStyle). The shapes are Natural Earth's 1:50m ones,
 * simplified to what the globe shows at its closest zoom; the names are where Natural Earth places
 * them, each with the zoom it starts showing at.
 * Run it with `npm run natural-earth` from `web/` to fetch them again and rewrite the files.
 */
import { mkdir, writeFile } from 'node:fs/promises'

const naturalEarth = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson'
const folder = new URL('../src/globe/naturalEarth/', import.meta.url)

/**
 * How far a simplified line may stray from Natural Earth's, in degrees (about 1 km), and how finely
 * positions are kept: about a pixel at the globe's closest zoom, 6, where one is about 0.01°.
 */
const tolerance = 0.01
const decimals = 2

/**
 * The globe's closest zoom (zoomSettings.json), past which no name is kept. Natural Earth gives each
 * name the zoom it starts showing at on 256-pixel tiles, one more than MapLibre's on its 512-pixel ones.
 */
const closestZoom = 6
const tileZoom = (naturalEarthZoom: number) => Math.max(0, naturalEarthZoom - 1)

type Position = [number, number]
type Geometry =
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] }
  | { type: 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] }
interface Feature<P> {
  properties: P
  geometry: Geometry | null
}

async function features<P>(name: string): Promise<Feature<P>[]> {
  const response = await fetch(`${naturalEarth}/${name}.geojson`)
  if (!response.ok) throw new Error(`Fetching Natural Earth's ${name} failed: ${response.status}`)
  return ((await response.json()) as { features: Feature<P>[] }).features
}

/** Douglas–Peucker: the fewest of a line's points that keep it within `tolerance` of where it was. */
function simplified(line: Position[]): Position[] {
  if (line.length <= 2) return line
  const [ax, ay] = line[0]
  const [bx, by] = line[line.length - 1]
  const length = Math.hypot(bx - ax, by - ay)
  let furthest = 0
  let at = 0
  for (let i = 1; i < line.length - 1; i++) {
    const [px, py] = line[i]
    const distance =
      length === 0 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length
    if (distance > furthest) {
      furthest = distance
      at = i
    }
  }
  if (furthest <= tolerance) return [line[0], line[line.length - 1]]
  return [...simplified(line.slice(0, at + 1)).slice(0, -1), ...simplified(line.slice(at))]
}

const rounded = ([x, y]: Position): Position => [Number(x.toFixed(decimals)), Number(y.toFixed(decimals))]

/** A line simplified and rounded, without the points rounding made the same as the one before. */
function line(points: Position[]): Position[] {
  return simplified(points)
    .map(rounded)
    .filter(([x, y], i, all) => i === 0 || x !== all[i - 1][0] || y !== all[i - 1][1])
}

/**
 * A ring (a polygon's outline or hole) simplified, split in two at its furthest point so that
 * simplifying it can't shrink it to a line; none if it's left with no area.
 */
function ring(points: Position[]): Position[] | null {
  const [sx, sy] = points[0]
  let at = 0
  let furthest = 0
  points.forEach(([x, y], i) => {
    const distance = Math.hypot(x - sx, y - sy)
    if (distance > furthest) {
      furthest = distance
      at = i
    }
  })
  const kept = [...line(points.slice(0, at + 1)), ...line(points.slice(at)).slice(1)]
  return kept.length >= 4 ? kept : null
}

/** A shape's polygons, each an outline and its holes, simplified: none that simplify away. */
function polygons(geometry: Geometry): Position[][][] {
  const shapes = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
  return shapes.flatMap((rings) => {
    const [outline, ...holes] = rings.map(ring)
    return outline ? [[outline, ...holes.filter((hole): hole is Position[] => hole !== null)]] : []
  })
}

/** A shape's lines, simplified. */
function lines(geometry: Geometry): Position[][] {
  const all = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : []
  return all.map(line).filter((kept) => kept.length >= 2)
}

const feature = (properties: object, geometry: object) => ({ type: 'Feature', properties, geometry })

async function write(name: string, features: object[]) {
  const json = JSON.stringify({ type: 'FeatureCollection', features })
  await writeFile(new URL(`${name}.json`, folder), json + '\n')
  console.log(`Wrote ${name}.json: ${features.length} features, ${Math.round(json.length / 1024)} KB.`)
}

await mkdir(folder, { recursive: true })

// The sea: the oceans, and the lakes, which the globe colors the same.
const sea = [...(await features<object>('ne_50m_ocean')), ...(await features<object>('ne_50m_lakes'))]
await write(
  'sea',
  sea.flatMap(({ geometry }) => (geometry ? polygons(geometry) : [])).map((polygon) => feature({}, { type: 'Polygon', coordinates: polygon })),
)

// The coastlines: the edges of the oceans, not the lakes.
const coasts = (await features<object>('ne_50m_coastline')).flatMap(({ geometry }) => (geometry ? lines(geometry) : []))
await write('coastlines', [feature({}, { type: 'MultiLineString', coordinates: coasts })])

// Country borders on land, and the disputed ones, marked so (see globeStyle).
const borders = (await features<object>('ne_50m_admin_0_boundary_lines_land')).flatMap(({ geometry }) => (geometry ? lines(geometry) : []))
const disputed = (await features<object>('ne_50m_admin_0_boundary_lines_disputed_areas')).flatMap(({ geometry }) =>
  geometry ? lines(geometry) : [],
)
await write('borders', [
  feature({ disputed: false }, { type: 'MultiLineString', coordinates: borders }),
  feature({ disputed: true }, { type: 'MultiLineString', coordinates: disputed }),
])

/** A place's name, where it's written, the zoom it starts showing at, and its rank: the lower, the more it matters. */
const name = (name: string, longitude: number, latitude: number, minZoom: number, rank: number) =>
  feature({ name, minZoom, rank }, { type: 'Point', coordinates: rounded([longitude, latitude]) })

interface Country {
  NAME_EN: string
  LABEL_X: number
  LABEL_Y: number
  MIN_LABEL: number
  LABELRANK: number
}
const countries = (await features<Country>('ne_50m_admin_0_countries'))
  .map(({ properties: p }) => name(p.NAME_EN, p.LABEL_X, p.LABEL_Y, tileZoom(p.MIN_LABEL), p.LABELRANK))
  .filter(({ properties }) => properties.minZoom <= closestZoom)
await write('countries', countries)

interface State {
  name: string
  name_en: string | null
  longitude: number
  latitude: number
  min_label: number
  labelrank: number
}
const states = (await features<State>('ne_10m_admin_1_states_provinces'))
  .map(({ properties: p }) => name(p.name_en || p.name, p.longitude, p.latitude, tileZoom(p.min_label), p.labelrank))
  .filter(({ properties }) => properties.minZoom <= closestZoom && properties.name)
await write('states', states)
